import { useEffect, useState, type ReactNode } from 'react'
import type { Choices, Ruleset, Sheet } from '../lib/api'
import { RichText, Term } from './glossary/Glossary'

function Block({ id, title, value, open, onToggle, children }: {
  id: string; title: string; value: string; open: boolean; onToggle: () => void; children: ReactNode
}) {
  return (
    <div className="rounded-xl border border-parchment/15 bg-ink-2">
      <h3>
        <button type="button" aria-expanded={open} aria-controls={`blk-${id}`} onClick={onToggle}
          className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left">
          <span>
            <span className="block text-xs uppercase tracking-wider text-parchment-dim">{title}</span>
            <span className="font-display text-lg font-semibold text-ember-hot">{value}</span>
          </span>
          <span aria-hidden="true" className={`text-parchment-dim transition-transform ${open ? 'rotate-180' : ''}`}>▾</span>
        </button>
      </h3>
      {open && <div id={`blk-${id}`} className="space-y-2 border-t border-parchment/10 px-3 py-3 text-sm">{children}</div>}
    </div>
  )
}

const Li = ({ name, desc }: { name: string; desc: string }) => (
  <li><span className="font-semibold">{name}. </span><span className="text-parchment-dim"><RichText text={desc} /></span></li>
)

/**
 * Las explicaciones de lo que el jugador va eligiendo, como bloques desplegables dentro de la hoja.
 * El bloque del paso actual se abre solo.
 */
export function ChoiceBlocks({ rules, c, sheet, step }: { rules: Ruleset; c: Choices; sheet?: Sheet; step: string }) {
  const [open, setOpen] = useState<Record<string, boolean>>({})
  useEffect(() => { setOpen({ [step]: true }) }, [step])
  const toggle = (k: string) => setOpen((o) => ({ ...o, [k]: !o[k] }))

  const race = rules.races.find((r) => r.id === c.raceId)
  const cls = rules.classes.find((k) => k.id === c.classId)
  const bg = rules.backgrounds.find((b) => b.id === c.backgroundId)
  const skillName = (id: string) => rules.skills.find((s) => s.id === id)?.name ?? id
  const abilityNames = (keys: string[]) => keys.map((k) => ({ str: 'Fuerza', dex: 'Destreza', con: 'Constitución', int: 'Inteligencia', wis: 'Sabiduría', cha: 'Carisma' }[k] ?? k)).join(' y ')
  const picked = (chs: { id: string; label: string; options: { id: string; name: string; desc: string }[] }[] = []) =>
    chs.flatMap((ch) => {
      const o = ch.options.find((x) => x.id === c.choices[ch.id])
      return o ? [{ name: `${ch.label}: ${o.name}`, desc: o.desc }] : []
    })

  if (!race && !cls && !bg) {
    return <p className="rounded-xl border border-dashed border-parchment/20 p-3 text-sm text-parchment-dim">Acá vas a ver la explicación de cada cosa que elijas: raza, clase y trasfondo.</p>
  }

  return (
    <div className="space-y-2">
      {race && (
        <Block id="race" title="Raza" value={race.name} open={!!open.race} onToggle={() => toggle('race')}>
          <p><RichText text={race.desc} /></p>
          <p className="text-parchment-dim">Tamaño {race.size} · <Term id="velocidad">Velocidad</Term> {race.speed} pies · Idiomas: {race.languages}</p>
          <ul className="space-y-1.5">
            {race.traits.map((t) => <Li key={t.name} {...t} />)}
            {picked(race.choices).map((t) => <Li key={t.name} {...t} />)}
          </ul>
        </Block>
      )}
      {cls && (
        <Block id="class" title="Clase" value={cls.name} open={!!open.class} onToggle={() => toggle('class')}>
          <p><RichText text={cls.desc} /></p>
          <dl className="space-y-0.5 text-parchment-dim">
            <div><dt className="inline font-semibold text-parchment">Atributo clave: </dt><dd className="inline">{abilityNames(cls.primary).replace(' y ', ' o ')}</dd></div>
            <div><dt className="inline font-semibold text-parchment"><Term id="dado-golpe">Dado de golpe</Term>: </dt><dd className="inline">d{cls.hitDie}</dd></div>
            <div><dt className="inline font-semibold text-parchment"><Term id="salvacion">Salvaciones</Term>: </dt><dd className="inline">{abilityNames(cls.saves)}</dd></div>
            <div><dt className="inline font-semibold text-parchment">Armaduras: </dt><dd className="inline"><RichText text={cls.armorText} /></dd></div>
            <div><dt className="inline font-semibold text-parchment">Armas: </dt><dd className="inline"><RichText text={cls.weaponsText} /></dd></div>
          </dl>
          <ul className="space-y-1.5">
            {cls.features.map((f) => <Li key={f.name} {...f} />)}
            {picked(cls.choices).map((t) => <Li key={t.name} {...t} />)}
          </ul>
        </Block>
      )}
      {bg && (
        <Block id="background" title="Trasfondo" value={bg.name} open={!!open.background} onToggle={() => toggle('background')}>
          <p><RichText text={bg.desc} /></p>
          <dl className="space-y-0.5 text-parchment-dim">
            <div><dt className="inline font-semibold text-parchment">Habilidades: </dt><dd className="inline">{bg.skills.map(skillName).join(', ')}</dd></div>
            {bg.tools && <div><dt className="inline font-semibold text-parchment">Herramientas: </dt><dd className="inline">{bg.tools}</dd></div>}
            {bg.languages > 0 && <div><dt className="inline font-semibold text-parchment">Idiomas: </dt><dd className="inline">{bg.languages} a elección</dd></div>}
            <div><dt className="inline font-semibold text-parchment">Equipo: </dt><dd className="inline">{bg.equipment} y {bg.gold} po</dd></div>
          </dl>
          <ul><Li name={bg.feature.name} desc={bg.feature.desc} /></ul>
        </Block>
      )}
      {sheet && sheet.items.length > 0 && (
        <Block id="equipment" title="Equipo" value={`${sheet.items.length} ${sheet.items.length === 1 ? "objeto" : "objetos"}`} open={!!open.equipment} onToggle={() => toggle('equipment')}>
          <ul className="space-y-0.5">
            {sheet.items.map((i) => (
              <li key={i.id}>{i.qty > 1 && <span className="font-semibold">{i.qty} × </span>}{i.name}{i.desc && <span className="text-parchment-dim"> — {i.desc}</span>}</li>
            ))}
          </ul>
        </Block>
      )}
    </div>
  )
}
