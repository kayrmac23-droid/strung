// Write validation for /api/builds.
//
// The route only whitelisted field NAMES, so any value went into the row: a
// status of "banana" (which the journal then filed under neither tab), a rating
// outside the three the UI knows, a negative current_step, or a design of any
// size. That last one mattered — the Make page saved its preview image into the
// design as a ~2MB base64 data URI, and every journal load then pulled every
// one of those back down.

export const BUILD_STATUSES = ['draft', 'in_progress', 'completed'] as const
export const BUILD_RATINGS = ['loved_it', 'good', 'could_be_better'] as const

// A real design is a few KB. This leaves plenty of headroom while refusing
// anything that has an image (or similar) embedded in it.
export const MAX_DESIGN_CHARS = 100_000
const MAX_TITLE_CHARS = 200
export const MAX_NOTES_CHARS = 5_000
const MAX_STEP = 10_000
export const MAX_MINUTES = 60 * 24 * 365

export type BuildInputResult =
  | { ok: true; fields: Record<string, unknown> }
  | { ok: false; error: string }

const fail = (error: string): BuildInputResult => ({ ok: false, error })

function isTimestamp(v: unknown): boolean {
  return typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v))
}

/**
 * Strip render-only fields a client may have attached to a design before it is
 * stored. `imageUrl` is the Make page's preview — a data URI, regenerated on
 * demand, and far too large to keep in a jsonb row.
 */
export function storableDesign(design: Record<string, unknown>): Record<string, unknown> {
  const rest = { ...design }
  delete rest.imageUrl
  return rest
}

export function cleanBuildInput(data: Record<string, unknown>, partial: boolean): BuildInputResult {
  const fields: Record<string, unknown> = {}
  const has = (k: string) => k in data && data[k] !== undefined

  if (has('title')) {
    const t = data.title
    if (typeof t !== 'string' || !t.trim()) return fail('Invalid title')
    fields.title = t.trim().slice(0, MAX_TITLE_CHARS)
  } else if (!partial) {
    return fail('Missing title')
  }

  if (has('design')) {
    const d = data.design
    if (!d || typeof d !== 'object' || Array.isArray(d)) return fail('Invalid design')
    const design = storableDesign(d as Record<string, unknown>)
    if (JSON.stringify(design).length > MAX_DESIGN_CHARS) return fail('Design too large')
    fields.design = design
  } else if (!partial) {
    return fail('Missing design')
  }

  if (has('status')) {
    if (!(BUILD_STATUSES as readonly unknown[]).includes(data.status)) return fail('Invalid status')
    fields.status = data.status
  }

  if (has('current_step')) {
    const n = data.current_step
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > MAX_STEP) return fail('Invalid current_step')
    fields.current_step = n
  }

  for (const key of ['started_at', 'completed_at'] as const) {
    if (!has(key)) continue
    const v = data[key]
    if (v !== null && !isTimestamp(v)) return fail(`Invalid ${key}`)
    fields[key] = v
  }

  if (has('time_taken_minutes')) {
    const n = data.time_taken_minutes
    if (n !== null && (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > MAX_MINUTES)) {
      return fail('Invalid time_taken_minutes')
    }
    fields.time_taken_minutes = n
  }

  if (has('notes')) {
    const v = data.notes
    if (v !== null && typeof v !== 'string') return fail('Invalid notes')
    if (typeof v === 'string' && v.length > MAX_NOTES_CHARS) return fail('Notes are too long')
    fields.notes = v
  }

  if (has('rating')) {
    const v = data.rating
    if (v !== null && !(BUILD_RATINGS as readonly unknown[]).includes(v)) return fail('Invalid rating')
    fields.rating = v
  }

  return { ok: true, fields }
}

/**
 * Columns for the list form of GET /api/builds.
 *
 * The list used to `select('*')`, so every Bench and Journal load pulled every
 * design whole. Three rows saved before `storableDesign()` existed still held a
 * ~2.7MB preview image each, which made that one response about 7.9MB. Naming
 * the design keys the cards read means a stray large field can never travel
 * with the list again. A page that needs the whole design uses `GET ?id=`.
 */
const LIST_DESIGN_KEYS = ['description', 'pieceType', 'difficulty', 'estimatedTime', 'components', 'steps'] as const

const LIST_ROW_COLUMNS = [
  'id', 'title', 'status', 'current_step', 'started_at', 'completed_at',
  'time_taken_minutes', 'rating', 'notes', 'created_at',
] as const

export const BUILD_LIST_SELECT = [
  ...LIST_ROW_COLUMNS,
  ...LIST_DESIGN_KEYS.map((k) => `design_${k}:design->${k}`),
].join(', ')

/** Fold the aliased `design_*` columns back into the `design` object the pages read. */
export function toListBuild(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const k of LIST_ROW_COLUMNS) out[k] = row[k]
  const design: Record<string, unknown> = {}
  for (const k of LIST_DESIGN_KEYS) {
    const v = row[`design_${k}`]
    // A key missing from the jsonb comes back null; leave it out, as it was.
    if (v !== null && v !== undefined) design[k] = v
  }
  out.design = design
  return out
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/**
 * `builds.design` is jsonb, so guard the two lists every page maps over: an
 * older or hand-edited row degrades to "no steps", and one null entry can't
 * throw during render.
 */
export function guardDesign(raw: unknown): Record<string, unknown> & { steps: Record<string, unknown>[]; components: Record<string, unknown>[] } {
  const design = isRecord(raw) ? raw : {}
  return {
    ...design,
    steps: Array.isArray(design.steps) ? design.steps.filter(isRecord) : [],
    components: Array.isArray(design.components) ? design.components.filter(isRecord) : [],
  }
}
