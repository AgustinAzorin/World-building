interface Props {
  color: string
  throne?: boolean
}

/** Silla vista desde arriba. El respaldo queda arriba; la rotación la decide el CSS. */
export function Chair({ color, throne = false }: Props) {
  return (
    <svg viewBox="0 0 100 100" width="100%" height="100%" aria-hidden="true" className="drop-shadow-[0_6px_6px_rgba(0,0,0,.55)]">
      {/* patas */}
      {[[16, 82], [84, 82], [16, 26], [84, 26]].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="5" fill="#2a1a0e" />
      ))}
      {/* asiento con almohadón del color del jugador */}
      <rect x="12" y="22" width="76" height="68" rx="12" fill="#5a3a1f" stroke="#2a1a0e" strokeWidth="2" />
      <rect x="19" y="30" width="62" height="54" rx="9" fill="#3b2415" />
      <rect x="19" y="30" width="62" height="54" rx="9" fill={color} opacity=".45" />
      <rect x="19" y="30" width="62" height="54" rx="9" fill="none" stroke="rgba(0,0,0,.4)" strokeWidth="1.5" strokeDasharray="3 3" />
      {/* respaldo */}
      {throne ? (
        <>
          <rect x="6" y="2" width="88" height="22" rx="7" fill="#7a5226" stroke="#e0a030" strokeWidth="3" />
          {[16, 34, 50, 66, 84].map((x, i) => (
            <path key={x} d={`M${x - 5} 4 L${x} ${i % 2 ? 0 : -4} L${x + 5} 4z`} fill="#e0a030" />
          ))}
        </>
      ) : (
        <rect x="10" y="6" width="80" height="16" rx="7" fill="#7a5226" stroke="#2a1a0e" strokeWidth="2" />
      )}
    </svg>
  )
}
