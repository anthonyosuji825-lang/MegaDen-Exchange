'use client'
import { useState, useEffect, useRef } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import MegaBotChat from './MegaBotChat'
import { useFestive } from '@/lib/useFestive'

// Timing for the little speech bubble that slides out of the support button (milliseconds)
const TIP_FIRST_DELAY = 5000    // first time, after the page opens
const TIP_GAP = 45000           // pause between bubbles
const TIP_VISIBLE = 6000        // how long a bubble stays
const TIP_MAX_PER_VISIT = 8     // stop after this many so it never becomes annoying
const TIP_OFF_KEY = 'megaden_support_tips_off'

export default function FloatingSupport() {
  const [open, setOpen] = useState(false)
  const [view, setView] = useState('menu') // 'menu' | 'chat'
  const [theme, setTheme] = useState('dark')
  const festive = useFestive()
  const router = useRouter()
  const [videoCount, setVideoCount] = useState(0)
  const [tip, setTip] = useState(null)
  const tipIndex = useRef(0)
  const tipCount = useRef(0)
  const tipsRef = useRef([])

  // Only mention video tutorials when there are some
  useEffect(() => {
    let alive = true
    fetch('/api/tutorials')
      .then(r => (r.ok ? r.json() : { videos: [] }))
      .then(d => { if (alive) setVideoCount((d.videos || []).length) })
      .catch(() => {})
    return () => { alive = false }
  }, [])

  tipsRef.current = [
    ...(videoCount > 0 ? [{ id: 'video', text: 'Watch video tutorials', go: 'help', icon: 'play' }] : []),
    { id: 'bot', text: 'Need help? Ask MegaBot', go: 'chat', icon: 'bot' },
    { id: 'help', text: 'Browse the Help Center', go: 'help', icon: 'help' },
  ]

  // Every so often the button "speaks": a small bubble slides out, then tucks away again.
  useEffect(() => {
    if (open) { setTip(null); return }
    try { if (sessionStorage.getItem(TIP_OFF_KEY)) return } catch (e) {}
    let t1, t2, t3
    const run = (delay) => {
      t1 = setTimeout(() => {
        if (tipCount.current >= TIP_MAX_PER_VISIT) return
        if (document.hidden) { run(15000); return }
        const list = tipsRef.current
        setTip(list[tipIndex.current % list.length])
        tipIndex.current += 1
        tipCount.current += 1
        t2 = setTimeout(() => setTip(t => (t ? { ...t, leaving: true } : t)), TIP_VISIBLE)
        t3 = setTimeout(() => { setTip(null); run(TIP_GAP) }, TIP_VISIBLE + 350)
      }, delay)
    }
    run(tipCount.current === 0 ? TIP_FIRST_DELAY : TIP_GAP)
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3) }
  }, [open])

  const openTip = () => {
    const go = tip?.go
    setTip(null)
    if (go === 'chat') { setView('chat'); setOpen(true) }
    else router.push('/dashboard/help')
  }
  const muteTips = () => {
    setTip(null)
    try { sessionStorage.setItem(TIP_OFF_KEY, '1') } catch (e) {}
  }

  useEffect(() => {
    const read = () => {
      const attr = document.documentElement.getAttribute('data-theme')
      if (attr) { setTheme(attr); return }
      try {
        const stored = localStorage.getItem('megaden-theme')
        if (stored) setTheme(stored)
      } catch (e) {}
    }
    read()
    const observer = new MutationObserver(read)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => observer.disconnect()
  }, [])

  const isLight = theme === 'light'

  const closeAll = () => {
    setOpen(false)
    // reset to menu after the close animation would run, so it doesn't flash chat->menu
    setTimeout(() => setView('menu'), 200)
  }

  return (
    <>
      <style>{`
        @keyframes supportPulse {
          0%, 100% { box-shadow: 0 0 0 0 rgba(108,78,242,0.28); }
          50% { box-shadow: 0 0 0 8px rgba(108,78,242,0); }
        }
        .floating-support-btn {
          transition: transform 0.2s ease, box-shadow 0.2s ease;
          animation: supportPulse 3.2s ease-in-out infinite;
        }
        .floating-support-btn:hover { transform: translateY(-3px) scale(1.05); }
        .floating-support-btn:active { transform: scale(0.95); }
        @keyframes supportTipIn {
          from { opacity: 0; transform: translateX(22px) scale(0.55); }
          to   { opacity: 1; transform: translateX(0) scale(1); }
        }
        @keyframes supportTipOut {
          from { opacity: 1; transform: translateX(0) scale(1); }
          to   { opacity: 0; transform: translateX(22px) scale(0.55); }
        }
        .support-tip { transform-origin: right center; animation: supportTipIn 0.45s cubic-bezier(0.2, 0.9, 0.3, 1.15) both; }
        .support-tip.leaving { animation: supportTipOut 0.3s ease-in both; }
        .support-tip-main:hover { opacity: 0.85; }
        @media (prefers-reduced-motion: reduce) {
          .support-tip, .support-tip.leaving { animation-duration: 0.01s; }
        }
      `}</style>
      {tip && !open && (
        <div
          className={`support-tip${tip.leaving ? ' leaving' : ''}`}
          style={{
            position: 'fixed',
            bottom: 'calc(5.6rem + 8px)',
            right: 'calc(1.1rem + 56px + 12px)',
            maxWidth: 'calc(100vw - 6.8rem)',
            zIndex: 499,
            display: 'flex',
            alignItems: 'center',
            gap: 2,
            background: 'var(--card)',
            border: '1px solid rgba(108,78,242,0.4)',
            borderRadius: 999,
            boxShadow: '0 10px 28px rgba(92,60,224,0.28), 0 2px 8px rgba(0,0,0,0.18)',
          }}
        >
          <button
            type="button"
            className="support-tip-main"
            onClick={openTip}
            style={{
              display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0,
              padding: '0.6rem 0.4rem 0.6rem 0.8rem', background: 'transparent', border: 'none',
              color: 'var(--text)', fontSize: '0.78rem', fontWeight: 600, fontFamily: 'Inter, sans-serif',
              cursor: 'pointer', whiteSpace: 'nowrap',
            }}
          >
            <span style={{ display: 'flex', color: '#8b5cf6', flexShrink: 0 }}>
              {tip.icon === 'play' ? <TipPlayIcon /> : tip.icon === 'bot' ? <BotIcon size={16} color="currentColor" /> : <HelpIcon size={16} color="currentColor" />}
            </span>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{tip.text}</span>
          </button>
          <button
            type="button"
            onClick={muteTips}
            aria-label="Hide these hints"
            style={{ width: 28, height: 28, marginRight: 6, borderRadius: '50%', background: 'transparent', border: 'none', color: 'var(--muted)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
          {/* little pointer towards the button */}
          <span aria-hidden="true" style={{ position: 'absolute', right: -5, top: '50%', width: 10, height: 10, marginTop: -5, background: 'var(--card)', borderTop: '1px solid rgba(108,78,242,0.4)', borderRight: '1px solid rgba(108,78,242,0.4)', transform: 'rotate(45deg)' }} />
        </div>
      )}

      <button
        onClick={() => setOpen(true)}
        aria-label="Support"
        className="floating-support-btn"
        style={{
          position: 'fixed',
          bottom: '5.6rem',
          right: '1.1rem',
          width: 56,
          height: 56,
          borderRadius: '50%',
          background: isLight
            ? 'linear-gradient(135deg, #ffffff, #f2effe)'
            : 'linear-gradient(135deg, #7c5cf5, #5a3ce0)',
          border: isLight ? '1px solid rgba(108,78,242,0.22)' : '1px solid rgba(255,255,255,0.1)',
          boxShadow: isLight
            ? '0 8px 22px rgba(108,78,242,0.16), 0 2px 6px rgba(20,10,50,0.06)'
            : '0 10px 28px rgba(92,60,224,0.45), 0 2px 10px rgba(0,0,0,0.3)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          zIndex: 500,
        }}
      >
        <SupportIcon size={23} color={isLight ? '#6c4ef2' : '#ffffff'} />
        {festive.active && <SantaHat />}
      </button>

      {open && (
        <div
          onClick={closeAll}
          style={{
            position: 'fixed', inset: 0, background: 'rgba(8,10,22,0.7)',
            backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            zIndex: 1000, padding: '1.2rem',
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 20,
              padding: view === 'chat' ? 0 : '1.4rem',
              width: '100%',
              maxWidth: view === 'chat' ? 420 : 380,
              height: view === 'chat' ? 560 : 'auto',
              maxHeight: '85vh',
              boxShadow: '0 24px 64px rgba(0,0,0,0.45)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
          >
            {view === 'menu' && (
              <>
                <div style={{ fontFamily: 'Outfit, sans-serif', fontWeight: 800, fontSize: '1.1rem', color: 'var(--text)', marginBottom: '0.3rem' }}>Need Help?</div>
                <div style={{ fontSize: '0.82rem', color: 'var(--muted)', marginBottom: '1.2rem' }}>Reach us through any of these channels</div>

                <button
                  onClick={() => setView('chat')}
                  style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', padding: '0.9rem', background: 'var(--navy2)', border: '1px solid var(--border)', borderRadius: 12, textDecoration: 'none', marginBottom: '0.7rem', width: '100%', textAlign: 'left', cursor: 'pointer' }}
                >
                  <div style={{ width: 38, height: 38, borderRadius: 10, background: 'rgba(108,78,242,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><BotIcon size={18} color="#8b5cf6" /></div>
                  <div>
                    <div style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--text)' }}>Chat with MegaBot</div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--muted)' }}>Instant answers, 24/7</div>
                  </div>
                </button>

                <a href="https://wa.me/17656822078" target="_blank" rel="noopener noreferrer" style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', padding: '0.9rem', background: 'var(--navy2)', border: '1px solid var(--border)', borderRadius: 12, textDecoration: 'none', marginBottom: '0.7rem' }}>
                  <div style={{ width: 38, height: 38, borderRadius: 10, background: 'rgba(16,185,129,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><SupportIcon size={18} color="#10b981" /></div>
                  <div>
                    <div style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--text)' }}>WhatsApp Support</div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--muted)' }}>Chat directly with our team</div>
                  </div>
                </a>

                <a href="https://whatsapp.com/channel/0029Vb6NItO3gvWZxYJHZN17" target="_blank" rel="noopener noreferrer" style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', padding: '0.9rem', background: 'var(--navy2)', border: '1px solid var(--border)', borderRadius: 12, textDecoration: 'none', marginBottom: '0.7rem' }}>
                  <div style={{ width: 38, height: 38, borderRadius: 10, background: 'rgba(16,185,129,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><SupportIcon size={18} color="#10b981" /></div>
                  <div>
                    <div style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--text)' }}>WhatsApp Channel</div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--muted)' }}>Get updates & announcements</div>
                  </div>
                </a>

                <a href="https://t.me/+3cblEJBfh1owOTJk" target="_blank" rel="noopener noreferrer" style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', padding: '0.9rem', background: 'var(--navy2)', border: '1px solid var(--border)', borderRadius: 12, textDecoration: 'none', marginBottom: '0.7rem' }}>
                  <div style={{ width: 38, height: 38, borderRadius: 10, background: 'rgba(70,135,255,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><SupportIcon size={18} color="#4687ff" /></div>
                  <div>
                    <div style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--text)' }}>Telegram Channel</div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--muted)' }}>Join our Telegram community</div>
                  </div>
                </a>

                <Link href="/dashboard/help" onClick={closeAll} style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', padding: '0.9rem', background: 'var(--navy2)', border: '1px solid var(--border)', borderRadius: 12, textDecoration: 'none' }}>
                  <div style={{ width: 38, height: 38, borderRadius: 10, background: 'rgba(240,180,41,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><HelpIcon size={18} color="#f0b429" /></div>
                  <div>
                    <div style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--text)' }}>Help Center</div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--muted)' }}>FAQs & answers to common questions</div>
                  </div>
                </Link>
              </>
            )}

            {view === 'chat' && (
              <MegaBotChat onBack={() => setView('menu')} onClose={closeAll} />
            )}
          </div>
        </div>
      )}
    </>
  )
}

// Santa hat sitting on the top-left curve of the round support button.
// The button is 56px wide, so the hat is anchored by the centre of its brim:
// transformOrigin is that point, and the -36deg tilt follows the circle's
// edge there. Nudge `left` / `top` by a pixel or two if you ever resize the button.
function SantaHat() {
  return (
    <svg
      width="44" height="38" viewBox="0 0 44 38" aria-hidden="true"
      style={{
        position: 'absolute', top: -15, left: -7,
        transformOrigin: '22px 31px', transform: 'rotate(-36deg)',
        pointerEvents: 'none', filter: 'drop-shadow(0 1px 1.5px rgba(0,0,0,0.35))',
      }}
    >
      <path d="M6 30 C6 15 15 6 27 7 C34 8 38 13 38 21 C38 25 37 28 38 30 Z" fill="#e53935" />
      <path d="M8 29 C9 17 16 10 26 9" fill="none" stroke="#ff8a80" strokeWidth="1" strokeLinecap="round" opacity="0.7" />
      <path d="M22 30 C26 24 30 18 36 14 C38 18 38 24 38 30 Z" fill="#c62828" opacity="0.5" />
      <circle cx="37" cy="9" r="4.6" fill="#ffffff" stroke="#d8d8e4" strokeWidth="0.8" />
      <rect x="2" y="26" width="40" height="8" rx="4" fill="#ffffff" stroke="#d8d8e4" strokeWidth="0.8" />
    </svg>
  )
}

function TipPlayIcon() {
  return <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5z"/></svg>
}

function SupportIcon({ size = 20, color = 'currentColor' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 11.5a8.38 8.38 0 0 1-1.9 5.4 8.5 8.5 0 0 1-9.9 2.3L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 8.5-8.5h.4a8.48 8.48 0 0 1 8 8v.5z"/>
      <circle cx="8.4" cy="11.4" r="0.9" fill={color} stroke="none"/>
      <circle cx="12" cy="11.4" r="0.9" fill={color} stroke="none"/>
      <circle cx="15.6" cy="11.4" r="0.9" fill={color} stroke="none"/>
    </svg>
  )
}
function HelpIcon({ size = 20, color = 'currentColor' }) { return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12" y2="17"/></svg> }
function BotIcon({ size = 20, color = 'currentColor' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="9" width="18" height="11" rx="2"/>
      <circle cx="8.5" cy="14.5" r="1.2" fill={color} stroke="none"/>
      <circle cx="15.5" cy="14.5" r="1.2" fill={color} stroke="none"/>
      <path d="M12 9V5"/>
      <circle cx="12" cy="3.5" r="1.2" fill={color} stroke="none"/>
      <path d="M3 13H1M23 13h-2"/>
    </svg>
  )
}