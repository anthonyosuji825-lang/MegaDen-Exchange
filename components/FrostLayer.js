'use client'
// Save as: components/FrostLayer.js
//
// The "frozen" look for the mobile menu while festive mode is on.
//   level = 0..100  (0 = no freezing at all, 100 = heavily frozen)
// Used by the real bottom menu (BottomNav) and by the live preview in the admin page.
//
//   frostBar(level)        -> style overrides for the menu bar (icy glass, glow, border)
//   frostTab(level, on)    -> style overrides for one tab's icon tile
//   frostLabel(level, on)  -> colour for the tab label
//   <FrostLayer level />   -> frost texture, rime on top, icicles underneath, twinkles
import { useId, useMemo } from 'react'

export const clampLevel = (v) => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : 0
}
export const frostName = (level) => {
  const n = clampLevel(level)
  return n === 0 ? 'None' : n <= 33 ? 'Light' : n <= 66 ? 'Medium' : 'Heavy'
}

// Small repeatable random numbers, so the icicles look the same on every render.
function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const NOISE = "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='170' height='170'><filter id='f'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' seed='7'/><feColorMatrix values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1.7 -0.62'/></filter><rect width='100%' height='100%' filter='url(%23f)'/></svg>\")"

export function frostBar(level) {
  const L = clampLevel(level) / 100
  if (L === 0) return {}
  return {
    background: `linear-gradient(180deg, rgba(205,232,255,${(0.1 + 0.26 * L).toFixed(3)}) 0%, rgba(120,170,230,${(0.06 + 0.2 * L).toFixed(3)}) 100%), rgba(22,27,48,0.92)`,
    border: `1px solid rgba(190,225,255,${(0.25 + 0.5 * L).toFixed(3)})`,
    boxShadow: [
      '0 12px 32px rgba(0,0,0,0.35)',
      `0 0 ${Math.round(10 + 26 * L)}px rgba(120,190,255,${(0.12 + 0.4 * L).toFixed(3)})`,
      `inset 0 1px 0 rgba(255,255,255,${(0.18 + 0.4 * L).toFixed(3)})`,
      `inset 0 0 ${Math.round(8 + 22 * L)}px rgba(170,215,255,${(0.06 + 0.22 * L).toFixed(3)})`,
    ].join(', '),
    // lifts the bar a little so the icicles underneath never touch the screen edge
    bottom: `calc(0.85rem + env(safe-area-inset-bottom) + ${Math.round(8 * L)}px)`,
  }
}

export function frostTab(level, on) {
  const L = clampLevel(level) / 100
  if (L === 0) return {}
  return on
    ? { background: 'linear-gradient(135deg, #8cc4ff, #5b7cf0)', color: '#fff', boxShadow: `0 0 ${Math.round(8 + 10 * L)}px rgba(140,200,255,${(0.35 + 0.3 * L).toFixed(2)})` }
    : { color: 'rgba(225,240,255,0.88)' }
}
export function frostLabel(level, on) {
  if (clampLevel(level) === 0) return undefined
  return on ? '#d2e9ff' : 'rgba(225,240,255,0.9)'
}

export function FrostLayer({ level }) {
  const lv = clampLevel(level)
  const uid = useId().replace(/:/g, '')
  const L = lv / 100

  // Icicles hanging under the bar
  const icicles = useMemo(() => {
    if (lv === 0) return null
    const q = lv / 100
    const r = rng(11)
    const n = Math.round(7 + 17 * q)
    const step = 360 / n
    let d = ''
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * step + (r() - 0.5) * step * 0.5
      const w = step * (0.26 + r() * 0.16)
      const h = 100 * (0.28 + 0.72 * Math.pow(r(), 1.5))
      d += `M${(x - w).toFixed(1)} 0 Q${(x - w * 0.25).toFixed(1)} ${(h * 0.55).toFixed(1)} ${x.toFixed(1)} ${h.toFixed(1)} Q${(x + w * 0.25).toFixed(1)} ${(h * 0.55).toFixed(1)} ${(x + w).toFixed(1)} 0Z `
    }
    return d
  }, [lv])

  // Frost / rime along the top edge
  const rime = useMemo(() => {
    if (lv === 0) return null
    const r = rng(5)
    let d = 'M0 12 '
    let x = 0
    while (x < 360) {
      const w = 8 + r() * 14
      const h = 2 + r() * 9
      d += `Q${(x + w / 2).toFixed(1)} ${(12 - h).toFixed(1)} ${(x + w).toFixed(1)} 12 `
      x += w
    }
    return d + 'Z'
  }, [lv])

  // Twinkling sparkles on the glass
  const sparkles = useMemo(() => {
    if (lv === 0) return []
    const r = rng(23)
    const n = Math.round(2 + 5 * (lv / 100))
    return Array.from({ length: n }, () => ({
      left: 6 + r() * 88,
      top: 12 + r() * 70,
      size: 7 + r() * 6,
      dur: 2.4 + r() * 2.2,
      delay: -r() * 4,
    }))
  }, [lv])

  if (lv === 0) return null

  const iceH = Math.round(6 + 12 * L)
  const rimH = Math.round(4 + 8 * L)

  return (
    <>
      <style>{`
        @keyframes frostTwinkle { 0%, 100% { opacity: 0; transform: scale(0.4) rotate(0deg); } 50% { opacity: 1; transform: scale(1) rotate(25deg); } }
        @media (prefers-reduced-motion: reduce) { .frost-spark { animation: none !important; opacity: 0.7 !important; } }
      `}</style>

      {/* frosted glass texture, behind the icons */}
      <div aria-hidden="true" style={{ position: 'absolute', inset: 0, borderRadius: 'inherit', overflow: 'hidden', pointerEvents: 'none', zIndex: 0 }}>
        <div style={{ position: 'absolute', inset: 0, backgroundImage: NOISE, backgroundSize: '170px 170px', opacity: 0.08 + 0.3 * L, mixBlendMode: 'screen' }} />
        <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(ellipse at 50% 130%, rgba(210,236,255,${(0.05 + 0.3 * L).toFixed(3)}), transparent 62%)` }} />
      </div>

      {/* rime along the top edge */}
      <svg aria-hidden="true" viewBox="0 0 360 12" preserveAspectRatio="none"
        style={{ position: 'absolute', left: 16, right: 16, top: -Math.round(rimH * 0.6), height: rimH, width: 'calc(100% - 32px)', pointerEvents: 'none', zIndex: 2, opacity: 0.4 + 0.55 * L }}>
        <defs>
          <linearGradient id={`${uid}r`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.95" />
            <stop offset="1" stopColor="#bfe0ff" stopOpacity="0.55" />
          </linearGradient>
        </defs>
        <path d={rime} fill={`url(#${uid}r)`} />
      </svg>

      {/* icicles hanging from the bottom edge */}
      <svg aria-hidden="true" viewBox="0 0 360 100" preserveAspectRatio="none"
        style={{ position: 'absolute', left: 18, right: 18, top: 'calc(100% - 3px)', height: iceH, width: 'calc(100% - 36px)', pointerEvents: 'none', zIndex: 2, opacity: 0.55 + 0.4 * L }}>
        <defs>
          <linearGradient id={`${uid}i`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#eef8ff" stopOpacity="0.95" />
            <stop offset="1" stopColor="#8cc8ff" stopOpacity="0.2" />
          </linearGradient>
        </defs>
        <path d={icicles} fill={`url(#${uid}i)`} stroke="rgba(255,255,255,0.45)" strokeWidth="0.8" vectorEffect="non-scaling-stroke" />
      </svg>

      {/* sparkles */}
      {sparkles.map((s, i) => (
        <svg key={i} className="frost-spark" aria-hidden="true" width={s.size} height={s.size} viewBox="0 0 10 10"
          style={{ position: 'absolute', left: `${s.left}%`, top: `${s.top}%`, pointerEvents: 'none', zIndex: 2, opacity: 0, animation: `frostTwinkle ${s.dur}s ease-in-out ${s.delay}s infinite` }}>
          <path d="M5 0 L6 4 L10 5 L6 6 L5 10 L4 6 L0 5 L4 4Z" fill="#ffffff" />
        </svg>
      ))}
    </>
  )
}