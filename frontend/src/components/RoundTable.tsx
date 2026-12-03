import type { CSSProperties } from 'react'
import type { PublicProfile } from '../lib/api'
import { Sigil } from './Sigil'
import { Chair } from './Chair'

interface Props {
  profiles: PublicProfile[]
  onSelect: (p: PublicProfile) => void
}

const isStanding = (p: PublicProfile) => p.name.trim().toLowerCase() === 'otro'

/**
 * La mesa de la campaña: el DM en la cabecera, los jugadores sentados a los lados
 * y "Otro" de pie al fondo, sin silla.
 */
export function RoundTable({ profiles, onSelect }: Props) {
  const dm = profiles.find((p) => p.role === 'dm')
  const standing = profiles.filter((p) => p.role !== 'dm' && isStanding(p))
  const seated = profiles.filter((p) => p.role !== 'dm' && !isStanding(p))
  const perSide = Math.max(1, Math.ceil(seated.length / 2))

  return (
    <ul className="scene" style={{ ['--n' as string]: perSide } as CSSProperties}>
      <li className="table-top" aria-hidden="true">
        <span className="candle" />
        <span className="mug mug-a" />
        <span className="mug mug-b" />
        <span className="map" />
      </li>

      {dm && <Seat key={dm.id} p={dm} cls="seat seat-dm" onSelect={onSelect} delay={0} label="NARRADOR" chair />}
      {seated.map((p, i) => {
        const side = i < perSide ? 'a' : 'b'
        const idx = (i % perSide) + 1
        return <Seat key={p.id} p={p} cls={`seat seat-${side}`} idx={idx} onSelect={onSelect} delay={0.1 + i * 0.06} chair />
      })}
      {standing.map((p, i) => (
        <Seat key={p.id} p={p} cls="seat seat-standing" onSelect={onSelect} delay={0.5 + i * 0.06} label="DE PIE" />
      ))}
    </ul>
  )
}

interface SeatProps {
  p: PublicProfile
  cls: string
  idx?: number
  delay: number
  label?: string
  chair?: boolean
  onSelect: (p: PublicProfile) => void
}

function Seat({ p, cls, idx, delay, label, chair, onSelect }: SeatProps) {
  const dm = p.role === 'dm'
  return (
    <li className={`${cls} rise`} style={{ ['--i' as string]: idx, animationDelay: `${delay}s`, ['--glow' as string]: p.color } as CSSProperties}>
      <button onClick={() => onSelect(p)} className="seat-btn group">
        <span className="seat-art">
          {chair ? (
            <span className="chair">
              <Chair color={p.color} throne={dm} />
              {/* el escudo vive dentro de la silla para seguir al almohadón al rotar */}
              <span className="token">
                <Sigil sigil={p.sigil} color={p.color} size={54} dm={dm} />
              </span>
            </span>
          ) : (
            <>
              <span className="floor-shadow" />
              <span className="token">
                <Sigil sigil={p.sigil} color={p.color} size={84} dm={dm} />
              </span>
            </>
          )}
        </span>
        <span className="seat-name">
          <span className={`font-display text-base ${dm ? 'text-ember' : ''}`}>{p.name}</span>
          {label && <span className="text-[10px] tracking-[.25em] text-parchment-dim">{label}</span>}
        </span>
      </button>
    </li>
  )
}
