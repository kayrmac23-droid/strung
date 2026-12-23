import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('@/lib/authClient', () => ({ getAuthHeaders: async (h = {}) => h }))

import {
  advanceClock, BREAK_MS, clearBenchMs, formatBenchTime, IDLE_LIMIT_MS, pendingFor, queueBuildUpdate,
  startClock, storeBenchMs, storedBenchMs, syncBuild, withPending,
} from '@/lib/buildProgress'

const MIN = 60_000
let n = 0
let id = ''
const fetchMock = vi.fn()
const reply = (status: number) => ({ ok: status < 400, status })
const bodyOf = (call: number) => JSON.parse(fetchMock.mock.calls[call][1].body)

beforeEach(() => { id = `build-${n++}`; localStorage.clear(); fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock) })
afterEach(() => { vi.unstubAllGlobals() })

describe('progress with no signal', () => {
  it('keeps every change until one request gets through', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    queueBuildUpdate(id, { status: 'in_progress', current_step: 3 })
    expect(await syncBuild(id)).toBe('offline')
    queueBuildUpdate(id, { current_step: 4 })
    expect(await syncBuild(id)).toBe('offline')
    expect(pendingFor(id)).toEqual({ status: 'in_progress', current_step: 4 })

    fetchMock.mockResolvedValue(reply(200))
    expect(await syncBuild(id)).toBe('ok')
    expect(bodyOf(2)).toEqual({ id, status: 'in_progress', current_step: 4 })
    expect(pendingFor(id)).toBeUndefined()
  })

  it('sends a step taken while a request is out, after it, never alongside', async () => {
    let finish = (_: unknown) => {}
    fetchMock.mockReturnValueOnce(new Promise(r => { finish = r })).mockResolvedValue(reply(200))
    queueBuildUpdate(id, { current_step: 1 })
    const first = syncBuild(id)
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    queueBuildUpdate(id, { current_step: 2 })
    const second = syncBuild(id)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    finish(reply(200))
    expect(await Promise.all([first, second])).toEqual(['ok', 'ok'])
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(bodyOf(1).current_step).toBe(2)
  })

  it('keeps the change on a server error or sign-out, drops one that can never be saved', async () => {
    queueBuildUpdate(id, { current_step: 1 })
    fetchMock.mockResolvedValueOnce(reply(500))
    expect(await syncBuild(id)).toBe('offline')
    fetchMock.mockResolvedValueOnce(reply(401))
    expect(await syncBuild(id)).toBe('signedOut')
    expect(pendingFor(id)).toEqual({ current_step: 1 })
    fetchMock.mockResolvedValueOnce(reply(404))
    expect(await syncBuild(id)).toBe('rejected')
    expect(pendingFor(id)).toBeUndefined()
  })

  it('shows unsent steps over the server row', () => {
    queueBuildUpdate(id, { current_step: 5 })
    expect(withPending({ id, status: 'in_progress', current_step: 2 }).current_step).toBe(5)
  })

  it('never reopens a build finished on another device', () => {
    queueBuildUpdate(id, { status: 'in_progress', current_step: 2, notes: 'mine' })
    expect(withPending({ id, status: 'completed', current_step: 7, notes: null })).toEqual({ id, status: 'completed', current_step: 7, notes: 'mine' })
    expect(pendingFor(id)).toEqual({ notes: 'mine' })
  })

  it('keeps time and unsent steps independently', () => {
    storeBenchMs(id, 5 * MIN)
    queueBuildUpdate(id, { current_step: 1 })
    clearBenchMs(id)
    expect(storedBenchMs(id)).toBe(0)
    expect(pendingFor(id)).toEqual({ current_step: 1 })
  })
})

describe('time at the bench', () => {
  it('does not count days away: 20 minutes, a night off, then 20 more is 40', () => {
    let t = Date.parse('2026-12-18T09:00:00Z')
    let c = startClock(0, t)
    const work = (minutes: number) => { for (let i = 0; i < minutes; i++) { t += MIN; c = advanceClock(c, t, i % 5 === 0) } }
    work(20)
    t += 26 * 60 * MIN
    c = advanceClock(c, t, true)
    work(20)
    expect(c.ms).toBe(40 * MIN)
  })

  it('stops after half an hour without a touch, though the page stays open', () => {
    let c = startClock(0, 0)
    for (let t = MIN; t <= 600 * MIN; t += MIN) c = advanceClock(c, t)
    expect(c.ms).toBe(IDLE_LIMIT_MS)
  })

  it('counts a short gap (phone locked mid-step) but not a longer one', () => {
    expect(advanceClock(startClock(0, 0), BREAK_MS, true).ms).toBe(BREAK_MS)
    expect(advanceClock(startClock(0, 0), BREAK_MS + 1, true).ms).toBe(0)
  })

  it('reads as hours and minutes', () => {
    expect([1, 45, 60, 74, 120, 4440].map(formatBenchTime)).toEqual(['1 minute', '45 minutes', '1 hr', '1 hr 14 min', '2 hrs', '74 hrs'])
  })
})
