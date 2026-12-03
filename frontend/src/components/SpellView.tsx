import type { Spell } from '../lib/api'
import { RichText, Term } from './glossary/Glossary'
import { Chip } from './ui'

/** Datos de un hechizo en una línea corta: sirve en las tarjetas del asistente y en la hoja. */
export function SpellMeta({ s }: { s: Spell }) {
  return (
    <span className="flex flex-wrap items-center gap-1.5 text-xs text-parchment-dim">
      <span>{s.school}</span><span aria-hidden="true">·</span><span>{s.time}</span><span aria-hidden="true">·</span><span>{s.range}</span>
      {s.conc && <Chip><Term id="concentracion">Concentración</Term></Chip>}
      {s.ritual && <Chip><Term id="ritual">Ritual</Term></Chip>}
    </span>
  )
}

export function SpellDetails({ s }: { s: Spell }) {
  return (
    <div className="space-y-1.5 text-sm">
      <p><RichText text={s.desc} /></p>
      <p className="text-parchment-dim"><b className="text-parchment">Componentes:</b> {s.comp} · <b className="text-parchment">Duración:</b> {s.dur}</p>
    </div>
  )
}

