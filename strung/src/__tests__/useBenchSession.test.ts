import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useBenchSession } from '@/lib/useBenchSession'

const MIN = 60_000
let visibility: DocumentVisibilityState = 'visible'

function setVisible(v: DocumentVisibilityState) {
  visibility = v
  document.dispatchEvent(new Event('visibilitychange'))
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-24T10:00:00Z'))
  visibility = 'visible'
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)
  localStorage.clear()
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

describe('useBenchSession', () => {
  it('counts time on a visible page, tick by tick', () => {
    const { result } = renderHook(() => useBenchSession('b1', true, 0, true))
    vi.advanceTimersByTime(10 * MIN)
    expect(result.current()).toBe(10)
  })

  it('treats a long hidden spell as a break even while the timer keeps ticking', () => {
    const { result } = renderHook(() => useBenchSession('b1', true, 0, true))
    vi.advanceTimersByTime(5 * MIN)
    setVisible('hidden')
    vi.advanceTimersByTime(20 * MIN) // background ticks keep firing
    setVisible('visible')
    expect(result.current()).toBe(5)
  })

  it('still counts a short hidden spell', () => {
    const { result } = renderHook(() => useBenchSession('b1', true, 0, true))
    vi.advanceTimersByTime(5 * MIN)
    setVisible('hidden')
    vi.advanceTimersByTime(4 * MIN)
    setVisible('visible')
    expect(result.current()).toBe(9)
  })
})
