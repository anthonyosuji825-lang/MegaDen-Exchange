// Save as: lib/tutorialConfig.js
// Shared by the admin routes, the admin page and the Help page.

export const TUTORIAL_BUCKET = 'tutorials'
export const MAX_VIDEO_BYTES = 100 * 1024 * 1024 // matches the bucket limit

export const TUTORIAL_CATEGORIES = [
  { id: 'general',       label: 'Getting started' },
  { id: 'wallet',        label: 'Wallet & Payments' },
  { id: 'numbers',       label: 'Foreign Numbers' },
  { id: 'email',         label: 'Email OTP' },
  { id: 'esim',          label: 'Travel eSIM' },
  { id: 'proxy',         label: 'Proxies' },
  { id: 'boosting',      label: 'Account Boosting' },
  { id: 'vpn',           label: 'VPN Subscriptions' },
  { id: 'bills',         label: 'Top-Up & Bills' },
  { id: 'referral',      label: 'Refer & Earn' },
]

export const categoryLabel = (id) => TUTORIAL_CATEGORIES.find((c) => c.id === id)?.label || 'General'

export const VIDEO_TYPES = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
}