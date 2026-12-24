import { useCallback, useEffect, useRef } from 'react'
import { MAX_MINUTES } from '@/lib/builds'
import { advanceClock, IDLE_LIMIT_MS, startClock, storeBenchMs, type BenchClock } from '@/lib/buildProgress'

const TICK_MS = 30_000

/**
 * While a build is on the go: count the time actually spent on it, and keep the
 * screen awake (hands full of beads can't tap a phone back to life). Both stop
 * after half an hour without a touch. Returns a function giving minutes so far.
 *
 * `persist` is false for a build not started yet — looking at one isn't work.
 */
export function useBenchSession(id: string | undefined, active: boolean, initialMs: number, persist: boolean): () => number {
  const clock = useRef<BenchClock | null>(null)
  const persistRef = useRef(persist)
  useEffect(() => { persistRef.current = persist }, [persist])

  useEffect(() => {
    if (!id || !active) return
    clock.current = startClock(initialMs, Date.now())
    let stopped = false
    let asking = false
    let lock: WakeLockSentinel | null = null

    async function keepAwake() {
      if (stopped || asking || lock || document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return
      asking = true
      try {
        const got = await navigator.wakeLock.request('screen')
        if (stopped) { got.release().catch(() => {}); return }
        lock = got
        // The browser drops the lock whenever the page is hidden.
        got.addEventListener('release', () => { if (lock === got) lock = null })
      } catch { /* low battery or unsupported: the build still works */ }
      finally { asking = false }
    }

    function move(touched: boolean) {
      if (!clock.current) return
      clock.current = advanceClock(clock.current, Date.now(), touched)
      if (persistRef.current) storeBenchMs(id!, clock.current.ms)
      if (touched) keepAwake()
      else if (clock.current.last - clock.current.touched >= IDLE_LIMIT_MS) lock?.release().catch(() => {})
    }
    const onTouch = () => move(true)
    // Hiding closes the books at that moment; coming back then sees the whole
    // absence as one gap, so one over BREAK_MS is a break.
    const onVisible = () => move(document.visibilityState === 'visible')
    // Browsers can keep this timer running in a background tab. Ticking there
    // would cut a long absence into short gaps that each count as work.
    const onTick = () => { if (document.visibilityState !== 'hidden') move(false) }
    const onLeave = () => move(false)

    keepAwake()
    const timer = setInterval(onTick, TICK_MS)
    window.addEventListener('pointerdown', onTouch)
    window.addEventListener('keydown', onTouch)
    window.addEventListener('pagehide', onLeave)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      stopped = true
      clearInterval(timer)
      window.removeEventListener('pointerdown', onTouch)
      window.removeEventListener('keydown', onTouch)
      window.removeEventListener('pagehide', onLeave)
      document.removeEventListener('visibilitychange', onVisible)
      lock?.release().catch(() => {})
    }
  }, [id, active, initialMs])

  return useCallback(() => {
    if (!clock.current) return 0
    clock.current = advanceClock(clock.current, Date.now(), true)
    return Math.min(MAX_MINUTES, Math.round(clock.current.ms / 60_000))
  }, [])
}
