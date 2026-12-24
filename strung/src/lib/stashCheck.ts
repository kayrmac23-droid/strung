// What a design needs against what the stash holds, worked out in code.
//
// "All in stash" used to repeat the model's own materialsCheck.allAvailable,
// and showed on a design whose clasp and crimps were not in the stash. Make,
// Co-design and the /api/make retry all read this one check now.
//
// Names match exactly, trimmed and lowercased — the same rule the stash
// subtraction uses — so "in stash" here means the subtraction will find it.

export type StashCheckBead = { name?: string | null; quantity?: number | null; size?: string | null; shape?: string | null }
export type StashCheckFinding = { name?: string | null; quantity?: number | null; size?: string | null; type?: string | null }

export type StashLineStatus =
  | 'ok' // in the stash, enough of it
  | 'short' // in the stash, not enough
  | 'unmeasured' // chain or wire in the stash with no length recorded, so the length used can't be checked
  | 'assumed' // not in the stash; a basic finding the maker is assumed to have
  | 'missing' // not in the stash, and not a basic finding

export type StashLine = {
  item: string
  need: number
  /** Null when the item isn't in the stash, or its length isn't recorded. */
  have: number | null
  unit: 'count' | 'cm'
  status: StashLineStatus
}

export const norm = (s: unknown): string => (typeof s === 'string' ? s.trim().toLowerCase() : '')

const LENGTH_TYPES = new Set(['chain', 'wire'])

/** Chain, wire and cord are used by length, not by the piece. */
export function isLengthFinding(f: { type?: string | null } | undefined): boolean {
  return !!f && typeof f.type === 'string' && LENGTH_TYPES.has(f.type)
}

const UNIT_CM: Record<string, number> = { mm: 0.1, cm: 1, m: 100, in: 2.54, inch: 2.54, inches: 2.54, '"': 2.54, ft: 30.48, feet: 30.48 }

/**
 * A length written in a stash row's size: "45cm", "1 m", "1.5m", "18in", '18"',
 * "500mm". Null for anything else, including the size categories ("small").
 */
export function parseLengthCm(size: unknown): number | null {
  if (typeof size !== 'string') return null
  const m = size.trim().toLowerCase().match(/^(\d+(?:\.\d+)?)\s*(mm|cm|m|inches|inch|in|"|ft|feet)$/)
  if (!m) return null
  const cm = Number(m[1]) * UNIT_CM[m[2]]
  return cm > 0 && cm <= 100_000 ? cm : null
}

/** 55 → "55cm", 120 → "1.2m". Written back to a chain's size after a cut. */
export function formatLengthCm(cm: number): string {
  const r = Math.round(cm * 10) / 10
  return r >= 100 ? `${Math.round(r) / 100}m` : `${r}cm`
}

type Component = { item?: unknown; quantity?: unknown; lengthCm?: unknown }

function asComponent(raw: unknown): Component {
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Component) : {}
}

/** A component's cut length in cm, or null when it gives none. */
export function componentLengthCm(c: Component): number | null {
  const n = Number(c.lengthCm)
  if (c.lengthCm === null || c.lengthCm === undefined || !Number.isFinite(n) || n <= 0) return null
  const qty = Number(c.quantity)
  return n * (Number.isFinite(qty) && qty > 1 ? qty : 1)
}

/**
 * One line per distinct item, in the order the design first lists it. Two
 * components naming the same item are summed, since they draw on the same rows.
 */
export function checkComponents(components: unknown[], beads: StashCheckBead[], findings: StashCheckFinding[]): StashLine[] {
  const order: string[] = []
  const byKey = new Map<string, { item: string; count: number; cm: number; anyCm: boolean }>()
  for (const raw of Array.isArray(components) ? components : []) {
    const c = asComponent(raw)
    const item = typeof c.item === 'string' ? c.item.trim() : ''
    const key = norm(item)
    if (!key) continue
    let entry = byKey.get(key)
    if (!entry) {
      entry = { item, count: 0, cm: 0, anyCm: false }
      byKey.set(key, entry)
      order.push(key)
    }
    entry.count += Number(c.quantity) || 0
    const cm = componentLengthCm(c)
    if (cm !== null) { entry.cm += cm; entry.anyCm = true }
  }

  return order.map((key) => {
    const { item, count, cm, anyCm } = byKey.get(key)!
    const beadRows = beads.filter((b) => norm(b.name) === key)
    const findingRows = beadRows.length ? [] : findings.filter((f) => norm(f.name) === key)
    const rows: { quantity?: number | null; size?: string | null }[] = beadRows.length ? beadRows : findingRows

    if (rows.length === 0) {
      return { item, need: anyCm ? cm : count, have: null, unit: anyCm ? 'cm' : 'count', status: isAssumedBasicFinding(item) ? 'assumed' : 'missing' }
    }

    if (findingRows.length && findingRows.some(isLengthFinding) && anyCm) {
      const lengths = findingRows.map((f) => parseLengthCm(f.size))
      if (lengths.some((l) => l === null)) return { item, need: cm, have: null, unit: 'cm', status: 'unmeasured' }
      const have = findingRows.reduce((sum, f, i) => sum + Math.max(0, Number(f.quantity) || 0) * (lengths[i] as number), 0)
      return { item, need: cm, have, unit: 'cm', status: cm <= have ? 'ok' : 'short' }
    }

    const have = rows.reduce((sum, r) => sum + (Number(r.quantity) || 0), 0)
    return { item, need: count, have, unit: 'count', status: count <= have ? 'ok' : 'short' }
  })
}

/** Everything is in the stash in sufficient quantity. Assumed basics don't count as in it. */
export function allInStash(lines: StashLine[]): boolean {
  return lines.every((l) => l.status === 'ok' || l.status === 'unmeasured')
}

const amount = (n: number, unit: StashLine['unit']) => (unit === 'cm' ? `${Math.round(n * 10) / 10}cm` : `${Math.round(n * 100) / 100}`)

/**
 * Problems worth sending back to the model: what is short, and what is not in
 * the stash at all. Assumed basics are allowed and say nothing.
 */
export function stashViolations(lines: StashLine[]): string[] {
  const out: string[] = []
  for (const l of lines) {
    if (l.status === 'missing') out.push(`You used "${l.item}" which is not in the stash`)
    else if (l.status === 'short' && l.unit === 'cm') out.push(`You used ${amount(l.need, 'cm')} of "${l.item}" but only ${amount(l.have ?? 0, 'cm')} is in the stash`)
    else if (l.status === 'short') out.push(`You used ${amount(l.need, 'count')} of "${l.item}" but only ${amount(l.have ?? 0, 'count')} are owned`)
  }
  return out
}

/** How the line reads in a materials list: "12 / 18", "45cm / 1m", "45cm · length not recorded". */
export function describeLine(l: StashLine): string {
  if (l.status === 'unmeasured') return `${amount(l.need, 'cm')} · length not recorded`
  if (l.have === null) return amount(l.need, l.unit)
  if (l.unit === 'cm') return `${amount(l.need, 'cm')} / ${formatLengthCm(l.have)}`
  return `${amount(l.need, 'count')} / ${amount(l.have, 'count')}`
}

// ── Basic findings the maker is assumed to own ──────────────────────────────
//
// The prompt tells the model it may assume jump rings, ear wires, head pins,
// clasps, crimps and plain wire without listing them in the stash, so the
// stash check must not flag those. It used to test whether the component name
// merely CONTAINED one of these words — and the list included bare "wire" — so
// "wire-wrapped amethyst pendant", "crimp-end leather cord" or any invented
// focal with "clasp" in its name skipped the stash check entirely. Now the
// name has to END in the finding (its head noun), optionally plural, with any
// trailing "(6mm)"-style detail ignored.

const BASIC_FINDING_NOUNS = [
  'jump ring', 'split ring', 'ear wire', 'earwire', 'ear hook', 'head pin', 'headpin', 'eye pin', 'eyepin',
  'clasp', 'crimp', 'crimp bead', 'crimp tube', 'crimp cover', 'wire', 'beading wire', 'stringing wire',
]

const BASIC_FINDING_RE = new RegExp(
  `(?:^|[\\s-])(?:${BASIC_FINDING_NOUNS.map((n) => n.replace(/ /g, '[\\s-]')).join('|')})(?:e?s)?$`,
)

export function isAssumedBasicFinding(item: string): boolean {
  const name = item
    .toLowerCase()
    .replace(/\s*\([^)]*\)\s*$/, '')
    .replace(/[.,;:]+$/, '')
    .trim()
  return name.length > 0 && BASIC_FINDING_RE.test(name)
}
