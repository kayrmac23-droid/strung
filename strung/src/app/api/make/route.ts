import Anthropic from '@anthropic-ai/sdk'
import { NextRequest, NextResponse } from 'next/server'
import { getUserFromRequest, getAuthenticatedClient } from '@/lib/auth'
import { parseJsonLoose } from '@/lib/colour'
import { rateLimit, tooManyRequests } from '@/lib/rateLimit'
import { MODEL, getToken, firstTextBlock, truncStr, withEffort, logUsage } from '@/lib/apiRequest'
import { ALLOWED_TECHNIQUES, isValidStyle, type Style } from '@/lib/designVocab'
import { validateAssembly } from '@/lib/assembly'
import { DAILY_CAPS, checkDailyAllowance, recordDailyUse, dailyCapReached } from '@/lib/dailyCap'
import {
  MAKE_SYSTEM,
  stashSummaryText,
  makeRequestText,
  makeUserContent,
  retryFeedbackText,
  isAssumedBasicFinding,
  type TimeAvailable,
} from '@/lib/makePrompt'

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

// Per-user cap on design generations (calls Claude at up to 4500 tokens twice).
const RATE_LIMIT = 20
const RATE_WINDOW_MS = 60_000

// Newest rows of each table that go into the prompt. Applied in the query: the
// rows past it used to be fetched in full and then sliced off here.
const MAX_STASH_ROWS = 200

// previousDesign is JSON.stringify'd whole into the refine prompt, so cap it
// like every other free-text field. A real design is a few KB; this leaves
// generous headroom while rejecting anything pathological.
const MAX_PREVIOUS_DESIGN_CHARS = 20_000

type StashBead = {
  name: string
  colour: string
  size?: string
  quantity: number
  shape?: string
}

type StashFinding = {
  name: string
  type: string
  metal: string
  quantity: number
  size?: string
}

const VALID_PIECE_TYPES = ['earrings', 'necklace', 'bracelet', 'pendant', 'ring', 'anklet', 'any']
const VALID_TIME: TimeAvailable[] = ['15min', '1hour', 'afternoon']

// Validate a parsed design against the real stash. Returns a list of
// human-readable violation strings (empty === valid).
function validateDesign(design: unknown, beads: StashBead[], findings: StashFinding[]): string[] {
  const violations: string[] = []
  const d = (design && typeof design === 'object' ? design : {}) as {
    components?: unknown
    steps?: unknown
  }

  // Canonical stash: lowercased name -> owned quantity, plus display names.
  const owned = new Map<string, number>()
  const display = new Map<string, string>()
  for (const b of [...beads, ...findings]) {
    if (typeof b.name !== 'string' || !b.name.trim()) continue
    const key = b.name.trim().toLowerCase()
    owned.set(key, (owned.get(key) ?? 0) + (Number(b.quantity) || 0))
    if (!display.has(key)) display.set(key, b.name)
  }

  const used = new Map<string, number>()
  const components = Array.isArray(d.components) ? d.components : []
  for (const raw of components) {
    const c = (raw && typeof raw === 'object' ? raw : {}) as { item?: unknown; quantity?: unknown }
    const item = typeof c.item === 'string' ? c.item.trim() : ''
    if (!item) continue
    const key = item.toLowerCase()
    const qty = Number(c.quantity) || 0
    if (owned.has(key)) {
      used.set(key, (used.get(key) ?? 0) + qty)
    } else if (!isAssumedBasicFinding(item)) {
      violations.push(`You used "${item}" which is not in the stash`)
    }
  }
  for (const [key, total] of used) {
    const have = owned.get(key) ?? 0
    if (total > have) {
      violations.push(`You used ${total} of "${display.get(key) ?? key}" but only ${have} are owned`)
    }
  }

  const steps = Array.isArray(d.steps) ? d.steps : []
  for (const raw of steps) {
    const s = (raw && typeof raw === 'object' ? raw : {}) as { technique?: unknown }
    const tech = s.technique
    if (tech === null || tech === undefined || tech === '') continue
    if (typeof tech !== 'string' || !(ALLOWED_TECHNIQUES as readonly string[]).includes(tech)) {
      violations.push(`You used technique "${String(tech)}" which is not in the allowed technique list`)
    }
  }

  // assembly is optional; when present it may only arrange components[], and the
  // anchor must be a structural finding rather than a bead or drop (physical
  // sense uses the stash to classify each named component).
  violations.push(...validateAssembly(design, beads, findings))

  return violations
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v)

// The minimum a reply needs before the Make and Build pages can render it.
// validateDesign() treats a non-object as {} and so passes it, which let an
// array, a bare string or an object with no steps through as a "design".
function designShapeViolations(design: unknown): string[] {
  if (!design || typeof design !== 'object' || Array.isArray(design)) {
    return ['Your response must be a single JSON object in the schema above']
  }
  const d = design as Record<string, unknown>
  const out: string[] = []
  if (typeof d.title !== 'string' || !d.title.trim()) out.push('The design is missing a "title"')
  if (!Array.isArray(d.components) || d.components.length === 0) {
    out.push('The design is missing "components"')
  } else if (!d.components.every((c) => isRecord(c) && typeof c.item === 'string' && c.item.trim())) {
    // The Make page reads c.item off every entry, so a null or bare-string
    // entry threw during render; validateDesign() just skipped it.
    out.push('Every entry in "components" must be an object with an "item" name')
  }
  if (!Array.isArray(d.steps) || d.steps.length === 0) {
    out.push('The design is missing "steps"')
  } else if (!d.steps.every((st) => isRecord(st) && typeof st.instruction === 'string' && st.instruction.trim())) {
    out.push('Every entry in "steps" must be an object with an "instruction"')
  }
  return out
}

export async function POST(req: NextRequest) {
  const user = await getUserFromRequest(req)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const limit = rateLimit(`make:${user.id}`, RATE_LIMIT, RATE_WINDOW_MS)
  if (!limit.allowed) return tooManyRequests(limit.retryAfter)

  let body: {
    pieceType?: string
    style?: string
    mood?: string
    timeAvailable?: TimeAvailable
    previousDesign?: unknown
    adjustment?: unknown
    recentTitles?: unknown
  }
  try {
    const raw = await req.json()
    body = raw && typeof raw === 'object' ? raw : {}
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
  const { pieceType, style, mood, timeAvailable, previousDesign, adjustment, recentTitles } = body

  const recentTitlesClean =
    Array.isArray(recentTitles) &&
    recentTitles.length <= 5 &&
    recentTitles.every((t) => typeof t === 'string' && t.length <= 100)
      ? (recentTitles as string[])
      : []

  if (adjustment !== undefined && (typeof adjustment !== 'string' || adjustment.length > 300)) {
    return NextResponse.json({ error: 'Invalid adjustment' }, { status: 400 })
  }
  if (previousDesign !== undefined && (typeof previousDesign !== 'object' || previousDesign === null || Array.isArray(previousDesign))) {
    return NextResponse.json({ error: 'Invalid previous design' }, { status: 400 })
  }
  if (previousDesign !== undefined && JSON.stringify(previousDesign).length > MAX_PREVIOUS_DESIGN_CHARS) {
    return NextResponse.json({ error: 'Previous design too large' }, { status: 400 })
  }
  const isRefine = typeof adjustment === 'string' && adjustment.trim().length > 0
    && typeof previousDesign === 'object' && previousDesign !== null && !Array.isArray(previousDesign)

  // The client sends display-cased values ("Earrings", "Necklace"); normalise
  // to lowercase so they match the allowlist (and the JSON schema's piece types).
  const pieceTypeNorm = typeof pieceType === 'string' ? pieceType.trim().toLowerCase() : ''
  if (pieceTypeNorm && (!VALID_PIECE_TYPES.includes(pieceTypeNorm) || pieceTypeNorm.length > 50)) {
    return NextResponse.json({ error: 'Invalid piece type' }, { status: 400 })
  }
  // Style is validated the same way as piece type: normalise, then allowlist.
  const styleRaw = typeof style === 'string' ? style.trim().toLowerCase() : ''
  if (styleRaw && (styleRaw.length > 50 || !isValidStyle(styleRaw))) {
    return NextResponse.json({ error: 'Invalid style' }, { status: 400 })
  }
  const styleNorm: Style | '' = styleRaw && isValidStyle(styleRaw) ? styleRaw : ''
  // Type before length. `mood` is typed as `string | undefined` but arrives
  // unvalidated from the request body, so an array got here with a `.length`
  // that passed the check and was then interpolated straight into the prompt.
  // Check the type first, then the length, then use the clamped copy below.
  if (mood !== undefined && typeof mood !== 'string') {
    return NextResponse.json({ error: 'Invalid mood' }, { status: 400 })
  }
  if (mood && mood.length > 200) {
    return NextResponse.json({ error: 'Mood too long' }, { status: 400 })
  }
  const moodNorm = truncStr(mood, 200)
  if (timeAvailable && !VALID_TIME.includes(timeAvailable)) {
    return NextResponse.json({ error: 'Invalid time' }, { status: 400 })
  }

  // Read the stash server-side (same queries as /api/inventory GET) rather
  // than trusting a client-supplied copy — and only once the request has
  // passed validation, which used to run after these two reads.
  const supabase = getAuthenticatedClient(getToken(req))
  const allowance = await checkDailyAllowance(supabase, user.id, 'make', DAILY_CAPS.make)
  if (!allowance.allowed) return dailyCapReached('make')
  const [beadsRes, findingsRes] = await Promise.all([
    supabase.from('beads').select('*').eq('user_id', user.id).order('created_at', { ascending: false }).limit(MAX_STASH_ROWS),
    supabase.from('findings').select('*').eq('user_id', user.id).order('created_at', { ascending: false }).limit(MAX_STASH_ROWS),
  ])
  if (beadsRes.error || findingsRes.error) {
    console.error('make stash load error:', beadsRes.error || findingsRes.error)
    return NextResponse.json({ error: 'Could not load your stash' }, { status: 500 })
  }
  const beads = (beadsRes.data || []) as StashBead[]
  const findings = (findingsRes.data || []) as StashFinding[]

  const safeBeads = beads.map(b => ({ ...b, name: truncStr(b.name, 200), colour: truncStr(b.colour, 100), size: truncStr(b.size, 50), shape: truncStr(b.shape, 50) }))
  const safeFindings = findings.map(f => ({ ...f, name: truncStr(f.name, 200), type: truncStr(f.type, 50), metal: truncStr(f.metal, 50), size: truncStr(f.size, 50) }))
  const stashSummary = stashSummaryText(safeBeads, safeFindings)
  const requestText = makeRequestText({
    pieceType: pieceTypeNorm,
    style: styleNorm,
    mood: moodNorm,
    timeAvailable,
    recentTitles: recentTitlesClean,
    refine: isRefine ? { previousDesign, adjustment: adjustment as string } : undefined,
  })

  // One model call, parsed and checked. Never throws: a truncated reply, a
  // reply that is not JSON, and a reply that is JSON but not a design all come
  // back as violations, so every failure mode feeds the same one-shot retry.
  // (A parse failure used to throw straight past the retry to a 500.)
  async function attempt(retryFeedback?: string): Promise<{ design: unknown; violations: string[] }> {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 4500,
      ...withEffort('medium'),
      system: MAKE_SYSTEM,
      messages: [{ role: 'user', content: makeUserContent(stashSummary, requestText, retryFeedback) }],
    })
    logUsage('make', response)
    if (response.stop_reason === 'max_tokens') {
      return { design: null, violations: ['Your response was cut off — keep the design more compact'] }
    }
    let design: unknown
    try {
      design = parseJsonLoose(firstTextBlock(response))
    } catch {
      return { design: null, violations: ['Your response was not valid JSON — return ONLY the JSON object'] }
    }
    const shape = designShapeViolations(design)
    if (shape.length > 0) return { design: null, violations: shape }
    return { design, violations: validateDesign(design, beads, findings) }
  }

  try {
    let { design, violations } = await attempt()

    if (violations.length > 0) {
      // Retry ONCE: hand the model the exact violations (and, when it parsed,
      // the design they apply to) and ask it to fix only those. The system
      // prompt and stash are read back from the cache the first call wrote.
      try {
        const retry = await attempt(retryFeedbackText(violations, design))
        if (retry.design) {
          // Prefer the retry whenever it produced a usable design, even one that
          // still has stash issues — they are surfaced below.
          design = retry.design
          violations = retry.violations
        }
      } catch (retryErr) {
        console.error('make retry error:', retryErr)
        // Keep the first attempt and fall through.
      }

      if (!design) {
        console.error('make error: no usable design after retry:', violations)
        return NextResponse.json({ error: 'The design came back incomplete — please try again' }, { status: 502 })
      }

      // Never hard-fail on stash validation: return the design with an honest check.
      if (violations.length > 0) {
        ;(design as Record<string, unknown>).materialsCheck = {
          allAvailable: false,
          notes: `Automatic stash check found issues: ${violations.join('; ')}.`,
        }
      }
    }

    // One use per design handed back, however many attempts it took; a
    // request that produced nothing does not spend the allowance.
    await recordDailyUse(supabase, user.id, 'make')
    return NextResponse.json(design)
  } catch (e: unknown) {
    console.error('make error:', e)
    return NextResponse.json({ error: 'Generation failed' }, { status: 500 })
  }
}
