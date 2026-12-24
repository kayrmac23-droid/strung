import { getAuthHeaders } from '@/lib/authClient'

// Build mode's progress, kept on the device first and synced second.
//
// "Next" used to wait for a PATCH, so with no signal it showed "Failed to
// fetch" and stayed on the step. Now every change is written to localStorage,
// shown at once, and sent when it can be. The Bench and Journal read the same
// store, so a place saved offline shows there and gets sent from there too.

export interface BuildUpdates {
  status?: 'draft' | 'in_progress' | 'completed'
  current_step?: number
  started_at?: string | null
  completed_at?: string | null
  time_taken_minutes?: number | null
  notes?: string | null
  rating?: string | null
}

interface Stored { pending?: BuildUpdates; benchMs?: number }

/**
 * ok — everything is saved. offline — keep trying. signedOut — kept, needs a
 * sign-in. rejected — the server will never accept it, so it was dropped.
 */
export type SyncResult = 'ok' | 'offline' | 'signedOut' | 'rejected'

const key = (id: string) => `strung:build:${id}`
// Backs up localStorage, which throws or is missing in some private modes.
const memory = new Map<string, Stored>()

function read(id: string): Stored {
  try {
    const raw = window.localStorage.getItem(key(id))
    if (raw) {
      const v = JSON.parse(raw)
      if (v && typeof v === 'object') return v as Stored
    }
  } catch { /* fall through to memory */ }
  return memory.get(id) ?? {}
}

function write(id: string, next: Stored) {
  const empty = !next.pending && next.benchMs === undefined
  if (empty) memory.delete(id)
  else memory.set(id, next)
  try {
    if (empty) window.localStorage.removeItem(key(id))
    else window.localStorage.setItem(key(id), JSON.stringify(next))
  } catch { /* memory still has it for this visit */ }
}

export const pendingFor = (id: string): BuildUpdates | undefined => read(id).pending

export function queueBuildUpdate(id: string, updates: BuildUpdates) {
  const s = read(id)
  write(id, { ...s, pending: { ...s.pending, ...updates } })
}

export const storedBenchMs = (id: string): number => {
  const ms = read(id).benchMs
  return typeof ms === 'number' && ms > 0 ? ms : 0
}
export const storeBenchMs = (id: string, ms: number) => write(id, { ...read(id), benchMs: ms })
export function clearBenchMs(id: string) {
  const s = read(id)
  write(id, s.pending ? { pending: s.pending } : {})
}

/**
 * A server row with this device's unsent changes laid over it. A build finished
 * on another device stays finished: an old "step 3" left on this phone must not
 * reopen it, so only notes and rating survive.
 */
export function withPending<T extends { id: string; status: string }>(build: T): T {
  const s = read(build.id)
  if (!s.pending) return build
  let pending = s.pending
  if (build.status === 'completed') {
    const { notes, rating } = pending
    pending = { ...(notes !== undefined && { notes }), ...(rating !== undefined && { rating }) }
    write(build.id, Object.keys(pending).length ? { ...s, pending } : {})
  }
  return { ...build, ...pending }
}

// A weak signal can leave a request hanging for minutes; give up and retry.
const SEND_TIMEOUT_MS = 15_000

async function send(id: string, updates: BuildUpdates): Promise<SyncResult> {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), SEND_TIMEOUT_MS)
  try {
    const res = await fetch('/api/builds', {
      method: 'PATCH',
      headers: await getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ id, ...updates }),
      signal: ctl.signal,
    })
    if (res.ok) return 'ok'
    if (res.status === 401) return 'signedOut'
    // 400: invalid. 404: the build was deleted. Neither gets better by retrying.
    if (res.status === 400 || res.status === 404) return 'rejected'
    return 'offline'
  } catch {
    return 'offline'
  } finally {
    clearTimeout(timer)
  }
}

const inFlight = new Map<string, Promise<SyncResult>>()

async function drain(id: string): Promise<SyncResult> {
  for (;;) {
    const sent = pendingFor(id)
    if (!sent) { inFlight.delete(id); return 'ok' }
    const result = await send(id, sent)
    if (result === 'offline' || result === 'signedOut') { inFlight.delete(id); return result }
    // Keep only what changed while the request was out, then go round again.
    const s = read(id)
    const left = Object.fromEntries(
      Object.entries(s.pending ?? {}).filter(([k, v]) => sent[k as keyof BuildUpdates] !== v),
    ) as BuildUpdates
    write(id, { ...s, pending: Object.keys(left).length ? left : undefined })
    if (result === 'rejected') { inFlight.delete(id); return result }
  }
}

/** Send whatever is pending. One request at a time per build, so steps can't land out of order. */
export function syncBuild(id: string): Promise<SyncResult> {
  const running = inFlight.get(id)
  if (running) return running
  if (!pendingFor(id)) return Promise.resolve('ok')
  const p = drain(id)
  inFlight.set(id, p)
  return p
}

// ── Time at the bench ──────────────────────────────────────────────────────
// Finish minus start counted nights and weekends: a three-day project read
// "4440 minutes at the bench". This counts the time build mode is actually in use.

/** With no touch for this long, assume they've left the bench. Some steps are long. */
export const IDLE_LIMIT_MS = 30 * 60_000
/** A longer silence than this (phone locked, page closed) is a break, not work. */
export const BREAK_MS = 15 * 60_000

export interface BenchClock { ms: number; last: number; touched: number }

export const startClock = (ms: number, now: number): BenchClock => ({ ms, last: now, touched: now })

/** Move the clock on to `now`. `touched` when the maker did something. */
export function advanceClock(c: BenchClock, now: number, touched = false): BenchClock {
  const gap = now - c.last
  const until = touched ? now : Math.min(now, c.touched + IDLE_LIMIT_MS)
  const add = gap > 0 && gap <= BREAK_MS ? Math.max(0, until - c.last) : 0
  return { ms: c.ms + add, last: now, touched: touched ? now : c.touched }
}

/** 45 → "45 minutes", 74 → "1 hr 14 min", 120 → "2 hrs". */
export function formatBenchTime(minutes: number): string {
  const m = Math.max(0, Math.round(minutes))
  if (m < 60) return `${m} minute${m === 1 ? '' : 's'}`
  const h = Math.floor(m / 60)
  const rest = m % 60
  const hours = `${h} hr${h === 1 ? '' : 's'}`
  return rest ? `${hours} ${rest} min` : hours
}
