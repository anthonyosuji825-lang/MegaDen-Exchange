'use client'
// A light snowfall over the page while festive mode is live. It never blocks
// taps, is hidden for people who ask for reduced motion, and uses fewer
// flakes on small screens so phones stay smooth.
import { useEffect, useMemo, useState } from 'react'
import { useFestive } from '@/lib/useFestive'

export default function FestiveSnow() {
  const { active } = useFestive()
  const [allowed, setAllowed] = useState(false)
  const [count, setCount] = useState(16)

  useEffect(() => {
    try {
      setAllowed(!window.matchMedia('(prefers-reduced-motion: reduce)').matches)
      setCount(window.innerWidth < 768 ? 14 : 26)
    } catch {
      setAllowed(true)
    }
  }, [])

  const flakes = useMemo(
    () => Array.from({ length: 26 }, () => ({
      left: Math.round(Math.random() * 100),
      size: 3 + Math.random() * 4,
      duration: 9 + Math.random() * 10,
      delay: -Math.random() * 18,
      drift: Math.round(Math.random() * 60 - 30),
      opacity: 0.5 + Math.random() * 0.45,
    })),
    []
  )

  if (!active || !allowed) return null

  return (
    <div aria-hidden="true" style={{ position: 'fixed', inset: 0, pointerEvents: 'none', overflow: 'hidden', zIndex: 40 }}>
      <style>{`@keyframes mgdSnowFall { from { transform: translate3d(0, -6vh, 0); } to { transform: translate3d(var(--drift), 106vh, 0); } }`}</style>
      {flakes.slice(0, count).map((f, i) => (
        <span
          key={i}
          style={{
            position: 'absolute', top: 0, left: `${f.left}%`,
            width: f.size, height: f.size, borderRadius: '50%',
            background: '#fff', opacity: f.opacity,
            boxShadow: '0 0 5px rgba(170,195,255,0.9)',
            '--drift': `${f.drift}px`,
            animation: `mgdSnowFall ${f.duration}s linear ${f.delay}s infinite`,
            willChange: 'transform',
          }}
        />
      ))}
    </div>
  )
}