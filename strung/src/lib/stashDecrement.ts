// Plans the stash subtractions for a finished build.
//
// A design's components hold stash item names + quantities. Two things make the
// name match less simple than it looks:
//  - two components can name the same stash item, so usage is summed per name
//    first and each row is touched once;
//  - two stash rows can share a name (the same bead bought twice), so what was
//    used is taken from the first row until it is empty, then the next. Only
//    the first row used to be reduced: using 15 from 10 + 10 left 10, not 5.

export type StashRow = { id: string; name: string; quantity: number }
export type UsedComponent = { item?: unknown; quantity?: unknown }
/** `used` is how many to take off the row — never more than it holds. */
export type DecrementTarget = { table: 'beads' | 'findings'; id: string; used: number }

const norm = (s: unknown) => (typeof s === 'string' ? s.trim().toLowerCase() : '')

export function planStashDecrements(
  components: unknown[],
  beads: StashRow[],
  findings: StashRow[],
): DecrementTarget[] {
  // Sum the quantity used per (normalised) component name across all components.
  const usedByName = new Map<string, number>()
  for (const raw of components) {
    const c = (raw && typeof raw === 'object' ? raw : {}) as UsedComponent
    const key = norm(c.item)
    if (!key) continue
    const used = Number(c.quantity) || 0
    if (used <= 0) continue
    usedByName.set(key, (usedByName.get(key) ?? 0) + used)
  }

  const targets: DecrementTarget[] = []
  for (const [key, total] of usedByName) {
    // Beads take precedence over findings on a name tie (matches the app's
    // documented "checking beads first, then findings" behaviour).
    const beadRows = beads.filter((b) => norm(b.name) === key)
    const table = beadRows.length ? 'beads' as const : 'findings' as const
    const rows = beadRows.length ? beadRows : findings.filter((f) => norm(f.name) === key)
    // Rounded: a model can emit a fractional quantity; stash counts are whole.
    let left = Math.round(total)
    for (const row of rows) {
      const used = Math.min(left, Math.max(0, Number(row.quantity) || 0))
      if (used <= 0) continue
      targets.push({ table, id: row.id, used })
      left -= used
    }
  }
  return targets
}
