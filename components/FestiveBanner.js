'use client'
// The festive promo card for the dashboard and the referral page. Renders
// nothing when festive mode is off, so it can stay in the page all year.
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useFestive } from '@/lib/useFestive'

const DISMISS_KEY = 'megaden_festive_banner_dismissed'

function formatLeft(ms) {
  if (ms === null) return null
  const mins = Math.floor(ms / 60000)
  const d = Math.floor(mins / 1440)
  const h = Math.floor((mins % 1440) / 60)
  const m = mins % 60
  if (d > 0) return `${d}d ${h}h`
  if (h > 0) return `${h}h ${m}m`
  return `${m}m`
}

export default function FestiveBanner({ style, showButton = true }) {
  const { active, bonusOpen, msLeft, bonusAmount, required, me } = useFestive()
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    try { setDismissed(sessionStorage.getItem(DISMISS_KEY) === '1') } catch { /* storage blocked */ }
  }, [])

  if (!active || dismissed) return null

  const left = formatLeft(msLeft)
  const naira = (n) => `₦${Number(n).toLocaleString()}`
  const hasProgress = me && (me.referred_total > 0 || me.bonuses_earned > 0)

  const dismiss = () => {
    setDismissed(true)
    try { sessionStorage.setItem(DISMISS_KEY, '1') } catch { /* storage blocked */ }
  }

  return (
    <div style={{
      position: 'relative', overflow: 'hidden', borderRadius: 18, padding: '1rem 1rem 0.95rem',
      background: 'linear-gradient(135deg, #7f1d1d 0%, #166534 100%)',
      border: '1px solid rgba(255,255,255,0.16)', boxShadow: '0 8px 24px rgba(0,0,0,0.18)',
      ...style,
    }}>
      <style>{`@keyframes mgdTwinkle { 0%,100% { opacity: 1; } 50% { opacity: 0.35; } }
        @media (prefers-reduced-motion: reduce) { .mgd-lights { animation: none !important; } }`}</style>

      {/* string of lights */}
      <div className="mgd-lights" aria-hidden="true" style={{
        position: 'absolute', top: 0, left: 0, right: 0, height: 6,
        backgroundImage: 'radial-gradient(circle at 6px 3px, #fbbf24 2.2px, transparent 2.8px), radial-gradient(circle at 18px 3px, #f87171 2.2px, transparent 2.8px), radial-gradient(circle at 30px 3px, #4ade80 2.2px, transparent 2.8px), radial-gradient(circle at 42px 3px, #60a5fa 2.2px, transparent 2.8px)',
        backgroundSize: '48px 6px', animation: 'mgdTwinkle 2.4s ease-in-out infinite',
      }} />

      <button onClick={dismiss} aria-label="Hide festive banner" style={{
        position: 'absolute', top: 10, right: 10, width: 26, height: 26, borderRadius: 8, border: 'none', cursor: 'pointer',
        background: 'rgba(255,255,255,0.12)', color: '#fff', fontSize: '0.95rem', lineHeight: 1,
      }}>×</button>

      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.8rem', paddingRight: '1.6rem' }}>
        <div style={{ fontSize: '1.7rem', lineHeight: 1, flexShrink: 0, marginTop: 2 }}>🎄</div>
        <div style={{ minWidth: 0, flex: 1 }}>
          {bonusOpen ? (
            <>
              <div style={{ fontFamily: 'Outfit, sans-serif', fontWeight: 800, fontSize: '1rem', color: '#fff', lineHeight: 1.25 }}>
                Refer {required} friends, earn {naira(bonusAmount)}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.82)', marginTop: '0.3rem', lineHeight: 1.5 }}>
                Every time {required} people you invite make a purchase, you get {naira(bonusAmount)}{' '}instantly. Repeat as often as you like, on top of your usual ₦500 per referral. Airtime and data don&apos;t count.
              </div>
            </>
          ) : (
            <>
              <div style={{ fontFamily: 'Outfit, sans-serif', fontWeight: 800, fontSize: '1rem', color: '#fff', lineHeight: 1.25 }}>
                Happy festive season from MegaDen
              </div>
              <div style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.82)', marginTop: '0.3rem', lineHeight: 1.5 }}>
                The festive referral bonus has been fully claimed. Thank you for being part of MegaDen!
              </div>
            </>
          )}

          {bonusOpen && hasProgress && (
            <div style={{ marginTop: '0.6rem', background: 'rgba(0,0,0,0.22)', borderRadius: 10, padding: '0.5rem 0.7rem', fontSize: '0.72rem', color: '#fff' }}>
              <strong>{me.progress}</strong> of {required} friends have bought so far
              {me.amount_earned > 0 && <> · <strong>{naira(me.amount_earned)}</strong> earned</>}
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.7rem' }}>
            {left && (
              <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#fde68a', background: 'rgba(0,0,0,0.25)', borderRadius: 50, padding: '0.25rem 0.65rem' }}>
                Ends in {left}
              </span>
            )}
            {bonusOpen && showButton && (
              <Link href="/dashboard/referral" style={{
                fontSize: '0.74rem', fontWeight: 700, color: '#14532d', background: '#fff', borderRadius: 50,
                padding: '0.35rem 0.9rem', textDecoration: 'none',
              }}>
                Refer friends →
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}