import type { SupabaseClient } from '@supabase/supabase-js'

// Per-user daily ceilings on the paid AI calls.
//
// `rateLimit()` is per serverless instance and resets whenever a fresh instance
// spins up, so it stops a runaway loop but not a patient script on an open
// signup. This counts rows in `usage_events` instead, so the ceiling survives
// across instances and deploys. Setup SQL lives in README.md → "Set up the
// database".

// Image renders are the priciest call. The text routes had no daily ceiling at
// all — only the per-instance burst limit — so one scripted account on an open
// signup could run Claude calls around the clock. These sit well above what a
// maker uses in a long session at the bench; they exist to bound a runaway
// bill, not to ration normal use. Tune them here.
export const DAILY_CAPS = {
  image: 25,
  make: 100,
  codesign: 200,
  identify: 60,
  'parse-stash': 60,
} as const

export type DailyKind = keyof typeof DAILY_CAPS

export const IMAGE_DAILY_CAP = DAILY_CAPS.image

const DAY_MS = 24 * 60 * 60 * 1000

export type DailyAllowance = {
  allowed: boolean
  // false when the count could not be read (table missing, DB down): the call
  // went ahead unmetered.
  checked: boolean
}

/**
 * Check the user's allowance for `kind` over the last 24h, without recording
 * anything. Pair with `recordDailyUse()` once the call has actually succeeded.
 *
 * Fails OPEN on a database error. The preview is non-critical, and refusing it
 * because a bookkeeping table is unreachable would break a feature to guard a
 * bill; the error is logged so a missing table is visible, not silent.
 */
export async function checkDailyAllowance(
  supabase: SupabaseClient,
  userId: string,
  kind: string,
  cap: number,
  now: number = Date.now(),
): Promise<DailyAllowance> {
  const since = new Date(now - DAY_MS).toISOString()
  const { count, error } = await supabase
    .from('usage_events')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('kind', kind)
    .gte('created_at', since)
  if (error || count === null) {
    console.error('daily cap read failed (allowing):', error?.message ?? 'no count returned')
    return { allowed: true, checked: false }
  }
  return { allowed: count < cap, checked: true }
}

/**
 * Count one use of `kind` against the user's daily allowance.
 *
 * Recorded after the paid call succeeds, not before it. Recording up front
 * charged a use for every render that then failed upstream — an OpenAI outage
 * spent the whole day's allowance on errors, and users cannot delete their own
 * rows (deliberately: see the README policies) to get it back. The cost is that
 * concurrent requests can overshoot the cap by a few; the per-minute burst
 * limit bounds that, and it is acceptable for a spend guard.
 */
export async function recordDailyUse(supabase: SupabaseClient, userId: string, kind: string): Promise<void> {
  const { error } = await supabase.from('usage_events').insert({ user_id: userId, kind })
  if (error) console.error('daily cap record failed:', error.message)
}

const CAP_MESSAGES: Record<DailyKind, string> = {
  image: 'Daily preview limit reached — your designs are unaffected. Try again tomorrow.',
  make: 'Daily design limit reached — your saved designs are unaffected. Try again tomorrow.',
  codesign: 'Daily co-design limit reached — try again tomorrow.',
  identify: 'Daily photo identification limit reached — you can still add beads by hand.',
  'parse-stash': 'Daily list-parsing limit reached — you can still add beads by hand.',
}

export function dailyCapReached(kind: DailyKind = 'image'): Response {
  return new Response(
    JSON.stringify({ error: CAP_MESSAGES[kind] }),
    { status: 429, headers: { 'Content-Type': 'application/json', 'Retry-After': '3600' } },
  )
}
