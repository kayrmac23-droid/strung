import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const ID = '44444444-4444-4444-8444-444444444440'
const rpc = vi.fn()
let user: { id: string } | null
let tables: Record<string, unknown>

vi.mock('@/lib/auth', () => ({
  getUserFromRequest: async () => user,
  getAuthenticatedClient: () => ({
    rpc,
    from: (t: string) => {
      const q = { select: () => q, eq: () => q, order: async () => ({ data: tables[t], error: null }), maybeSingle: async () => ({ data: tables[t], error: null }) }
      return q
    },
  }),
}))

import { POST } from '@/app/api/builds/stash/route'

const post = (body: unknown) => POST(new NextRequest('http://localhost/api/builds/stash', { method: 'POST', body: JSON.stringify(body), headers: { Authorization: 'Bearer t' } }))

beforeEach(() => {
  user = { id: 'user-1' }
  rpc.mockReset().mockResolvedValue({ data: '2026-12-23T00:00:00Z', error: null })
  tables = {
    builds: { id: ID, status: 'completed', stash_updated_at: null, components: [{ item: 'Garnet', quantity: 15 }] },
    beads: [{ id: 'a', name: 'Garnet', quantity: 10 }, { id: 'b', name: 'Garnet', quantity: 10 }],
    findings: [],
  }
})

describe('POST /api/builds/stash', () => {
  it('takes the materials out in one database call', async () => {
    const res = await post({ id: ID })
    expect(await res.json()).toEqual({ updated: 2, stash_updated_at: '2026-12-23T00:00:00Z', notCounted: [] })
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(rpc).toHaveBeenCalledWith('take_build_from_stash', {
      p_build_id: ID,
      p_items: [{ table: 'beads', id: 'a', used: 10 }, { table: 'beads', id: 'b', used: 5 }],
    })
  })

  it('cuts measured chain by length and names unmeasured chain', async () => {
    tables.builds = { ...(tables.builds as object), components: [{ item: 'Gold chain', quantity: 1, lengthCm: 45 }, { item: 'Curb chain', quantity: 1, lengthCm: 20 }] }
    tables.findings = [
      { id: 'c1', name: 'Gold chain', quantity: 1, type: 'chain', size: '1m' },
      { id: 'c2', name: 'Curb chain', quantity: 1, type: 'chain', size: 'small' },
    ]
    expect(await (await post({ id: ID })).json()).toMatchObject({ updated: 1, notCounted: ['Curb chain'] })
    expect(rpc).toHaveBeenCalledWith('take_build_from_stash', {
      p_build_id: ID,
      p_items: [{ table: 'findings', id: 'c1', used: 0, size: '55cm' }],
    })
  })

  it('does not subtract twice', async () => {
    tables.builds = { ...(tables.builds as object), stash_updated_at: '2026-12-01T00:00:00Z' }
    expect(await (await post({ id: ID })).json()).toMatchObject({ already: true, updated: 0 })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('reports a second tab getting there first', async () => {
    rpc.mockResolvedValue({ data: null, error: null })
    expect(await (await post({ id: ID })).json()).toMatchObject({ already: true })
  })

  it('leaves the offer open when nothing matched', async () => {
    tables.beads = []
    expect(await (await post({ id: ID })).json()).toEqual({ updated: 0, stash_updated_at: null, notCounted: [] })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('refuses signed-out, unknown and unfinished builds', async () => {
    tables.builds = { ...(tables.builds as object), status: 'in_progress' }
    expect((await post({ id: ID })).status).toBe(409)
    tables.builds = null
    expect((await post({ id: ID })).status).toBe(404)
    expect((await post({ id: 'nope' })).status).toBe(404)
    user = null
    expect((await post({ id: ID })).status).toBe(401)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('answers 500 when the database refuses', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'x' } })
    expect((await post({ id: ID })).status).toBe(500)
  })
})
