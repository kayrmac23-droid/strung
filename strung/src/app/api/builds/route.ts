import { NextRequest, NextResponse } from 'next/server'
import { getUserFromRequest, getAuthenticatedClient } from '@/lib/auth'
import { rateLimit, tooManyRequests } from '@/lib/rateLimit'
import { getToken, parseBody, isUuid } from '@/lib/apiRequest'
import { cleanBuildInput, toListBuild, BUILD_LIST_SELECT } from '@/lib/builds'

// Set well above the AI-route limits: the UI legitimately bursts this route —
// decrementStash() is per-row and the journal loads/saves in quick succession —
// so this is only a guard against runaway loops, not a tight throttle.
const RATE_LIMIT = 120
const RATE_WINDOW_MS = 60_000

function rateLimited(userId: string): Response | null {
  const limit = rateLimit(`builds:${userId}`, RATE_LIMIT, RATE_WINDOW_MS)
  return limit.allowed ? null : tooManyRequests(limit.retryAfter)
}

export async function GET(req: NextRequest) {
  const id = new URL(req.url).searchParams.get('id')
  const user = await getUserFromRequest(req)

  // The list form answers [] without auth so the journal can render an empty
  // state signed out. The ?id= form must not: it returns a single object, and
  // handing the build page an array where it expects an object left it reading
  // properties off [] and rendering a broken build rather than a sign-in
  // prompt. Shape of the response has to match the shape of the request.
  if (!user) {
    return id
      ? NextResponse.json({ error: 'Sign in to open this build.' }, { status: 401 })
      : NextResponse.json([])
  }
  const limited = rateLimited(user.id)
  if (limited) return limited
  const supabase = getAuthenticatedClient(getToken(req))

  // ?id= returns a single build (or 404) instead of the full list.
  if (id) {
    if (!isUuid(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    const { data, error } = await supabase
      .from('builds')
      .select('*')
      .eq('user_id', user.id)
      .eq('id', id)
      .maybeSingle()
    if (error) {
      console.error('builds GET error:', error)
      return NextResponse.json({ error: 'Database error' }, { status: 500 })
    }
    if (!data) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    return NextResponse.json(data)
  }

  const { data, error } = await supabase
    .from('builds')
    .select(BUILD_LIST_SELECT)
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
  if (error) {
    console.error('builds GET error:', error)
    return NextResponse.json({ error: 'Database error' }, { status: 500 })
  }
  return NextResponse.json(((data ?? []) as unknown as Record<string, unknown>[]).map(toListBuild))
}

export async function POST(req: NextRequest) {
  const user = await getUserFromRequest(req)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const limited = rateLimited(user.id)
  if (limited) return limited
  const supabase = getAuthenticatedClient(getToken(req))
  const body = await parseBody(req)
  if (!body) return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  const cleaned = cleanBuildInput(body, false)
  if (!cleaned.ok) return NextResponse.json({ error: cleaned.error }, { status: 400 })
  const { data, error } = await supabase
    .from('builds')
    .insert({ ...cleaned.fields, user_id: user.id })
    .select()
    .single()
  if (error) {
    console.error('builds POST error:', error)
    return NextResponse.json({ error: 'Database error' }, { status: 500 })
  }
  return NextResponse.json(data)
}

export async function PATCH(req: NextRequest) {
  const user = await getUserFromRequest(req)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const limited = rateLimited(user.id)
  if (limited) return limited
  const supabase = getAuthenticatedClient(getToken(req))
  const body = await parseBody(req)
  if (!body) return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  const { id, ...raw } = body
  if (typeof id !== 'string' || !id) return NextResponse.json({ error: 'Missing id' }, { status: 400 })
  if (!isUuid(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const cleaned = cleanBuildInput(raw, true)
  if (!cleaned.ok) return NextResponse.json({ error: cleaned.error }, { status: 400 })
  if (Object.keys(cleaned.fields).length === 0) return NextResponse.json({ error: 'Nothing to update' }, { status: 400 })
  const { data, error } = await supabase
    .from('builds')
    .update(cleaned.fields)
    .eq('id', id)
    .eq('user_id', user.id)
    .select()
    .maybeSingle()
  if (error) {
    console.error('builds PATCH error:', error)
    return NextResponse.json({ error: 'Database error' }, { status: 500 })
  }
  if (!data) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return NextResponse.json(data)
}

export async function DELETE(req: NextRequest) {
  const user = await getUserFromRequest(req)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const limited = rateLimited(user.id)
  if (limited) return limited
  const supabase = getAuthenticatedClient(getToken(req))
  const { searchParams } = new URL(req.url)
  const id = searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 })
  if (!isUuid(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const { error } = await supabase.from('builds').delete().eq('id', id).eq('user_id', user.id)
  if (error) {
    console.error('builds DELETE error:', error)
    return NextResponse.json({ error: 'Database error' }, { status: 500 })
  }
  return NextResponse.json({ success: true })
}
