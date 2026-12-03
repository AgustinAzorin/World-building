import { useState } from 'react'
import type { Spell } from '../../lib/api'
import { signed } from '../../lib/rules'
import { Term } from '../../components/glossary/Glossary'
import { Panel } from '../../components/ui'
import { SpellDetails, SpellMeta } from '../../components/SpellView'
import { abilityMod, abilityName, abilityTotal, raceCantripPool, spellCounts, spellPool } from './helpers'
import type { StepProps } from './steps'

const Intro = ({ children }: { children: React.ReactNode }) => (
  <p className="mb-4 rounded-lg border-l-4 border-ember bg-ink-2 px-4 py-3 text-parchment-dim">{children}</p>
)

function SpellCard({ s, selected, disabled, onToggle, kind }: { s: Spell; selected: boolean; disabled: boolean; onToggle: () => void; kind: 'checkbox' | 'radio' }) {
  const [open, setOpen] = useState(false)
  return (
    <li className={`rounded-xl border-2 transition ${selected ? 'border-ember bg-ink-3' : 'border-parchment/15 bg-ink-2'} ${disabled && !selected ? 'opacity-50' : ''}`}>
      <button type="button" role={kind} aria-checked={selected} disabled={disabled && !selected} onClick={onToggle}
        className="flex w-full items-start gap-3 p-3 text-left">
        <span aria-hidden="true"
          className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center border-2 text-xs font-bold ${kind === 'radio' ? 'rounded-full' : 'rounded-md'} ${selected ? 'border-ember bg-ember text-ink' : 'border-parchment/40'}`}>
          {selected ? '✓' : ''}
        </span>
        <span className="min-w-0">
          <span className="block font-semibold">{s.name}</span>
          <SpellMeta s={s} />
        </span>
      </button>
      <div className="px-3 pb-2">
        <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="text-sm text-ember-hot underline">
          {open ? 'Ocultar detalles' : 'Ver detalles'}
        </button>
        {open && <div className="mt-2"><SpellDetails s={s} /></div>}
      </div>
    </li>
  )
}

function Picker({ label, spells, selected, max, onChange }: { label: string; spells: Spell[]; selected: string[]; max: number; onChange: (ids: string[]) => void }) {
  const full = selected.length >= max
  return (
    <ul aria-label={label} className="grid gap-2 lg:grid-cols-2">
      {spells.map((s) => (
        <SpellCard key={s.id} s={s} kind="checkbox" selected={selected.includes(s.id)} disabled={full}
          onToggle={() => onChange(selected.includes(s.id) ? selected.filter((x) => x !== s.id) : [...selected, s.id])} />
      ))}
    </ul>
  )
}

const Counter = ({ n, of }: { n: number; of: number }) => (
  <p className={`mb-2 text-sm ${n === of ? 'text-ember-hot' : 'text-parchment-dim'}`} aria-live="polite">Elegidos: {n} de {of}</p>
)

export function SpellsStep({ rules, c, set }: StepProps) {
  const race = rules.races.find((r) => r.id === c.raceId)
  const cls = rules.classes.find((k) => k.id === c.classId)
  const sp = cls?.spellcasting
  const raceSpell = race?.spell
  const spells = c.spells
  // Solo se manda lo que cambia: el asistente mezcla el resto con su estado más reciente.
  const up = (patch: Partial<typeof spells>) => set({ spells: patch as typeof spells })

  if (!cls) return <Intro>Primero elegí una clase: según cuál sea, tu personaje lanza hechizos o no.</Intro>

  const pool = spellPool(rules, c)
  const ability = sp ? cls.caster! : raceSpell?.ability
  const mod = ability ? abilityMod(abilityTotal(c, race, ability)) : 0
  const counts = sp ? spellCounts(sp.mode, sp.count, mod) : { list: 0, prepare: 0 }
  const nameOf = (id: string) => rules.spells.find((s) => s.id === id)?.name ?? id
  const racePool = raceCantripPool(rules, race).filter((s) => !spells.cantrips.includes(s.id))
  const slotWord = sp?.pact ? 'espacio de pacto' : 'espacios de conjuro'

  return (
    <div className="space-y-5">
      <Intro>
        Los <Term id="hechizo">hechizos</Term> son la magia de tu personaje. Los <Term id="truco">trucos</Term> se lanzan las veces que quieras; los hechizos de nivel 1 gastan un <Term id="espacio-conjuro">espacio de conjuro</Term>. Si algo no te convence, no pasa nada: podés editar tu personaje cuando quieras.
      </Intro>

      {!sp && (
        <Panel title="Tu clase no lanza hechizos en nivel 1">
          <p className="text-sm text-parchment-dim">
            {cls.name} no tiene magia todavía{raceSpell ? ', solo el truco que te da tu raza (abajo).' : ', así que acá no tenés nada que elegir.'}
            {['paladin', 'explorador'].includes(cls.id) ? ` Los hechizos de ${cls.name} llegan en el nivel 2.` : ''} Después seguí al próximo paso.
          </p>
        </Panel>
      )}

      {ability && (
        <Panel title="Tu magia en números">
          <dl className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
            <Stat label={<Term id="lanzamiento-conjuros">Atributo</Term>} value={abilityName(ability)} />
            <Stat label={<Term id="cd-conjuros">CD de conjuros</Term>} value={String(8 + 2 + mod)} />
            <Stat label={<Term id="ataque-hechizo">Ataque</Term>} value={signed(2 + mod)} />
            {sp && <Stat label={slotWord} value={`${sp.slots} de nivel 1`} />}
          </dl>
        </Panel>
      )}

      {sp && (
        <>
          <Panel title={`Trucos de ${cls.name}: elegí ${sp.cantrips}`}>
            <Counter n={spells.cantrips.length} of={sp.cantrips} />
            <Picker label="Trucos" spells={pool.cantrips} selected={spells.cantrips} max={sp.cantrips} onChange={(ids) => up({ cantrips: ids })} />
          </Panel>

          <Panel title={sp.mode === 'known' ? `Hechizos que conocés: elegí ${counts.list}` : sp.mode === 'book' ? `Tu libro de conjuros: elegí ${counts.list}` : `Hechizos que preparás: elegí ${counts.list}`}>
            <p className="mb-2 text-sm text-parchment-dim">
              {sp.mode === 'known' && <>Estos son todos los hechizos que sabés lanzar. Se pueden cambiar al subir de nivel.</>}
              {sp.mode === 'prepared' && <>Preparás tantos como tu modificador de {abilityName(ability!)} ({signed(mod)}) + tu nivel (1), de toda la lista de {cls.name}. Cada día podés cambiarlos.</>}
              {sp.mode === 'book' && <>Tu <Term id="libro-conjuros">libro de conjuros</Term> arranca con {sp.count} hechizos. De ellos vas a <Term id="hechizos-preparados">preparar</Term> algunos cada día.</>}
            </p>
            {pool.granted.size > 0 && (
              <p className="mb-2 rounded-lg bg-ink px-3 py-2 text-sm">
                Además tenés siempre preparados (no cuentan en tu límite): <b>{[...pool.granted].map(nameOf).join(', ')}</b>.
              </p>
            )}
            <Counter n={spells.list.length} of={counts.list} />
            <Picker label="Hechizos de nivel 1" spells={pool.level1} selected={spells.list} max={counts.list}
              onChange={(ids) => up({ list: ids, prepared: spells.prepared.filter((p) => ids.includes(p)) })} />
          </Panel>

          {sp.mode === 'book' && (
            <Panel title={`Hechizos preparados hoy: elegí ${counts.prepare}`}>
              <p className="mb-2 text-sm text-parchment-dim">De los hechizos de tu libro, los que tenés listos para lanzar. Modificador de Inteligencia ({signed(mod)}) + nivel (1).</p>
              {spells.list.length === 0 ? (
                <p className="text-sm text-parchment-dim">Primero anotá hechizos en tu libro.</p>
              ) : (
                <>
                  <Counter n={spells.prepared.length} of={counts.prepare} />
                  <Picker label="Hechizos preparados" spells={pool.level1.filter((s) => spells.list.includes(s.id))} selected={spells.prepared} max={counts.prepare}
                    onChange={(ids) => up({ prepared: ids })} />
                </>
              )}
            </Panel>
          )}
        </>
      )}

      {raceSpell && (
        <Panel title={`Truco de tu raza (${race!.name})`}>
          {raceSpell.fixed?.length ? (
            <p className="text-sm text-parchment-dim">
              Ya lo tenés: <b className="text-parchment">{raceSpell.fixed.map(nameOf).join(', ')}</b> (se lanza con {abilityName(raceSpell.ability)}).
            </p>
          ) : (
            <>
              <p className="mb-2 text-sm text-parchment-dim">Un truco de la lista de mago, distinto de los que ya elegiste. Se lanza con {abilityName(raceSpell.ability)}.</p>
              <ul aria-label="Truco de raza" role="radiogroup" className="grid gap-2 lg:grid-cols-2">
                {racePool.map((s) => (
                  <SpellCard key={s.id} s={s} kind="radio" selected={spells.raceCantrip === s.id} disabled={false}
                    onToggle={() => up({ raceCantrip: spells.raceCantrip === s.id ? '' : s.id })} />
                ))}
              </ul>
            </>
          )}
        </Panel>
      )}
    </div>
  )
}

function Stat({ label, value }: { label: React.ReactNode; value: string }) {
  return (
    <div className="rounded-lg bg-ink px-2 py-2">
      <dt className="text-xs uppercase tracking-wider text-parchment-dim">{label}</dt>
      <dd className="break-words font-display text-lg font-semibold">{value}</dd>
    </div>
  )
}
