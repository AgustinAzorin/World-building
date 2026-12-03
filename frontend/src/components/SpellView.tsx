import type { Spell } from '../lib/api'
import { HoverPopover, Term } from './glossary/Glossary'
import { Chip } from './ui'

/**
 * Datos de un hechizo en una línea corta. Con `plain` los términos no son interactivos:
 * hace falta dentro de botones y de globos, donde no se pueden anidar más botones.
 */
export function SpellMeta({ s, plain = false }: { s: Spell; plain?: boolean }) {
  const T = ({ id, children }: { id: string; children: string }) => (plain ? <>{children}</> : <Term id={id}>{children}</Term>)
  return (
    <span className="flex flex-wrap items-center gap-1.5 text-xs text-parchment-dim">
      <span>{s.school}</span><span aria-hidden="true">·</span><span>{s.time}</span><span aria-hidden="true">·</span><span>{s.range}</span>
      {s.conc && <Chip><T id="concentracion">Concentración</T></Chip>}
      {s.ritual && <Chip><T id="ritual">Ritual</T></Chip>}
    </span>
  )
}

/** Contenido del globo de un hechizo: todo lo que hace falta para decidir sin abrir nada más. */
export function SpellPopup({ s }: { s: Spell }) {
  return (
    <div className="space-y-1.5">
      <p className="font-display text-sm font-semibold tracking-wide text-ember-hot">{s.name} <span className="font-sans font-normal text-parchment-dim">· {s.level === 0 ? 'Truco' : 'Nivel 1'}</span></p>
      <SpellMeta s={s} plain />
      <p className="text-[15px] leading-snug text-parchment">{s.desc}</p>
      <p className="border-t border-parchment/15 pt-1.5 text-xs text-parchment-dim"><b className="text-parchment">Componentes:</b> {s.comp} · <b className="text-parchment">Duración:</b> {s.dur}</p>
    </div>
  )
}

/** Envuelve algo (una tarjeta, una fila) para que muestre el globo del hechizo al pasar el mouse o enfocarlo. */
export function SpellHover({ s, children, className }: { s: Spell; children: React.ReactNode; className?: string }) {
  return <HoverPopover content={<SpellPopup s={s} />} className={className}>{children}</HoverPopover>
}
