'use client'
import { useState, useEffect, useRef } from 'react'
import Link from 'next/link'
import Nav, { LearnTabs } from '@/components/Nav'
import BeadIcon, { type BeadShape } from '@/components/BeadIcon'
import { getAuthHeaders } from '@/lib/authClient'
import { formatRichText, GUIDE_PROSE, ADVISOR_ANSWER } from '@/lib/richText'
import { readTextStream } from '@/lib/streamText'
import { guides } from '@/data/guides'
import { guideFromQuery } from '@/lib/guideLinks'

export default function GuidesPage() {
  const [active, setActive] = useState(guides[0])
  const [section, setSection] = useState(0)
  const [aiQ, setAiQ] = useState('')
  const [aiA, setAiA] = useState('')
  const [aiLoading, setAiLoading] = useState(false)
  const [signedOut, setSignedOut] = useState(false)
  // Aborted on unmount so leaving mid-answer stops the stream (and the model)
  // instead of reading it to the end in the background.
  const streamAbort = useRef<AbortController | null>(null)
  useEffect(() => () => streamAbort.current?.abort(), [])

  useEffect(() => {
    ;(async () => {
      const { getSession } = await import('@/lib/authClient')
      setSignedOut(!(await getSession()))
    })().catch(() => {})
  }, [])

  // Build mode links straight to a technique (lib/guideLinks.ts). On a phone the
  // guide list sits above the text, so go to the text itself.
  const contentRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const target = guideFromQuery(window.location.search)
    if (!target) return
    const frame = requestAnimationFrame(() => {
      setActive(guides[target.guide])
      setSection(target.section)
      contentRef.current?.scrollIntoView({ block: 'start' })
    })
    return () => cancelAnimationFrame(frame)
  }, [])

  async function ask() {
    if (!aiQ.trim()||aiLoading) return
    setAiLoading(true); setAiA('')
    const context = `Guide: "${active.title}", section: "${active.sections[section].heading}"`
    const controller = new AbortController()
    streamAbort.current = controller
    try {
      const res = await fetch('/api/advice', {
        method:'POST', signal: controller.signal, headers: await getAuthHeaders({ 'Content-Type':'application/json' }),
        body: JSON.stringify({ question: aiQ, context }),
      })
      if (!res.ok) {
        // The question is kept on failure so it can be retried as-is.
        setAiA(res.status === 429
          ? 'You are asking a lot quickly — give it a moment and try again.'
          : res.status === 401
            ? 'Your session has expired — sign in again to ask the advisor.'
            : 'Something went wrong. Please try again.')
        return
      }
      await readTextStream(res.body, setAiA)
      setAiQ('')
    } catch { if (!controller.signal.aborted) setAiA('Could not reach the advisor. Check your connection and try again.') }
    finally { setAiLoading(false) }
  }

  const diffColor = (d:string) => d==='Beginner'?'var(--sage)':d==='Advanced'?'var(--rose)':'var(--moonstone)'


  return (
    <>
      <Nav />
      <main id="main" className="page-main">
        <div className="page-pad" style={{maxWidth:1200,margin:'0 auto',paddingTop:52,paddingBottom:80}}>
          <LearnTabs />
          <header style={{marginBottom:40}}>
            <p className="section-eyebrow fade-up">Technique Library</p>
            <h1 className="fade-up-1" style={{fontSize:'var(--fs-heading-lg)',color:'var(--cream)',fontFamily:'var(--font-display)',fontWeight:400,margin:'8px 0 10px'}}>Guides</h1>
            <p className="fade-up-2" style={{color:'var(--text2)',fontSize:'var(--fs-base)'}}>Practical techniques for the style of jewellery you actually want to make.</p>
          </header>

          <div className="guides-grid">
            {/* Sidebar */}
            <aside className="guides-sidebar">
              {guides.map(g => (
                <button key={g.id} onClick={()=>{setActive(g);setSection(0);setAiA('')}} style={{
                  display:'flex',alignItems:'flex-start',gap:12,padding:'14px 16px',
                  background:'var(--surface)',border:`1px solid ${active.id===g.id?'var(--madder)':'var(--border)'}`,
                  textAlign:'left',cursor:'pointer',transition:'all 0.15s',width:'100%'
                }}>
                  <span style={{marginTop:2,flexShrink:0}}><BeadIcon shape={g.icon as BeadShape} size={16} stroke="var(--tan)" /></span>
                  <div>
                    <p style={{fontFamily:'var(--font-mono)',fontSize:'var(--fs-2xs)',letterSpacing:'0.14em',textTransform:'uppercase',color:'var(--muted2)'}}>{g.category}</p>
                    <p style={{fontFamily:'var(--font-display)',fontSize:'var(--fs-sm)',color:'var(--cream)',marginTop:2}}>{g.title}</p>
                    <div style={{display:'flex',alignItems:'center',gap:4,marginTop:3,fontFamily:'var(--font-mono)',fontSize:'var(--fs-2xs)',color:'var(--muted)'}}>
                      <span style={{color:diffColor(g.difficulty),fontSize:7}}>⬤</span>
                      <span>{g.difficulty}</span><span>·</span><span>{g.time}</span>
                    </div>
                  </div>
                </button>
              ))}
            </aside>

            {/* Content */}
            <div ref={contentRef} style={{display:'flex',flexDirection:'column',gap:14,scrollMarginTop:'calc(var(--nav-h) + 16px)'}}>
              <div className="card" style={{padding:26}}>
                <div style={{display:'flex',gap:8,marginBottom:12,flexWrap:'wrap'}}>
                  <span className="tag">{active.category}</span>
                  <span className="tag" style={{borderColor:diffColor(active.difficulty),color:diffColor(active.difficulty)}}>{active.difficulty}</span>
                  <span className="mono muted" style={{fontSize:'var(--fs-3xs)'}}>{active.time} read</span>
                </div>
                <h2 style={{fontSize:'var(--fs-heading-sm)',color:'var(--cream)',fontFamily:'var(--font-display)',fontWeight:400,marginBottom:8}}>{active.title}</h2>
                <p style={{color:'var(--text2)',fontSize:'var(--fs-md)'}}>{active.summary}</p>
                <div style={{display:'flex',flexWrap:'wrap',gap:5,marginTop:18,paddingTop:16,borderTop:'1px solid var(--border)'}}>
                  {active.sections.map((s,i) => (
                    <button key={i} onClick={()=>setSection(i)} style={{
                      fontFamily:'var(--font-mono)',fontSize:'var(--fs-3xs)',letterSpacing:'0.08em',
                      padding:'6px 12px',background:'var(--bg2)',
                      border:`1px solid ${section===i?'var(--silver)':'var(--border)'}`,
                      color:section===i?'var(--silver2)':'var(--muted)',cursor:'pointer',transition:'all 0.15s'
                    }}>{s.heading}</button>
                  ))}
                </div>
              </div>

              <div className="card" style={{padding:30}}>
                <h3 style={{fontFamily:'var(--font-display)',fontSize:'var(--fs-heading-sm)',fontWeight:400,color:'var(--silver2)',marginBottom:18}}>{active.sections[section].heading}</h3>
                <div dangerouslySetInnerHTML={{__html:formatRichText(active.sections[section].body, GUIDE_PROSE)}}/>
                <div style={{display:'flex',marginTop:22,paddingTop:18,borderTop:'1px solid var(--border)'}}>
                  {section>0&&<button className="btn-outline" onClick={()=>setSection(s=>s-1)}>← Previous</button>}
                  {section<active.sections.length-1&&<button className="btn-primary" style={{marginLeft:'auto'}} onClick={()=>setSection(s=>s+1)}>Next →</button>}
                </div>
              </div>

              <div className="card" style={{padding:26}}>
                <div style={{display:'flex',gap:10,alignItems:'flex-start',marginBottom:14}}>
                  <div style={{width:8,height:8,borderRadius:'50%',background:'var(--madder)',marginTop:6,flexShrink:0}}/>
                  <div>
                    <p className="mono" style={{fontSize:'var(--fs-3xs)',letterSpacing:'0.14em',color:'var(--muted)'}}>ASK ABOUT THIS</p>
                    <p style={{fontSize:'var(--fs-sm)',color:'var(--text2)',marginTop:2}}>Questions about <em>{active.sections[section].heading}</em>?</p>
                  </div>
                </div>
                {signedOut ? (
                  <div style={{background:'var(--bg2)',border:'1px solid var(--border)',padding:'14px 18px',fontSize:'var(--fs-sm)',color:'var(--text2)',fontFamily:'var(--font-body)'}}>
                    <Link href="/account" style={{color:'var(--moonstone)',textDecoration:'underline'}}>Sign in</Link> to ask the advisor.
                  </div>
                ) : (
                  <>
                    {aiA&&<div style={{background:'var(--bg2)',border:'1px solid var(--border)',padding:18,marginBottom:14,fontSize:'var(--fs-md)',color:'var(--text)',fontFamily:'var(--font-body)',lineHeight:1.7}}
                      dangerouslySetInnerHTML={{__html:formatRichText(aiA, ADVISOR_ANSWER)}}/>}
                    <div style={{display:'flex',gap:10}}>
                      <input type="text" className="input-base" style={{flex:1}}
                        placeholder="e.g. 'My loops keep opening' or 'What size crimp should I use?'"
                        value={aiQ} maxLength={2000} onChange={e=>setAiQ(e.target.value)} onKeyDown={e=>e.key==='Enter'&&ask()}/>
                      <button className="btn-primary" onClick={ask} disabled={aiLoading}>{aiLoading?<span className="spinner"/>:'Ask'}</button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </main>
    </>
  )
}
