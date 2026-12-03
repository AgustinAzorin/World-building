import type { ReactNode } from 'react'

// Glifos 24x24 de cada emblema. Se dibujan en el color de fondo sobre el escudo.
const GLYPHS: Record<string, ReactNode> = {
  crown: <path d="M3 18h18l-1.5-9-4.5 4-3-7-3 7-4.5-4z" />,
  sword: <path d="M12 2l2.2 2.2v9H9.8v-9zM6.5 14h11v2h-11zM11 16h2v5h-2z" />,
  leaf: <path d="M4 20C4 10 9 4 20 4c0 11-6 16-16 16zm1.5-1.5L15 9" stroke="currentColor" strokeWidth="0" />,
  moon: <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />,
  wave: <path d="M2 9c3-4 5 4 10 0s7 4 10 0M2 15c3-4 5 4 10 0s7 4 10 0" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />,
  flame: <path d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-4 3-6 1 2 2 2 3 0z" />,
  raven: <path d="M3 15c4 0 6-2 8-7 1 3 3 4 6 4l4 2-5 1c-1 3-4 5-8 5 1-2 1-3 0-4z" />,
  star: <path d="M12 2l3 7 7 .6-5.3 4.7 1.7 7.2L12 17.8 5.6 21.5l1.7-7.2L2 9.6 9 9z" />,
}

interface Props {
  sigil: string
  color: string
  size?: number
  dm?: boolean
}

/** Escudo heráldico con el emblema del jugador. Los colores son propios de cada perfil. */
export function Sigil({ sigil, color, size = 120, dm = false }: Props) {
  const id = `g-${sigil}-${color.slice(1)}`
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={color} />
          <stop offset="1" stopColor="#000" stopOpacity=".55" />
        </linearGradient>
      </defs>
      <path
        d="M50 4 88 16v32c0 24-16 38-38 48C28 86 12 72 12 48V16z"
        fill={`url(#${id})`}
        stroke={dm ? '#f0b848' : 'rgba(239,227,200,.55)'}
        strokeWidth={dm ? 4 : 2.5}
      />
      <path d="M50 11 81 21v27c0 20-13 32-31 41C32 80 19 68 19 48V21z" fill="none" stroke="rgba(0,0,0,.35)" strokeWidth="1.5" />
      <g transform="translate(26 26) scale(2)" fill="#14100c" color="#14100c" opacity=".9">
        {GLYPHS[sigil] ?? GLYPHS.star}
      </g>
    </svg>
  )
}
