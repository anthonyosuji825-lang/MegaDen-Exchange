import { useId } from 'react'

// The MegaDen logo. Pass festive to put a Santa hat on the "M" (used by the
// festive-season mode, see lib/useFestive.js). Without it, nothing changes.
export default function LogoMark({ size = 32, festive = false }) {
  const clipId = useId()
  const tile = (
    <>
      <rect width="80" height="80" rx="20" fill="#0f0c24"/>
      <line x1="18" y1="58" x2="18" y2="22" stroke="#fff" strokeWidth="5" strokeLinecap="round"/>
      <line x1="18" y1="22" x2="40" y2="44" stroke="#fff" strokeWidth="5" strokeLinecap="round"/>
      <line x1="40" y1="44" x2="62" y2="22" stroke="#fff" strokeWidth="5" strokeLinecap="round"/>
      <line x1="62" y1="22" x2="62" y2="58" stroke="#fff" strokeWidth="5" strokeLinecap="round"/>
      <path d="M0 66 L80 66 L80 80 Q80 80 60 80 L20 80 Q0 80 0 80 Z" fill="#f0b429"/>
      <path d="M0 0 L5 0 L5 55 Q0 66 0 66 Z" fill="#6c4ef2"/>
    </>
  )

  if (!festive) {
    return (
      <svg width={size} height={size} viewBox="0 0 80 80" xmlns="http://www.w3.org/2000/svg" style={{ borderRadius: size * 0.25, flexShrink: 0 }}>
        {tile}
      </svg>
    )
  }

  // Festive: the tile is clipped to its rounded shape and the hat is drawn
  // outside that clip, so it can sit on top of the tile's corner.
  return (
    <svg width={size} height={size} viewBox="0 0 80 80" xmlns="http://www.w3.org/2000/svg" style={{ flexShrink: 0, overflow: 'visible' }}>
      <defs>
        <clipPath id={clipId}><rect width="80" height="80" rx="20"/></clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>{tile}</g>
      <g transform="translate(1 -5) rotate(-16 22 22)" aria-hidden="true">
        <path d="M5 24 C4 9 15 -3 33 -5 C28 3 31 13 41 24 Z" fill="#dc2626"/>
        <path d="M5 24 C4 14 8 6 14 1 C13 9 14 17 20 24 Z" fill="#b91c1c"/>
        <rect x="1" y="18" width="43" height="12" rx="6" fill="#fff" stroke="#cbd0dc" strokeWidth="0.8"/>
        <circle cx="33" cy="-6" r="6" fill="#fff" stroke="#cbd0dc" strokeWidth="0.8"/>
      </g>
    </svg>
  )
}