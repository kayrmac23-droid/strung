// Plans the stash subtractions for a finished build.
//
// A design's components hold stash item names + quantities. Two things make the
// name match less simple than it looks:
//  - two components can name the same stash item, so usage is summed per name
//    first and each row is touched once;
//  - two stash rows can share a name (the same bead bought twice), so what was
//    used is taken from the first row until it is empty, then the next. Only
//    the first row used to be reduced: using 15 from 10 + 10 left 10, not 5.
//  - chain and wire are used by length. Cutting 45cm off a metre of chain used
//    to take the whole chain away. Where the stash row records a length ("1m"),
//    the cut comes off it; where it doesn't, the row is left alone and named.

import { componentLengthCm, formatLengthCm, isLengthFinding, norm, parseLengthCm } from '@/lib/stashCheck'

export type StashRow = { id: string; name: string; quantity: number; type?: string | null; size?: string | null }
export type UsedComponent = { item?: unknown; quantity?: unknown; lengthCm?: unknown }
/**
 * `used` is how many to take off the row — never more than it holds. `size`,
 * when set, replaces the row's size: what is left of a measured chain.
 */
export type DecrementTarget = { table: 'beads' | 'findings'; id: string; used: number; size?: string }

export type StashPlan = {
  targets: DecrementTarget[]
  /** Chain or wire used by a design but left alone: its length isn't recorded, on the row or in the design. */
  notCounted: string[]
}

// Less than this left of a measured length is an offcut, not stock.
const OFFCUT_CM = 1

function cutLength(rows: StashRow[], lengths: number[], needCm: number): DecrementTarget[] {
  const out: DecrementTarget[] = []
  let left = needCm
  rows.forEach((row, i) => {
    const qty = Math.max(0, Math.floor(Number(row.quantity) || 0))
    if (left <= 0 || qty === 0) return
    const len = lengths[i]
    if (qty === 1) {
      const take = Math.min(left, len)
      left -= take
      const rest = len - take
      out.push(rest < OFFCUT_CM ? { table: 'findings', id: row.id, used: 1 } : { table: 'findings', id: row.id, used: 0, size: formatLengthCm(rest) })
    } else {
      // Several equal lengths in one row: a cut uses up whole pieces. One row
      // can't hold "two metres and a 55cm offcut", so the offcut isn't kept.
      const pieces = Math.min(qty, Math.ceil(left / len))
      out.push({ table: 'findings', id: row.id, used: pieces })
      left -= pieces * len
    }
  })
  return out
}

export function planStash(components: unknown[], beads: StashRow[], findings: StashRow[]): StashPlan {
  // Sum what is used per (normalised) component name across all components.
  const usedByName = new Map<string, { item: string; count: number; cm: number; anyCm: boolean }>()
  for (const raw of components) {
    const c = (raw && typeof raw === 'object' ? raw : {}) as UsedComponent
    const key = norm(c.item)
    if (!key) continue
    const entry = usedByName.get(key) ?? { item: String(c.item).trim(), count: 0, cm: 0, anyCm: false }
    const used = Number(c.quantity) || 0
    if (used > 0) entry.count += used
    const cm = componentLengthCm(c)
    if (cm !== null) { entry.cm += cm; entry.anyCm = true }
    usedByName.set(key, entry)
  }

  const targets: DecrementTarget[] = []
  const notCounted: string[] = []
  for (const [key, { item, count, cm, anyCm }] of usedByName) {
    // Beads take precedence over findings on a name tie (matches the app's
    // documented "checking beads first, then findings" behaviour).
    const beadRows = beads.filter((b) => norm(b.name) === key)
    const table = beadRows.length ? 'beads' as const : 'findings' as const
    const rows = beadRows.length ? beadRows : findings.filter((f) => norm(f.name) === key)

    if (table === 'findings' && rows.some(isLengthFinding)) {
      const lengths = rows.map((r) => parseLengthCm(r.size))
      if (!anyCm || lengths.some((l) => l === null)) {
        notCounted.push(item)
      } else {
        targets.push(...cutLength(rows, lengths as number[], cm))
      }
      continue
    }

    if (count <= 0) continue
    // Rounded: a model can emit a fractional quantity; stash counts are whole.
    let left = Math.round(count)
    for (const row of rows) {
      const used = Math.min(left, Math.max(0, Number(row.quantity) || 0))
      if (used <= 0) continue
      targets.push({ table, id: row.id, used })
      left -= used
    }
  }
  return { targets, notCounted }
}

export function planStashDecrements(components: unknown[], beads: StashRow[], findings: StashRow[]): DecrementTarget[] {
  return planStash(components, beads, findings).targets
}
