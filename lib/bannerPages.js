// Save as: lib/bannerPages.js
// The pages that can show banner sliders. `id` is saved in the database, so never rename an id.
export const BANNER_PAGES = [
  { id: 'home',          label: 'Home dashboard' },
  { id: 'numbers',       label: 'Foreign Numbers' },
  { id: 'email',         label: 'Email OTP' },
  { id: 'esim',          label: 'Travel eSIM' },
  { id: 'proxy',         label: 'Proxies' },
  { id: 'boosting',      label: 'Account Boosting' },
  { id: 'vpn',           label: 'VPN' },
  { id: 'subscriptions', label: 'Subscriptions' },
  { id: 'bills',         label: 'Top-Up & Bills' },
  { id: 'wallet',        label: 'Wallet' },
  { id: 'referral',      label: 'Refer & Earn' },
  { id: 'orders',        label: 'Orders' },
  { id: 'profile',       label: 'Profile' },
  { id: 'help',          label: 'Help Center' },
]

export const BANNER_PAGE_IDS = BANNER_PAGES.map((p) => p.id)
export const bannerPageLabel = (id) => BANNER_PAGES.find((p) => p.id === id)?.label || id

export const BANNER_BUCKET = 'banners'
export const BANNER_MAX_BYTES = 1024 * 1024 // matches the bucket limit