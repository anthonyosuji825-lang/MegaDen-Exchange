'use client'
// Holds the announcement popup back until the page underneath is ready, so it opens
// over the dashboard itself instead of over its loading spinner.
//
// - On /dashboard: waits for the dashboard page to say it has loaded (it sets
//   window.__mdDashReady and fires 'md:dashboard-ready'), then waits a moment more so
//   the page is visibly there first. If that signal never comes (slow connection, error),
//   it gives up waiting after 8 seconds and shows the popup anyway.
// - On any other dashboard page: a short delay, then the popup.
import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import AnnouncementPopup from '@/components/AnnouncementPopup'

const AFTER_READY_MS = 900
const OTHER_PAGE_MS = 1200
const GIVE_UP_MS = 8000

export default function AnnouncementGate() {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const timers = []
    let listener = null
    let finished = false
    const openSoon = (ms) => {
      if (finished) return
      finished = true
      timers.push(setTimeout(() => setOpen(true), ms))
    }

    if (pathname === '/dashboard' && !window.__mdDashReady) {
      listener = () => openSoon(AFTER_READY_MS)
      window.addEventListener('md:dashboard-ready', listener, { once: true })
      timers.push(setTimeout(() => openSoon(0), GIVE_UP_MS))
    } else {
      openSoon(pathname === '/dashboard' ? AFTER_READY_MS : OTHER_PAGE_MS)
    }

    return () => {
      timers.forEach(clearTimeout)
      if (listener) window.removeEventListener('md:dashboard-ready', listener)
    }
    // Only the page the visit started on decides the timing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return open ? <AnnouncementPopup /> : null
}