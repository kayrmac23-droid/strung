'use client'
export const dynamic = 'force-dynamic'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import Nav from '@/components/Nav'
import { supabase } from '@/lib/supabase'

type Mode = 'signin' | 'signup' | 'forgot'

const HEADINGS: Record<Mode, string> = { signin: 'Sign in.', signup: 'Sign up.', forgot: 'Reset it.' }
const BLURBS: Record<Mode, string> = {
  signin: 'Sign in to save and sync your stash, designs, and builds across devices.',
  signup: 'Create an account to save your stash, designs, and builds.',
  forgot: 'Enter your email and we’ll send you a link to choose a new password.',
}
const SUBMIT: Record<Mode, [string, string]> = {
  signin: ['Sign in', 'Signing in…'],
  signup: ['Create account', 'Creating account…'],
  forgot: ['Send reset link', 'Sending…'],
}
const MIN_PASSWORD = 6

export default function AccountPage() {
  const [sessionEmail, setSessionEmail] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [mode, setMode] = useState<Mode>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [msg, setMsg] = useState('')
  const [isError, setIsError] = useState(false)
  // Arrived from a password-reset link: choose a new password before anything else.
  const [resetting, setResetting] = useState(false)

  useEffect(() => {
    // "Start free" links here with ?mode=signup. Read once the auth check
    // settles rather than via useSearchParams, which would force a Suspense
    // boundary on the page; the form is hidden until then anyway.
    const asked = new URLSearchParams(window.location.search).get('mode')
    supabase.auth.getUser()
      .then(({ data }) => {
        setSessionEmail(data.user?.email ?? null)
        if (asked === 'signup') setMode('signup')
        if (asked === 'reset') {
          if (data.user) setResetting(true)
          else {
            setMode('forgot'); setIsError(true)
            setMsg('That reset link has expired or was already used. Send yourself a new one.')
          }
        }
      })
      .catch(() => setSessionEmail(null))
      .finally(() => setLoading(false))
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_, session) => {
      setSessionEmail(session?.user?.email ?? null)
    })
    return () => subscription.unsubscribe()
  }, [])

  function reset() {
    setMsg('')
    setIsError(false)
  }

  async function submit(e?: React.FormEvent) {
    e?.preventDefault()
    if (!email.trim() || (mode !== 'forgot' && !password) || submitting) return
    setSubmitting(true); reset()
    try {
      if (mode === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
        if (error) { setMsg(error.message); setIsError(true) }
      } else if (mode === 'forgot') {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}/auth/callback`,
        })
        if (error) { setMsg(`Couldn’t send the reset email: ${error.message}`); setIsError(true) }
        // Worded so the page doesn't reveal who has an account.
        else setMsg(`If ${email.trim()} has an account, a reset link is on its way. Check your spam folder too.`)
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          // The confirmation link lands on the callback page, which picks up
          // the session; without this it went to the project's bare Site URL.
          options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
        })
        if (error) { setMsg(error.message); setIsError(true) }
        // With email confirmation on (Supabase's default) signUp returns no
        // session — telling the maker they were signed in was simply wrong.
        else if (data.session) setMsg('Account created — you\'re signed in.')
        else setMsg('Account created — check your email for a confirmation link to finish signing up.')
      }
    } catch {
      setMsg('Could not reach the sign-in service. Check your connection and try again.')
      setIsError(true)
    } finally {
      setSubmitting(false)
    }
  }

  async function savePassword(e: React.FormEvent) {
    e.preventDefault()
    if (password.length < MIN_PASSWORD || submitting) return
    setSubmitting(true); reset()
    try {
      const { error } = await supabase.auth.updateUser({ password })
      if (error) { setMsg(error.message); setIsError(true); return }
      setPassword(''); setResetting(false)
      setMsg('Password changed. You’re signed in.')
      window.history.replaceState(null, '', '/account')
    } catch {
      setMsg('Could not reach the sign-in service. Check your connection and try again.')
      setIsError(true)
    } finally {
      setSubmitting(false)
    }
  }

  async function signOut() {
    await supabase.auth.signOut()
    setSessionEmail(null); setResetting(false)
    setEmail(''); setPassword(''); setMsg('')
  }

  const message = msg && (
      <p role={isError ? 'alert' : 'status'} style={{
        marginTop: 16, fontSize: 'var(--fs-sm)', lineHeight: 1.5,
        fontFamily: isError ? 'var(--font-mono)' : 'var(--font-body)',
        color: isError ? 'var(--rose)' : 'var(--sage)',
      }}>
        {msg}
      </p>
    )

  return (
    <>
      <Nav />
      <main id="main" className="page-main">
        <div className="page-pad" style={{ maxWidth: 520, margin: '0 auto', paddingTop: 80, paddingBottom: 80 }}>

          <header style={{ marginBottom: 40, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <p className="eyebrow eyebrow--lit fade-up">Account</p>
            <h1 className="display d-1 fade-up-1">
              {loading ? '' : sessionEmail ? (resetting ? 'New password.' : 'You\'re in.') : HEADINGS[mode]}
            </h1>
          </header>

          {loading ? (
            <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}>
              <span className="strand-loader" role="status" aria-label="Loading"><i/><i/><i/></span>
            </div>
          ) : sessionEmail && resetting ? (
            <form className="card fade-up" style={{ padding: 32 }} onSubmit={savePassword} noValidate>
              <p style={{ color: 'var(--text2)', fontSize: 'var(--fs-md)', marginBottom: 24, lineHeight: 1.6 }}>
                Choose a new password for {sessionEmail}.
              </p>
              {/* Lets a password manager update the right entry. */}
              <input type="email" autoComplete="username" value={sessionEmail} readOnly hidden />
              <label className="label" htmlFor="account-new-password" style={{ marginBottom: 6 }}>New password</label>
              <input
                id="account-new-password"
                className="input-base"
                type="password"
                autoComplete="new-password"
                placeholder={`At least ${MIN_PASSWORD} characters`}
                value={password}
                onChange={e => setPassword(e.target.value)}
                style={{ marginBottom: 14 }}
              />
              <button type="submit" className="btn-primary" disabled={submitting || password.length < MIN_PASSWORD} style={{ width: '100%', justifyContent: 'center', padding: '13px' }}>
                {submitting ? <><span className="spinner" />Saving…</> : 'Save new password'}
              </button>
              {message}
            </form>
          ) : sessionEmail ? (
            <div className="card fade-up" style={{ padding: 32 }}>
              <p style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--fs-3xs)', color: 'var(--muted)', letterSpacing: '0.12em', marginBottom: 6 }}>SIGNED IN AS</p>
              <p style={{ color: 'var(--cream)', fontSize: 'var(--fs-lead)', marginBottom: 28 }}>{sessionEmail}</p>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <Link href="/bench" className="btn-primary btn-md">Go to your bench →</Link>
                <button className="btn-outline" onClick={signOut}>Sign out</button>
              </div>
              {message}
            </div>
          ) : (
            <form className="card fade-up" style={{ padding: 32 }} onSubmit={submit} noValidate>
              <p style={{ color: 'var(--text2)', fontSize: 'var(--fs-md)', marginBottom: 24, lineHeight: 1.6 }}>
                {BLURBS[mode]}
              </p>

              {/* Mode toggle */}
              <div style={{ display: 'flex', gap: 0, marginBottom: 24 }}>
                {(['signin', 'signup'] as Mode[]).map(m => (
                  <button key={m} type="button" aria-pressed={mode === m} onClick={() => { setMode(m); reset() }} style={{
                    flex: 1, padding: '9px 0',
                    fontFamily: 'var(--font-mono)', fontSize: 'var(--fs-3xs)', letterSpacing: '0.12em', textTransform: 'uppercase',
                    background: mode === m ? 'var(--umber)' : 'var(--roast)',
                    border: `1px solid ${mode === m ? 'var(--cream)' : 'var(--seam)'}`,
                    color: mode === m ? 'var(--cream)' : 'var(--meta)',
                    cursor: 'pointer', transition: 'all 0.15s'
                  }}>{m === 'signin' ? 'Sign in' : 'Create account'}</button>
                ))}
              </div>

              <label className="label" htmlFor="account-email" style={{ marginBottom: 6 }}>Email</label>
              <input
                id="account-email"
                className="input-base"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={e => setEmail(e.target.value)}
                style={{ marginBottom: 14 }}
              />
              {mode !== 'forgot' && <>
              <label className="label" htmlFor="account-password" style={{ marginBottom: 6 }}>Password</label>
              <input
                id="account-password"
                className="input-base"
                type="password"
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                placeholder={mode === 'signup' ? `Choose a password (min ${MIN_PASSWORD} chars)` : 'Your password'}
                value={password}
                onChange={e => setPassword(e.target.value)}
                style={{ marginBottom: 14 }}
              />
              </>}
              <button
                type="submit"
                className="btn-primary"
                disabled={submitting || !email.trim() || (mode !== 'forgot' && !password)}
                style={{ width: '100%', justifyContent: 'center', padding: '13px' }}
              >
                {submitting ? <><span className="spinner" />{SUBMIT[mode][1]}</> : SUBMIT[mode][0]}
              </button>
              {mode !== 'signup' && (
                <button type="button" className="link-under" style={{ marginTop: 18 }} onClick={() => { setMode(mode === 'forgot' ? 'signin' : 'forgot'); reset() }}>
                  {mode === 'forgot' ? '← Back to sign in' : 'Forgot your password?'}
                </button>
              )}

              {message}
            </form>
          )}
        </div>
      </main>
    </>
  )
}
