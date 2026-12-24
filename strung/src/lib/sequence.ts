// The optional "sequence" field on a strung design: the strand, bead by bead,
// from one clasp end to the other. Prompt text lives in designVocab.ts.
//
// Three jobs, all pure so /api/make, Co-design, the Make page and the diagram
// share them: read whatever shape came back (normaliseSequence), estimate how
// long the strand comes out (estimateStrandLength), and turn that into problems
// for the model's one repair retry (validateSequence).
//
// Bead sizes in the stash are categories, not measurements, and must never be
// required, so lengths are RANGES: a "medium" bead is anything from 5 to 7mm.
// A strand is only rejected when even the most generous reading misses the
// target. Everything in between is left to the maker's ruler, which is why the
// prompt asks for steps written to a length ("until it reaches 40cm").

import { norm, type StashLine, type StashCheckBead, type StashCheckFinding } from '@/lib/stashCheck'

export type SequenceElement = { item: string; quantity: number; lengthCm?: number }
export type SequenceSegment = { repeat: number; elements: SequenceElement[] }
export type Sequence = { lengthCm: number | null; segments: SequenceSegment[] }

/** Piece types that are one strand from clasp to clasp, with their usual length. */
export const STRUNG_LENGTH_CM: Readonly<Record<string, number>> = { necklace: 45, bracelet: 18, anklet: 24 }

const MAX_SEGMENTS = 40
const MAX_ELEMENTS = 20
const MAX_REPEAT = 200
const MAX_QUANTITY = 500
const MIN_TARGET_CM = 5
const MAX_TARGET_CM = 150

const asObject = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const asString = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

function positive(v: unknown, max: number): number | null {
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? Math.min(max, n) : null
}

export function isStrungPiece(design: unknown): boolean {
  return Object.prototype.hasOwnProperty.call(STRUNG_LENGTH_CM, norm(asObject(design).pieceType))
}

/** The sequence on a design, or null when there is none worth drawing. */
export function normaliseSequence(design: unknown): Sequence | null {
  const raw = asObject(asObject(design).sequence)
  const segments: SequenceSegment[] = []
  for (const rawSeg of Array.isArray(raw.segments) ? raw.segments : []) {
    const seg = asObject(rawSeg)
    const elements: SequenceElement[] = []
    for (const rawEl of Array.isArray(seg.elements) ? seg.elements : []) {
      const el = asObject(rawEl)
      const item = asString(el.item)
      if (!item) continue
      const lengthCm = positive(el.lengthCm, MAX_TARGET_CM)
      const quantity = Math.round(positive(el.quantity, MAX_QUANTITY) ?? 1) || 1
      elements.push(lengthCm !== null ? { item, quantity: 1, lengthCm } : { item, quantity })
      if (elements.length >= MAX_ELEMENTS) break
    }
    if (elements.length === 0) continue
    segments.push({ repeat: Math.round(positive(seg.repeat, MAX_REPEAT) ?? 1) || 1, elements })
    if (segments.length >= MAX_SEGMENTS) break
  }
  if (segments.length === 0) return null
  const lengthCm = positive(raw.lengthCm, Infinity)
  return { lengthCm: lengthCm !== null && lengthCm >= MIN_TARGET_CM && lengthCm <= MAX_TARGET_CM ? lengthCm : null, segments }
}

/** The length the strand should reach: the design's own, else the usual length for its piece type. */
export function targetLengthCm(design: unknown, sequence: Sequence | null): number | null {
  if (sequence?.lengthCm) return sequence.lengthCm
  return STRUNG_LENGTH_CM[norm(asObject(design).pieceType)] ?? null
}

/** How many of each item the sequence strings, by normalised name. */
export function sequenceTotals(sequence: Sequence): Map<string, number> {
  const totals = new Map<string, number>()
  for (const seg of sequence.segments) {
    for (const el of seg.elements) {
      if (el.lengthCm !== undefined) continue
      const key = norm(el.item)
      totals.set(key, (totals.get(key) ?? 0) + el.quantity * seg.repeat)
    }
  }
  return totals
}

// ── Lengths ────────────────────────────────────────────────────────────────

type Range = [number, number]

// Along the hole, in mm. The Calculator's size guide, except seed beads: their
// guide figure is a diameter, and a seed bead is shorter along the hole than
// across (an 11/0 is ~2mm across, ~1.5mm long).
const CATEGORY_MM: Readonly<Record<string, Range>> = {
  seed: [1.3, 2.5],
  small: [3, 4],
  medium: [5, 7],
  large: [8, 11],
  statement: [12, 20],
}

const SEED_AUGHT_MM: Readonly<Record<string, Range>> = { '15': [0.9, 1.3], '11': [1.3, 1.8], '8': [2, 2.5], '6': [3, 3.5] }

/** A bead size as a range in mm: a category, "8mm", "6x4mm" or a seed size like "11/0". */
export function sizeRangeMm(size: unknown): Range | null {
  const s = norm(size)
  if (!s) return null
  if (Object.prototype.hasOwnProperty.call(CATEGORY_MM, s)) return CATEGORY_MM[s]
  const seed = s.match(/^(\d+)\/0$/)
  if (seed) return SEED_AUGHT_MM[seed[1]] ?? null
  const pair = s.match(/(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)\s*mm\b/)
  if (pair) {
    const [a, b] = [Number(pair[1]), Number(pair[2])].sort((x, y) => x - y)
    return a > 0 && b <= 60 ? [a, b] : null
  }
  const one = s.match(/(\d+(?:\.\d+)?)\s*mm\b/)
  if (one) {
    const mm = Number(one[1])
    return mm > 0 && mm <= 60 ? [mm, mm] : null
  }
  return null
}

// How much of its size a bead of this shape takes up along the strand.
// Whole words: "pear" once matched "freshwater pearl" and measured pearls as drops.
const SHAPE_FACTOR: [RegExp, Range][] = [
  [/\b(rondelles?|discs?|disks?|heishi|saucers?|buttons?|wheels?|spacers?)\b/, [0.5, 0.75]],
  [/\b(chips?|nuggets?)\b/, [0.6, 1.3]],
  [/\b(tubes?|bugles?)\b/, [1.2, 3]],
  [/\b(ovals?|rice|barrels?|drums?|olives?)\b/, [1, 1.6]],
  [/\b(teardrops?|briolettes?|drops?|pears?)\b/, [0.4, 1.2]],
  [/\b(rounds?|faceted|cubes?|squares?|bicones?|melons?|coins?|pearls?)\b/, [0.9, 1.05]],
]
const UNKNOWN_SHAPE: Range = [0.7, 1.3]

function matchShape(text: string): Range | null {
  for (const [re, range] of SHAPE_FACTOR) if (re.test(text)) return range
  return null
}

/** The stash row's shape decides; the bead's name only when the shape says nothing. */
function shapeFactor(shape: string, name: string): Range {
  return matchShape(shape) ?? matchShape(name) ?? UNKNOWN_SHAPE
}

// Small findings that sit on a strand, by name. A clasp is counted once, below.
const FINDING_MM: [RegExp, Range][] = [
  [/crimp cover/, [3, 4]],
  [/crimp/, [2, 3]],
  [/jump ?ring|split ring/, [3, 6]],
  [/bead cap|spacer/, [1, 3]],
  [/clasp|toggle/, [0, 0]],
]

// The clasp and its rings at the two ends, which every strung piece has.
export const CLOSURE_CM: Range = [1, 2.5]

function elementRangeMm(item: string, beads: StashCheckBead[], findings: StashCheckFinding[]): Range | null {
  const key = norm(item)
  const bead = beads.find((b) => norm(b.name) === key)
  if (bead) {
    const size = sizeRangeMm(bead.size)
    if (!size) return null
    // Seed sizes are already lengths along the hole.
    if (norm(bead.size) === 'seed' || /^\d+\/0$/.test(norm(bead.size))) return size
    const [lo, hi] = shapeFactor(norm(bead.shape), key)
    return [size[0] * lo, size[1] * hi]
  }
  const finding = findings.find((f) => norm(f.name) === key)
  for (const [re, range] of FINDING_MM) if (re.test(key)) return range
  // A chain section must give its length; anything else unknown stays unknown.
  if (finding?.size) {
    const size = sizeRangeMm(finding.size)
    if (size && finding.type !== 'chain' && finding.type !== 'wire') return size
  }
  return null
}

export type StrandEstimate = {
  /** Finished length range in cm, clasp included, counting only the items whose size is known. */
  loCm: number
  hiCm: number
  /** Items whose size is unknown, so the range leaves them out. */
  unknown: string[]
}

export function estimateStrandLength(sequence: Sequence, beads: StashCheckBead[], findings: StashCheckFinding[]): StrandEstimate {
  let lo = CLOSURE_CM[0] * 10
  let hi = CLOSURE_CM[1] * 10
  const unknown: string[] = []
  for (const seg of sequence.segments) {
    for (const el of seg.elements) {
      if (el.lengthCm !== undefined) {
        lo += el.lengthCm * 10 * seg.repeat
        hi += el.lengthCm * 10 * seg.repeat
        continue
      }
      const range = elementRangeMm(el.item, beads, findings)
      if (!range) {
        if (!unknown.includes(el.item)) unknown.push(el.item)
        continue
      }
      lo += range[0] * el.quantity * seg.repeat
      hi += range[1] * el.quantity * seg.repeat
    }
  }
  return { loCm: lo / 10, hiCm: hi / 10, unknown }
}

export type LengthStatus =
  | 'fits' // the target is inside the estimated range
  | 'close' // just outside it: measure as you go
  | 'short' // even the longest reading falls well short
  | 'long' // even the shortest reading runs well over
  | 'unknown' // some sizes are unknown, so it can't be judged

const SHORT_BELOW = 0.9
const LONG_ABOVE = 1.1

export function lengthStatus(est: StrandEstimate, targetCm: number): LengthStatus {
  if (est.loCm > targetCm * LONG_ABOVE) return 'long' // unknown sizes only add length
  if (est.unknown.length) return 'unknown'
  if (est.hiCm < targetCm * SHORT_BELOW) return 'short'
  if (est.loCm <= targetCm && est.hiCm >= targetCm) return 'fits'
  return 'close'
}

/** The middle of the range: every bead at the middle of its size category. */
export function midCm(est: StrandEstimate): number {
  return Math.round((est.loCm + est.hiCm) / 2)
}

/** "41–47cm" */
export function formatRangeCm(est: StrandEstimate): string {
  const lo = Math.round(est.loCm)
  const hi = Math.round(est.hiCm)
  return lo === hi ? `${lo}cm` : `${lo}–${hi}cm`
}

export type StrandCheck = { sequence: Sequence; targetCm: number; estimate: StrandEstimate; status: LengthStatus }

/** The length check for a design, or null when there is no strand to check. */
export function checkStrand(design: unknown, beads: StashCheckBead[], findings: StashCheckFinding[]): StrandCheck | null {
  const sequence = normaliseSequence(design)
  if (!sequence) return null
  const targetCm = targetLengthCm(design, sequence)
  if (!targetCm) return null
  const estimate = estimateStrandLength(sequence, beads, findings)
  return { sequence, targetCm, estimate, status: lengthStatus(estimate, targetCm) }
}

// ── Validation (fed to /api/make's one repair retry) ───────────────────────

function componentQuantities(design: unknown): Map<string, number> {
  const out = new Map<string, number>()
  const components = asObject(design).components
  for (const raw of Array.isArray(components) ? components : []) {
    const c = asObject(raw)
    const key = norm(c.item)
    if (key) out.set(key, (out.get(key) ?? 0) + (Number(c.quantity) || 0))
  }
  return out
}

/** Beads the stash still has after the design's own use, to suggest when a strand is short. */
function spareBeads(design: unknown, beads: StashCheckBead[], limit = 6): string[] {
  const used = componentQuantities(design)
  const spare = new Map<string, { name: string; left: number }>()
  for (const b of beads) {
    const key = norm(b.name)
    if (!key) continue
    const entry = spare.get(key) ?? { name: String(b.name).trim(), left: -(used.get(key) ?? 0) }
    entry.left += Number(b.quantity) || 0
    spare.set(key, entry)
  }
  return [...spare.values()]
    .filter((s) => s.left > 0)
    .sort((a, b) => b.left - a.left)
    .slice(0, limit)
    .map((s) => `${s.left} × ${s.name}`)
}

/**
 * Problems with a design's strand, as messages for the model. A strung piece
 * without a sequence is one; so is a sequence naming items outside
 * components[], stringing more of an item than components[] lists, or a strand
 * that cannot reach its length under any reading of the bead sizes.
 */
export function validateSequence(design: unknown, beads: StashCheckBead[], findings: StashCheckFinding[]): string[] {
  const strung = isStrungPiece(design)
  const sequence = normaliseSequence(design)
  if (!sequence) {
    return strung
      ? [`This is a ${norm(asObject(design).pieceType)}: add "sequence", listing every bead on the strand in order from one clasp end to the other`]
      : []
  }

  const out: string[] = []
  const quantities = componentQuantities(design)
  for (const seg of sequence.segments) {
    for (const el of seg.elements) {
      if (!quantities.has(norm(el.item))) {
        out.push(`sequence uses "${el.item}" which does not appear in components[] — every item in the sequence must be one of the components`)
      }
    }
  }
  for (const [key, total] of sequenceTotals(sequence)) {
    const listed = quantities.get(key)
    if (listed !== undefined && total > listed) {
      out.push(`sequence strings ${total} of "${key}" but components[] lists only ${listed} — make the two agree`)
    }
  }

  const targetCm = targetLengthCm(design, sequence)
  if (targetCm && strung) {
    const estimate = estimateStrandLength(sequence, beads, findings)
    const status = lengthStatus(estimate, targetCm)
    const range = formatRangeCm(estimate)
    if (status === 'short') {
      const spare = spareBeads(design, beads)
      out.push(`The strand comes to about ${range} with the clasp, but the target is ${targetCm}cm. Lengthen it with more repeats or more beads${spare.length ? ` (the stash still has ${spare.join(', ')})` : ''}, or choose a shorter piece and say so`)
    } else if (status === 'long') {
      out.push(`The strand comes to about ${range} with the clasp, but the target is ${targetCm}cm. Use fewer repeats or fewer beads`)
    }
  }
  return out
}

/**
 * What is wrong with a design against the stash, in the maker's words. Co-design
 * streams and has no repair retry, so it shows these and offers to send them
 * back as a message.
 */
export function designProblems(lines: StashLine[], strand: StrandCheck | null): string[] {
  const out: string[] = []
  const n = (v: number) => Math.round(v * 10) / 10
  for (const l of lines) {
    if (l.status === 'missing') out.push(`"${l.item}" isn’t in my stash`)
    else if (l.status === 'short' && l.unit === 'cm') out.push(`I only have ${n(l.have ?? 0)}cm of ${l.item}, and it uses ${n(l.need)}cm`)
    else if (l.status === 'short') out.push(`I only have ${n(l.have ?? 0)} ${l.item}, and it uses ${n(l.need)}`)
  }
  if (strand?.status === 'short') out.push(`the strand comes to about ${formatRangeCm(strand.estimate)} with the clasp, short of ${strand.targetCm}cm`)
  if (strand?.status === 'long') out.push(`the strand comes to about ${formatRangeCm(strand.estimate)} with the clasp, over ${strand.targetCm}cm`)
  return out
}
