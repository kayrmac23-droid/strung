'use client'
export const dynamic = 'force-dynamic'

import { useEffect, useMemo, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import Nav from '@/components/Nav'
import Bead, { CurrentBead, OpenBead } from '@/components/Bead'
import StrandLoader from '@/components/StrandLoader'
import { beadFormFor, nominalPx, safeHex, stepColours } from '@/lib/bead'
import { getAuthHeaders } from '@/lib/authClient'
import { guardDesign, MAX_NOTES_CHARS } from '@/lib/builds'
import { clearBenchMs, formatBenchTime, queueBuildUpdate, storedBenchMs, syncBuild, withPending, type BuildUpdates, type SyncResult } from '@/lib/buildProgress'
import { guideHref } from '@/lib/guideLinks'
import { useBenchSession } from '@/lib/useBenchSession'

const RETRY_MS = 20_000

interface Step {
  id: number
  instruction: string
  material: string | null
  technique: string | null
  tip: string | null
}

interface Design {
  title: string
  description: string
  difficulty: string
  estimatedTime: string
  pieceType: string
  components: { item: string; quantity: number; note: string }[]
  steps: Step[]
}

interface Build {
  id: string
  title: string
  design: Design
  status: 'draft' | 'in_progress' | 'completed'
  current_step: number
  started_at: string | null
  completed_at: string | null
  time_taken_minutes: number | null
  rating: string | null
  notes: string | null
  // When the materials were taken out of the stash; null until they are.
  stash_updated_at?: string | null
}

const ratingLabels: Record<string, string> = {
  loved_it: 'Loved it',
  good: 'Good',
  could_be_better: 'Could be better',
}

export default function BuildPage() {
  const params = useParams<{ id: string }>()
  const id = params?.id
  const router = useRouter()
  // Stash beads, only to colour the progress strand and the step's materials.
  // Best-effort: build mode works the same without them.
  const [stashBeads, setStashBeads] = useState<Array<{ name: string; hex?: string; shape?: string; type?: string }>>([])

  const [build, setBuild] = useState<Build | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notes, setNotes] = useState('')
  const [rating, setRating] = useState<string>('')
  const [stashOpen, setStashOpen] = useState(false)
  const [savedNote, setSavedNote] = useState(false)
  // Whether everything shown has reached the server.
  const [sync, setSync] = useState<SyncResult>('ok')
  // Time already spent here, from the server or this device, whichever is more.
  const [initialMs, setInitialMs] = useState(0)
  const [decrementing, setDecrementing] = useState(false)
  const [stashNote, setStashNote] = useState('')
  const [signedOut, setSignedOut] = useState(false)

  useEffect(() => {
    if (!id) return
    let cancelled = false

    async function loadBuild() {
      setLoading(true)
      setError('')
      try {
        const res = await fetch(`/api/builds?id=${encodeURIComponent(id)}`, { headers: await getAuthHeaders() })
        const record = await res.json().catch(() => null)
        if (cancelled) return
        setSignedOut(res.status === 401)
        if (!res.ok || record?.error || !record?.id) throw new Error(record?.error || 'Build not found')
        const own: Build = withPending(record)
        setBuild({ ...own, design: guardDesign(record.design) as unknown as Design })
        // Read once per visit: the clock runs on from here.
        setInitialMs(own.status === 'completed' ? 0 : Math.max((Number(record.time_taken_minutes) || 0) * 60_000, storedBenchMs(id)))
        // Steps taken with no signal on an earlier visit.
        syncBuild(id).then(result => { if (!cancelled) setSync(result) })
        setNotes(own.notes || '')
        setRating(own.rating || '')
      } catch (e: unknown) {
        const message = e instanceof Error ? e.message : 'Failed to load build'
        if (!cancelled) setError(message)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    loadBuild()
    ;(async () => {
      try {
        const res = await fetch('/api/inventory', { headers: await getAuthHeaders() })
        if (!res.ok) return
        const d = await res.json()
        if (!cancelled && Array.isArray(d.beads)) setStashBeads(d.beads)
      } catch { /* colours are decoration only */ }
    })()
    return () => {
      cancelled = true
    }
  }, [id])

  const benchMinutes = useBenchSession(id, !!build && build.status !== 'completed', initialMs, build?.status === 'in_progress')

  const steps = build?.design.steps || []
  const totalSteps = steps.length

  const activeStepIndex = useMemo(() => {
    if (!build) return 0
    if (build.status === 'completed') return Math.max(0, totalSteps - 1)
    return Math.min(Math.max(build.current_step, 0), Math.max(totalSteps - 1, 0))
  }, [build, totalSteps])

  const activeStep = steps[activeStepIndex]

  // Show the change at once and keep it on this device, then send it. Moving to
  // the next step never waits for the network.
  async function save(updates: BuildUpdates): Promise<SyncResult> {
    if (!build) return 'ok'
    setBuild(prev => (prev ? { ...prev, ...updates } : prev))
    queueBuildUpdate(build.id, updates)
    const result = await syncBuild(build.id)
    setSync(result)
    return result
  }

  // Anything unsent: try again when the signal returns, and every so often in
  // case the phone never says so.
  useEffect(() => {
    if (!id || (sync !== 'offline' && sync !== 'signedOut')) return
    const retry = () => { syncBuild(id).then(setSync) }
    window.addEventListener('online', retry)
    const timer = setInterval(retry, RETRY_MS)
    return () => { window.removeEventListener('online', retry); clearInterval(timer) }
  }, [id, sync])

  // Take the exact materials used (design components hold stash item names +
  // quantities) out of the stash. The server does it once, all or nothing.
  async function decrementStash() {
    if (!build) return
    setDecrementing(true)
    setStashNote('')
    try {
      // The server only accepts a build it knows is finished.
      const synced = await syncBuild(build.id)
      setSync(synced)
      if (synced !== 'ok') throw new Error('not synced')
      const res = await fetch('/api/builds/stash', {
        method: 'POST',
        headers: await getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ id: build.id }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error('failed')
      setBuild(prev => (prev ? { ...prev, stash_updated_at: data.stash_updated_at ?? null } : prev))
      setStashOpen(false)
      // Chain and wire whose length isn't recorded are left as they are.
      const notCounted: string[] = Array.isArray(data.notCounted) ? data.notCounted.filter((n: unknown) => typeof n === 'string') : []
      const leftAlone = notCounted.length
        ? ` ${notCounted.join(', ')} ${notCounted.length === 1 ? 'was' : 'were'} left as ${notCounted.length === 1 ? 'it was' : 'they were'}: chain and wire come off by length, and your stash doesn’t record one. Add a length like “1m” to the item’s size to have it measured next time.`
        : ''
      setStashNote(
        (data.already ? 'These materials were already taken out of your stash.'
          : data.updated > 0 ? `Stash updated — ${data.updated} item${data.updated === 1 ? '' : 's'} subtracted.`
          : 'Nothing was subtracted: no material matched a stash item by name with any left.') + leftAlone
      )
    } catch {
      setStashNote('Couldn’t update your stash, so nothing was subtracted. Try again now, or later from the journal.')
    } finally {
      setDecrementing(false)
    }
  }

  function goToStep(stepIndex: number) {
    if (!build || build.status === 'completed') return
    save({
      status: 'in_progress',
      current_step: stepIndex,
      time_taken_minutes: benchMinutes(),
      ...(build.started_at ? {} : { started_at: new Date().toISOString() }),
    })
  }

  async function completeBuild() {
    if (!build || build.status === 'completed') return
    const minutes = Math.max(1, benchMinutes())
    setStashNote('')
    setStashOpen(true)
    clearBenchMs(build.id)
    await save({
      status: 'completed',
      current_step: Math.max(totalSteps - 1, 0),
      completed_at: new Date().toISOString(),
      time_taken_minutes: minutes,
      notes: notes.trim() || null,
      rating: rating || null,
    })
  }

  async function saveReflection(): Promise<boolean> {
    setSaving(true)
    setSavedNote(false)
    const result = await save({ notes: notes.trim() || null, rating: rating || null })
    setSaving(false)
    setSavedNote(result === 'ok')
    return result === 'ok'
  }

  if (loading) {
    return (
      <>
        <Nav />
        <main id="main" className="page-main">
          <div style={{ display: 'flex', justifyContent: 'center', padding: '80px 20px' }}><StrandLoader label="Laying out the steps…" /></div>
        </main>
      </>
    )
  }

  if (!build) {
    return (
      <>
        <Nav />
        <main id="main" className="page-main">
          <div className="wrap" style={{ paddingTop: 60, paddingBottom: 60 }}>
            <p role="alert" style={{ color: 'var(--madder-text)', fontFamily: 'var(--font-mono)' }}>{error || 'Build not found'}</p>
            <div style={{ display: 'flex', gap: 10, marginTop: 20 }}>
              {signedOut && <Link href="/account" className="btn-primary">Sign in</Link>}
              <Link href="/journal" className="btn-outline">Back to journal</Link>
            </div>
          </div>
        </main>
      </>
    )
  }

  const done = build.status === 'completed'
  const colours = stepColours(steps, stashBeads)
  // Offered until it has been done, not just in the moment after finishing.
  const canTakeFromStash = done && !build.stash_updated_at && (build.design.components?.length ?? 0) > 0
  const isLast = activeStepIndex >= totalSteps - 1
  const pad2 = (n: number) => String(n).padStart(2, '0')
  // What goes on the board: the step's material, else the stash bead its
  // instruction names (many steps leave `material` null). Longest name wins so
  // "garnet rondelle" beats "garnet". Nothing found → the panel is left out
  // rather than claiming the step needs nothing.
  const material = activeStep?.material?.trim() || ''
  const boardText = `${material} ${activeStep?.instruction ?? ''}`.toLowerCase()
  const materialBead = [...stashBeads]
    .filter(b => typeof b.name === 'string' && b.name.trim().length >= 3)
    .sort((a, b) => b.name.length - a.name.length)
    .find(b => boardText.includes(b.name.trim().toLowerCase()))
  const guide = guideHref(activeStep?.technique)
  const boardLabel = material || materialBead?.name || ''

  return (
    <>
      <a href="#main" className="skip-link">Skip to content</a>
      <main id="main" className="page-main page-main--bare" style={{ display: 'flex', flexDirection: 'column' }}>
        {/* Build mode drops the studio nav: one bar, one way out. */}
        <div className="build-bar">
          <Link href="/bench" className="link-quiet" style={{ fontSize: 'var(--fs-2xs)', letterSpacing: '.14em', textTransform: 'uppercase' }}>× Leave the bench</Link>
          <span style={{ color: 'var(--cream)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>{build.title}</span>
          <span style={{ color: 'var(--tan)' }}>{done ? 'Finished' : totalSteps ? `${pad2(activeStepIndex + 1)} / ${pad2(totalSteps)}` : '—'}</span>
        </div>

        {/* Always in the page so a screen reader hears it change. */}
        <p role="status" className="wrap" style={{ color: sync === 'rejected' ? 'var(--madder-text)' : 'var(--ochre)', fontSize: 'var(--fs-sm)', paddingTop: sync === 'ok' ? 0 : 16 }}>
          {sync === 'offline' && 'No signal. Your place is kept on this device and will save when you’re back online.'}
          {sync === 'signedOut' && <>You’ve been signed out. Your place is kept on this device — <Link href="/account" className="link-under">sign in</Link> to save it.</>}
          {sync === 'rejected' && 'Your last change couldn’t be saved. This build may have been removed.'}
        </p>

        {!done ? (
          <>
            <div className="wrap" style={{ flex: 1, maxWidth: 1180, paddingTop: 'clamp(24px,4vw,48px)', paddingBottom: 40, display: 'flex', flexDirection: 'column', gap: 'clamp(28px,4vw,48px)' }}>
              {totalSteps > 0 && (
                <nav aria-label="Steps" className="build-strand">
                  <div aria-hidden="true" className="build-strand-thread" />
                  {steps.map((_, i) => {
                    const cur = i === activeStepIndex
                    return (
                      <button key={i} type="button" onClick={() => goToStep(i)} disabled={cur}
                        aria-label={`Step ${i + 1}${i < activeStepIndex ? ', done' : ''}`} aria-current={cur ? 'step' : undefined}>
                        <span style={{ height: 44, display: 'flex', alignItems: 'center' }}>
                          {cur ? <CurrentBead size={28} /> : i < activeStepIndex ? <Bead hex={colours[i] || '#9C8070'} size={20} /> : <OpenBead size={14} fill="var(--mocha)" />}
                        </span>
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--fs-3xs)', letterSpacing: '.1em', color: cur ? 'var(--cream)' : 'var(--meta)' }}>{pad2(i + 1)}</span>
                      </button>
                    )
                  })}
                </nav>
              )}

              {activeStep ? (
                <div key={activeStepIndex} className="split" style={{ ['--min' as string]: '380px', gap: 'clamp(24px,4vw,56px)', alignItems: 'start', animation: 'ss-up .35s ease both' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 20, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 16 }}>
                      <span className="numeral" aria-hidden="true" style={{ fontSize: 'var(--fs-display-hero)', lineHeight: .8, letterSpacing: '-.04em', color: 'var(--seam)' }}>{pad2(activeStepIndex + 1)}</span>
                      {activeStep.technique && <span className="eyebrow eyebrow--lit" style={{ letterSpacing: '.14em' }}>{activeStep.technique}</span>}
                    </div>
                    <h1 className="display" style={{ fontSize: 'var(--fs-display-sm)', lineHeight: 1.1, letterSpacing: '-.015em', textWrap: 'pretty' }}>{activeStep.instruction}</h1>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                    {boardLabel && (
                      <div className="panel">
                        <div className="panel-head"><span>On the board for this step</span></div>
                        <div style={{ padding: '8px 22px 14px' }}>
                          <div className="row-line" style={{ padding: '10px 0' }}>
                            <div style={{ width: 24, display: 'flex', justifyContent: 'center' }}>
                              {materialBead ? <Bead hex={safeHex(materialBead.hex)} shape={beadFormFor(materialBead)} size={nominalPx(beadFormFor(materialBead)) * 1.8} /> : <OpenBead size={12} colour="var(--tan)" fill="transparent" />}
                            </div>
                            <span style={{ flex: 1, color: 'var(--cream)', fontSize: 'var(--fs-md)' }}>{boardLabel}</span>
                          </div>
                        </div>
                      </div>
                    )}
                    {activeStep.tip && (
                      <div className="well" style={{ padding: '20px 22px' }}>
                        <span className="eyebrow eyebrow--sm" style={{ color: 'var(--tan)' }}>From the margin</span>
                        <p style={{ marginTop: 8, fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 'var(--fs-lead)', lineHeight: 1.45 }}>{activeStep.tip}</p>
                      </div>
                    )}
                    {activeStep.technique && guide && (
                      <Link href={guide} className="link-under" style={{ alignSelf: 'flex-start', marginTop: 8 }}>Read up on {activeStep.technique.toLowerCase()} →</Link>
                    )}
                  </div>
                </div>
              ) : (
                <p className="aside-line" style={{ fontSize: 'var(--fs-lead)' }}>No steps found for this design.</p>
              )}
            </div>

            <div className="build-controls">
              <button className="btn-outline" style={{ flex: '0 1 200px', padding: 20, fontSize: 'var(--fs-xs)' }}
                disabled={activeStepIndex <= 0} onClick={() => goToStep(activeStepIndex - 1)}>← Back</button>
              {isLast ? (
                <button className="btn-primary" style={{ flex: 1, padding: 20, fontSize: 'var(--fs-xs)' }} onClick={completeBuild}>
                  Mark it finished
                </button>
              ) : (
                <button className="btn-primary" style={{ flex: 1, padding: 20, fontSize: 'var(--fs-xs)' }} onClick={() => goToStep(activeStepIndex + 1)}>
                  Next · step {pad2(activeStepIndex + 2)} →
                </button>
              )}
            </div>
          </>
        ) : (
          <div className="wrap ss-up" style={{ flex: 1, maxWidth: 880, paddingTop: 'clamp(40px,6vw,80px)', paddingBottom: 'clamp(40px,6vw,80px)', display: 'flex', flexDirection: 'column', gap: 36 }}>
            {totalSteps > 0 && (
              <div aria-hidden="true" style={{ position: 'relative', display: 'flex', justifyContent: 'space-between', alignItems: 'center', height: 32, maxWidth: 520 }}>
                <div style={{ position: 'absolute', left: 0, right: 0, top: '50%', height: 1, background: 'var(--saddle)' }} />
                {steps.map((_, i) => <Bead key={i} hex={colours[i] || '#9C8070'} size={20} />)}
              </div>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <h1 className="display" style={{ fontSize: 'var(--fs-display-xl)', lineHeight: .88, letterSpacing: '-.035em' }}>Strung.</h1>
              <p style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 'var(--fs-lg)', color: 'var(--tan)' }}>
                {build.title}{typeof build.time_taken_minutes === 'number' && build.time_taken_minutes > 0 ? ` · ${formatBenchTime(build.time_taken_minutes)} at the bench.` : '.'}
              </p>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <span className="eyebrow eyebrow--sm" style={{ letterSpacing: '.16em' }}>How did it come out</span>
              <div className="chip-row" role="group" aria-label="Rating">
                {Object.entries(ratingLabels).map(([value, label]) => (
                  <button key={value} type="button" className="chip" aria-pressed={rating === value} onClick={() => { setRating(value); setSavedNote(false) }}>{label}</button>
                ))}
              </div>
            </div>
            <textarea
              className="input-base"
              aria-label="Notes on this piece"
              value={notes}
              onChange={(e) => { setNotes(e.target.value); setSavedNote(false) }}
              maxLength={MAX_NOTES_CHARS}
              placeholder="What worked, what you'd tweak next time..."
              style={{ minHeight: 120, fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 'var(--fs-lead)' }}
            />

            {canTakeFromStash && stashOpen && (
              <div className="panel">
                <div className="panel-head"><span>Take these out of your stash?</span></div>
                <div style={{ padding: '6px 22px 18px' }}>
                  {(build.design.components || []).map((c, i) => (
                    <div key={i} className="row-line" style={{ justifyContent: 'space-between', fontSize: 'var(--fs-md)' }}>
                      <span style={{ color: 'var(--cream)' }}>{c.item}</span>
                      <span style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--fs-2xs)', color: 'var(--tan)' }}>−{c.quantity}</span>
                    </div>
                  ))}
                  <p className="aside-line" style={{ fontSize: 'var(--fs-sm)', margin: '12px 0 14px' }}>Matched to your stash by name — anything worded differently is left alone.</p>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <button className="btn-primary btn-md" disabled={decrementing} onClick={decrementStash}>
                      {decrementing ? <><span className="spinner" />Updating…</> : 'Yes, subtract'}
                    </button>
                    <button className="btn-outline btn-md" disabled={decrementing} onClick={() => { setStashOpen(false); setStashNote('') }}>Not now</button>
                  </div>
                </div>
              </div>
            )}
            {canTakeFromStash && !stashOpen && (
              <button type="button" className="link-under" style={{ alignSelf: 'flex-start' }} onClick={() => { setStashNote(''); setStashOpen(true) }}>Take the materials out of your stash →</button>
            )}
            {stashNote && <p role="status" style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--fs-xs)', letterSpacing: '0.06em' }}>{stashNote}</p>}

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn-primary" style={{ flex: '1 1 240px', padding: '18px 24px 17px', fontSize: 'var(--fs-xs)' }} disabled={saving}
                onClick={async () => { if (await saveReflection()) router.push('/journal') }}>
                {saving ? 'Saving…' : 'Into the journal →'}
              </button>
              <button className="btn-outline" style={{ padding: '17px 20px' }} disabled={saving} onClick={() => saveReflection()}>{savedNote ? '✓ Saved' : 'Save notes'}</button>
              <Link href="/make" className="btn-outline" style={{ padding: '17px 20px' }}>Make another</Link>
            </div>
          </div>
        )}
      </main>
    </>
  )
}
