'use client'
// Festive-season mode, from the client's point of view.
//
//   const { active, bonusOpen, msLeft, bonusAmount, required, me } = useFestive()
//
// One shared request to /api/festive (cached for a minute), so a page with a
// banner, snowfall and a logo does not ask three times. `active` flips to
// false by itself when the end date passes, even if the page stays open.
import { useEffect, useState } from 'react'

const TTL_MS = 60 * 1000
let cached = null
let cachedAt = 0
let inflight = null

function load(force = false) {
  if (!force && cached && Date.now() - cachedAt < TTL_MS) return Promise.resolve(cached)
  if (inflight) return inflight
  inflight = fetch('/api/festive', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (d) { cached = d; cachedAt = Date.now() }
      return cached
    })
    .catch(() => cached)
    .finally(() => { inflight = null })
  return inflight
}

export function useFestive() {
  const [data, setData] = useState(cached)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    let alive = true
    load().then((d) => { if (alive && d) setData(d) })
    const iv = setInterval(() => {
      setNow(Date.now())
      if (Date.now() - cachedAt > 5 * TTL_MS) load(true).then((d) => { if (alive && d) setData(d) })
    }, 30 * 1000)
    return () => { alive = false; clearInterval(iv) }
  }, [])

  const endMs = data?.ends_at ? Date.parse(data.ends_at) : null
  const active = !!data?.active && (endMs === null || now <= endMs)
  return {
    loading: data === null,
    active,
    bonusOpen: active && !!data?.bonus_open,
    endsAt: data?.ends_at ?? null,
    msLeft: endMs === null ? null : Math.max(0, endMs - now),
    bonusAmount: data?.bonus_amount ?? 0,
    required: data?.required_referrals ?? 2,
    // How frozen the mobile menu looks, 0 (not at all) to 100. Set in Admin → Festive Season Mode.
    freeze: active ? Math.max(0, Math.min(100, Number(data?.freeze_level) || 0)) : 0,
    me: data?.me ?? null,
    refresh: () => load(true).then((d) => d && setData(d)),
  }
}