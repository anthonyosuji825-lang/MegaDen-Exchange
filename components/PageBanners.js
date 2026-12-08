'use client'
// Save as: components/PageBanners.js
//
// The banner slider shown under a page's header (like the OPay banner).
//   <PageBanners page="numbers" />
// One banner -> shown as is. Several banners for the same page -> a swipeable slider
// that moves by itself every few seconds. Nothing is shown when the page has no banner.
import { useEffect, useRef, useState, useCallback } from 'react'
import Link from 'next/link'

const AUTOPLAY_MS = 4500
const CACHE_MS = 60 * 1000
const cache = new Map() // page -> { at, banners }  (so moving between pages feels instant)

export default function PageBanners({ page, maxWidth = 480, align = 'center', bare = false }) {
  const [banners, setBanners] = useState(() => cache.get(page)?.banners || [])
  const [index, setIndex] = useState(0)
  const trackRef = useRef(null)
  const pausedUntil = useRef(0)
  const raf = useRef(0)

  // Load this page's banners
  useEffect(() => {
    let alive = true
    const hit = cache.get(page)
    if (hit && Date.now() - hit.at < CACHE_MS) { setBanners(hit.banners); return }
    fetch(`/api/banners?page=${encodeURIComponent(page)}`)
      .then((r) => (r.ok ? r.json() : { banners: [] }))
      .then((d) => {
        const list = d.banners || []
        cache.set(page, { at: Date.now(), banners: list })
        if (alive) setBanners(list)
      })
      .catch(() => {})
    return () => { alive = false }
  }, [page])

  const count = banners.length

  const goTo = useCallback((i) => {
    const el = trackRef.current
    if (!el) return
    el.scrollTo({ left: i * el.getBoundingClientRect().width, behavior: 'smooth' })
  }, [])

  // Keep the dots in step with swiping
  const onScroll = () => {
    cancelAnimationFrame(raf.current)
    raf.current = requestAnimationFrame(() => {
      const el = trackRef.current
      const w = el ? el.getBoundingClientRect().width : 0
      if (!w) return
      setIndex(Math.max(0, Math.min(count - 1, Math.round(el.scrollLeft / w))))
    })
  }

  // Slide by itself (not when the person is touching it, the tab is hidden, or they prefer less motion)
  useEffect(() => {
    if (count < 2) return
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const iv = setInterval(() => {
      if (document.hidden || Date.now() < pausedUntil.current) return
      const el = trackRef.current
      if (!el) return
      const now = Math.round(el.scrollLeft / el.getBoundingClientRect().width)
      goTo((now + 1) % count)
    }, AUTOPLAY_MS)
    return () => clearInterval(iv)
  }, [count, goTo])

  useEffect(() => () => cancelAnimationFrame(raf.current), [])

  if (count === 0) return null

  const pause = (ms = 7000) => { pausedUntil.current = Date.now() + ms }

  return (
    <div style={{ padding: bare ? 0 : '1rem 1.2rem 0', marginBottom: bare ? '1rem' : 0 }}>
      <style>{`.pb-track::-webkit-scrollbar { display: none; } .pb-slide:focus-visible { outline: 2px solid var(--purple); outline-offset: -2px; }`}</style>
      <div
        role="region"
        aria-roledescription="carousel"
        aria-label="Announcements"
        onMouseEnter={() => pause(60000)}
        onMouseLeave={() => pause(1500)}
        onTouchStart={() => pause(9000)}
        style={{
          position: 'relative', width: '100%', maxWidth, margin: align === 'left' ? '0' : '0 auto',
          aspectRatio: '4 / 1', borderRadius: 14, overflow: 'hidden',
          background: 'var(--card2)', border: '1px solid var(--border)', boxShadow: '0 6px 18px rgba(40,30,90,0.14)',
        }}
      >
        <div
          ref={trackRef}
          className="pb-track"
          onScroll={onScroll}
          style={{
            display: 'flex', height: '100%', overflowX: 'auto', overflowY: 'hidden',
            scrollSnapType: 'x mandatory', scrollbarWidth: 'none', msOverflowStyle: 'none',
            WebkitOverflowScrolling: 'touch', overscrollBehaviorX: 'contain',
          }}
        >
          {banners.map((b, i) => (
            <Slide key={b.id} banner={b} first={i === 0} label={count > 1 ? `${i + 1} of ${count}` : undefined} />
          ))}
        </div>

        {count > 1 && (
          <div style={{ position: 'absolute', left: 0, right: 0, bottom: 7, display: 'flex', justifyContent: 'center', gap: 5, pointerEvents: 'none' }}>
            {banners.map((b, i) => (
              <button
                key={b.id}
                type="button"
                aria-label={`Show banner ${i + 1}`}
                aria-current={i === index}
                onClick={() => { pause(9000); goTo(i) }}
                style={{
                  pointerEvents: 'auto', width: i === index ? 16 : 6, height: 6, padding: 0, border: 'none', borderRadius: 3, cursor: 'pointer',
                  background: i === index ? '#ffffff' : 'rgba(255,255,255,0.55)', boxShadow: '0 0 0 1px rgba(0,0,0,0.18)',
                  transition: 'width 0.25s ease, background 0.25s ease',
                }}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function Slide({ banner, first, label }) {
  const img = (
    <img
      src={banner.image_url}
      alt={banner.name || 'Announcement'}
      loading={first ? 'eager' : 'lazy'}
      draggable={false}
      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', userSelect: 'none', WebkitUserDrag: 'none' }}
    />
  )
  const base = { flex: '0 0 calc(100% - 1px)', marginRight: 1, height: '100%', scrollSnapAlign: 'start', display: 'block', position: 'relative' }
  const link = (banner.link_url || '').trim()

  if (!link) return <div className="pb-slide" aria-label={label} style={base}>{img}</div>
  if (link.startsWith('/')) return <Link href={link} className="pb-slide" aria-label={label || banner.name} style={base}>{img}</Link>
  return <a href={link} target="_blank" rel="noopener noreferrer" className="pb-slide" aria-label={label || banner.name} style={base}>{img}</a>
}