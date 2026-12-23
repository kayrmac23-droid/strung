import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('@/lib/authClient', () => ({ getAuthHeaders: async (h = {}) => h }))

import { createDraftSaver } from '@/lib/draftSaver'

const fetchMock = vi.fn()
const reply = (status: number, id?: string) => ({ ok: status < 400, status, json: async () => ({ id }) })
const calls = () => fetchMock.mock.calls.map(c => [c[1].method, JSON.parse(c[1].body)] as const)

beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock) })
afterEach(() => { vi.unstubAllGlobals() })

describe('draft saver', () => {
  it('saves an adjustment to the same entry, even when the first save is still out', async () => {
    fetchMock.mockResolvedValue(reply(200, 'a'))
    const s = createDraftSaver()
    const first = s.save({ title: 'One' })
    const second = s.save({ title: 'One, longer' })
    expect(await first).toEqual({ id: 'a', current: true })
    expect(await second).toEqual({ id: 'a', current: true })
    expect(calls().map(c => c[0])).toEqual(['POST', 'PATCH'])
    expect(calls()[0][1].status).toBe('draft')
    expect(calls()[1][1]).toMatchObject({ id: 'a', title: 'One, longer' })
  })

  it('gives a new design its own entry and leaves the old one alone', async () => {
    fetchMock.mockResolvedValueOnce(reply(200, 'a')).mockResolvedValueOnce(reply(200, 'b'))
    const s = createDraftSaver()
    const first = s.save({ title: 'One' })
    s.startNew()
    expect(await s.save({ title: 'Two' })).toEqual({ id: 'b', current: true })
    expect(await first).toEqual({ id: 'a', current: false })
    expect(calls().map(c => c[0])).toEqual(['POST', 'POST'])
  })

  it('reports a failed save and succeeds on the next try', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(reply(500)).mockResolvedValueOnce(reply(200, 'a'))
    const s = createDraftSaver()
    expect((await s.save({ title: 'One' })).id).toBeNull()
    expect((await s.save({ title: 'One' })).id).toBeNull()
    expect((await s.save({ title: 'One' })).id).toBe('a')
  })

  it('saves again when the entry was removed elsewhere, but not on a server error', async () => {
    const s = createDraftSaver()
    s.adopt('gone')
    fetchMock.mockResolvedValueOnce(reply(500))
    expect((await s.save({ title: 'One' })).id).toBeNull()
    fetchMock.mockResolvedValueOnce(reply(404)).mockResolvedValueOnce(reply(200, 'new'))
    expect((await s.save({ title: 'One' })).id).toBe('new')
    expect(await s.settledId()).toBe('new')
  })
})
