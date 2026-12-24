import { NextRequest, NextResponse } from 'next/server'
import { getUserFromRequest, getAuthenticatedClient } from '@/lib/auth'
import { rateLimit, tooManyRequests } from '@/lib/rateLimit'
import { getToken, parseBody, isUuid } from '@/lib/apiRequest'
import { planStash } from '@/lib/stashDecrement'

const RATE_LIMIT = 30
const RATE_WINDOW_MS = 60_000

/**
 * Take a finished build's materials out of the stash, once.
 *
 * The build page used to do this itself with one PATCH per stash row. A dropped
 * connection left it half done, and nothing recorded that it had happened, so it
 * could only ever be offered in the moment after finishing. The database
 * function marks the build and subtracts in one transaction.
 */
export async function POST(req: NextRequest) {
  const user = await getUserFromRequest(req)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const limit = rateLimit(`builds-stash:${user.id}`, RATE_LIMIT, RATE_WINDOW_MS)
  if (!limit.allowed) return tooManyRequests(limit.retryAfter)
  const body = await parseBody(req)
  if (!body) return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  if (!isUuid(body.id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const supabase = getAuthenticatedClient(getToken(req))

  const [build, beads, findings] = await Promise.all([
    supabase.from('builds').select('id, status, stash_updated_at, components:design->components')
      .eq('user_id', user.id).eq('id', body.id).maybeSingle(),
    supabase.from('beads').select('id, name, quantity').eq('user_id', user.id).order('created_at'),
    supabase.from('findings').select('id, name, quantity, type, size').eq('user_id', user.id).order('created_at'),
  ])
  const readError = build.error || beads.error || findings.error
  if (readError) {
    console.error('builds/stash read error:', readError)
    return NextResponse.json({ error: 'Database error' }, { status: 500 })
  }
  if (!build.data) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  if (build.data.status !== 'completed') {
    return NextResponse.json({ error: 'This build is not finished yet.' }, { status: 409 })
  }
  if (build.data.stash_updated_at) {
    return NextResponse.json({ updated: 0, stash_updated_at: build.data.stash_updated_at, already: true })
  }

  const components = Array.isArray(build.data.components) ? build.data.components : []
  const { targets, notCounted } = planStash(components, beads.data ?? [], findings.data ?? [])
  // Not marked as done: the maker may rename a stash item to match and retry.
  if (targets.length === 0) return NextResponse.json({ updated: 0, stash_updated_at: null, notCounted })

  const { data: takenAt, error } = await supabase
    .rpc('take_build_from_stash', { p_build_id: body.id, p_items: targets })
  if (error) {
    console.error('builds/stash rpc error:', error)
    return NextResponse.json({ error: 'Database error' }, { status: 500 })
  }
  // Null: another tab got there between the read above and this call.
  if (!takenAt) return NextResponse.json({ updated: 0, stash_updated_at: new Date().toISOString(), already: true })
  return NextResponse.json({ updated: targets.length, stash_updated_at: takenAt, notCounted })
}
