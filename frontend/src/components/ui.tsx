import type { ReactNode } from 'react'

/** Tarjeta seleccionable (raza, clase, trasfondo, opciones). */
export function OptionCard({ selected, onClick, children, disabled = false, label }: {
  selected: boolean; onClick: () => void; children: ReactNode; disabled?: boolean; label?: string
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`group relative flex w-full flex-col overflow-hidden rounded-xl border-2 text-left transition ${
        selected ? 'border-ember bg-ink-3 shadow-[0_0_0_3px_rgba(224,160,48,.25)]' : 'border-parchment/15 bg-ink-2 hover:border-parchment/40'
      } ${disabled ? 'cursor-not-allowed opacity-45' : ''}`}
    >
      {children}
      {selected && <span aria-hidden="true" className="absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full bg-ember text-sm font-bold text-ink">✓</span>}
    </button>
  )
}

export function Chip({ children, tone = 'plain' }: { children: ReactNode; tone?: 'plain' | 'good' }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${tone === 'good' ? 'bg-ember/20 text-ember-hot' : 'bg-parchment/10 text-parchment-dim'}`}>
      {children}
    </span>
  )
}

export function Panel({ title, children, className = '' }: { title?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-parchment/15 bg-ink-2 p-4 ${className}`}>
      {title && <h3 className="mb-2 font-display text-base font-semibold tracking-wide text-ember">{title}</h3>}
      {children}
    </section>
  )
}
