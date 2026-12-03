import { useMemo } from 'react'
import {
  ABILITIES, type AbilityKey, type Choices, type ClassDef, type Item, type Ruleset,
} from '../../lib/api'
import { signed } from '../../lib/rules'
import { ArtImage } from '../../components/ArtImage'
import { RichText, Term } from '../../components/glossary/Glossary'
import { ABILITY_TERM } from '../../components/SheetView'
import { Chip, OptionCard, Panel } from '../../components/ui'
import {
  abilityName, abilityShort, classChoiceIds, grantedSkills, normalize, omit, POINT_COST, proficientSkills,
  raceBonusText, raceChoiceIds, roll4d6, STANDARD_ARRAY,
} from './helpers'

export interface StepProps {
  rules: Ruleset
  c: Choices
  set: (patch: Partial<Choices>) => void
}

const Intro = ({ children }: { children: React.ReactNode }) => (
  <p className="mb-4 rounded-lg border-l-4 border-ember bg-ink-2 px-4 py-3 text-parchment-dim">{children}</p>
)

function ChoiceGroup({ choice, value, onPick }: { choice: { id: string; label: string; help: string; options: { id: string; name: string; desc: string }[] }; value?: string; onPick: (id: string) => void }) {
  return (
    <Panel title={choice.label} className="mt-4">
      <p className="mb-3 text-sm text-parchment-dim"><RichText text={choice.help} /></p>
      <div role="radiogroup" aria-label={choice.label} className="grid gap-2 sm:grid-cols-2">
        {choice.options.map((o) => (
          <OptionCard key={o.id} selected={value === o.id} onClick={() => onPick(o.id)}>
            <span className="block p-3 pr-9">
              <span className="block font-semibold">{o.name}</span>
              <span className="mt-0.5 block text-sm text-parchment-dim"><RichText text={o.desc} /></span>
            </span>
          </OptionCard>
        ))}
      </div>
    </Panel>
  )
}

// ───── 1. Nombre ─────
export function NameStep({ c, set }: StepProps) {
  return (
    <div>
      <Intro>Empecemos por lo más simple: ¿cómo se llama tu personaje? Después vas a poder cambiarlo.</Intro>
      <label className="block">
        <span className="mb-1 block font-semibold">Nombre del personaje</span>
        <input
          value={c.name}
          maxLength={40}
          autoFocus
          onChange={(e) => set({ name: e.target.value })}
          placeholder="Por ejemplo: Brenna Piedragris"
          className="w-full rounded-lg border border-parchment/25 bg-ink px-3 py-2.5 text-lg outline-none focus:border-ember"
        />
      </label>
    </div>
  )
}

// ───── 2. Raza ─────
export function RaceStep({ rules, c, set }: StepProps) {
  const race = rules.races.find((r) => r.id === c.raceId)
  function pick(id: string) {
    if (id === c.raceId) return
    set({ raceId: id, raceAsi: [], raceSkills: [], feat: '', choices: omit(c.choices, raceChoiceIds(race)) })
  }
  const asi = race?.asiChoice
  function toggleAsi(k: AbilityKey) {
    if (!asi) return
    const has = c.raceAsi.includes(k)
    if (has) return set({ raceAsi: c.raceAsi.filter((x) => x !== k) })
    if (c.raceAsi.length >= asi.count) return
    set({ raceAsi: [...c.raceAsi, k] })
  }
  return (
    <div>
      <Intro>
        Tu <Term id="raza">raza</Term> es el pueblo al que pertenece tu personaje. Te da bonos a tus <Term id="atributo">atributos</Term> y
        rasgos especiales. Si es tu primera vez, el <strong>Humano</strong> es la opción más sencilla.
      </Intro>
      <div role="radiogroup" aria-label="Raza" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {rules.races.map((r) => (
          <OptionCard key={r.id} selected={c.raceId === r.id} onClick={() => pick(r.id)} label={r.name}>
            <ArtImage kind="race" refId={r.id} name={r.name} className="h-28 w-full" />
            <span className="block p-3">
              <span className="block font-display font-semibold">{r.name}</span>
              <span className="mt-1 block text-xs text-ember-hot">{raceBonusText(r)}</span>
              {r.beginner && <span className="mt-1 block"><Chip tone="good">Ideal para empezar</Chip></span>}
            </span>
          </OptionCard>
        ))}
      </div>

      {race && (
        <div className="mt-5 space-y-4">
          <Panel title={race.name}>
            <p><RichText text={race.desc} /></p>
            <p className="mt-2 text-sm text-parchment-dim">Tamaño {race.size} · <Term id="velocidad">Velocidad</Term> {race.speed} pies · Idiomas: {race.languages}</p>
            <ul className="mt-3 space-y-1.5">
              {race.traits.map((t) => (
                <li key={t.name}><span className="font-semibold">{t.name}. </span><span className="text-parchment-dim"><RichText text={t.desc} /></span></li>
              ))}
            </ul>
          </Panel>

          {asi && (
            <Panel title={`Elegí ${asi.count} atributos para +${asi.amount}`}>
              <p className="mb-2 text-sm text-parchment-dim">Elegidos: {c.raceAsi.length} de {asi.count}.</p>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Atributos con bono">
                {ABILITIES.filter((a) => !asi.exclude?.includes(a.key)).map((a) => {
                  const on = c.raceAsi.includes(a.key)
                  return (
                    <button key={a.key} type="button" aria-pressed={on} onClick={() => toggleAsi(a.key)}
                      disabled={!on && c.raceAsi.length >= asi.count}
                      className={`rounded-lg border-2 px-3 py-1.5 font-semibold ${on ? 'border-ember bg-ember/20' : 'border-parchment/20'} disabled:opacity-40`}>
                      {a.name} {on && `+${asi.amount}`}
                    </button>
                  )
                })}
              </div>
            </Panel>
          )}

          {race.choices?.map((ch) => (
            <ChoiceGroup key={ch.id} choice={ch} value={c.choices[ch.id]} onPick={(id) => set({ choices: { ...c.choices, [ch.id]: id } })} />
          ))}
        </div>
      )}
    </div>
  )
}

// ───── 3. Clase ─────
export function ClassStep({ rules, c, set }: StepProps) {
  const cls = rules.classes.find((x) => x.id === c.classId)
  function pick(id: string) {
    if (id === c.classId) return
    set({
      classId: id, classSkills: [], expertise: [], equip: {}, weapons: {},
      choices: omit(c.choices, classChoiceIds(cls)),
    })
  }
  return (
    <div>
      <Intro>
        Tu <Term id="clase">clase</Term> es el oficio de aventurero: define cómo peleás, qué sabés hacer y con qué equipo empezás.
        Es la decisión más importante. <strong>Guerrero</strong>, <strong>Bárbaro</strong> y <strong>Clérigo</strong> son las más fáciles de jugar.
      </Intro>
      <div role="radiogroup" aria-label="Clase" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {rules.classes.map((k) => (
          <OptionCard key={k.id} selected={c.classId === k.id} onClick={() => pick(k.id)} label={k.name}>
            <ArtImage kind="class" refId={k.id} name={k.name} className="h-28 w-full" />
            <span className="block p-3">
              <span className="block font-display font-semibold">{k.name}</span>
              <span className="mt-0.5 block text-xs text-parchment-dim">{k.role}</span>
              <span className="mt-1 flex flex-wrap gap-1"><Chip>d{k.hitDie}</Chip>{k.beginner && <Chip tone="good">Fácil</Chip>}</span>
            </span>
          </OptionCard>
        ))}
      </div>

      {cls && (
        <div className="mt-5 space-y-4">
          <Panel title={cls.name}>
            <p><RichText text={cls.desc} /></p>
            <dl className="mt-3 grid gap-1 text-sm sm:grid-cols-2">
              <div><dt className="inline font-semibold">Atributo clave: </dt><dd className="inline text-parchment-dim">{cls.primary.map(abilityName).join(' o ')}</dd></div>
              <div><dt className="inline font-semibold"><Term id="dado-golpe">Dado de golpe</Term>: </dt><dd className="inline text-parchment-dim">d{cls.hitDie}</dd></div>
              <div><dt className="inline font-semibold"><Term id="salvacion">Salvaciones</Term>: </dt><dd className="inline text-parchment-dim">{cls.saves.map(abilityName).join(' y ')}</dd></div>
              <div><dt className="inline font-semibold">Armaduras: </dt><dd className="inline text-parchment-dim"><RichText text={cls.armorText} /></dd></div>
              <div className="sm:col-span-2"><dt className="inline font-semibold">Armas: </dt><dd className="inline text-parchment-dim"><RichText text={cls.weaponsText} /></dd></div>
            </dl>
            <ul className="mt-3 space-y-1.5">
              {cls.features.map((f) => (
                <li key={f.name}><span className="font-semibold">{f.name}. </span><span className="text-parchment-dim"><RichText text={f.desc} /></span></li>
              ))}
            </ul>
          </Panel>
          {cls.choices?.map((ch) => (
            <ChoiceGroup key={ch.id} choice={ch} value={c.choices[ch.id]} onPick={(id) => set({ choices: { ...c.choices, [ch.id]: id } })} />
          ))}
        </div>
      )}
    </div>
  )
}

// ───── 4. Atributos ─────
const METHODS = [
  { id: 'standard', name: 'Serie estándar', tag: 'Recomendado', desc: 'Repartís 15, 14, 13, 12, 10 y 8 como quieras. Simple y parejo.' },
  { id: 'pointbuy', name: 'Compra de puntos', tag: '', desc: 'Tenés 27 puntos para subir cada atributo (de 8 a 15). Más control.' },
  { id: 'roll', name: 'Tirar dados', tag: 'Más azar', desc: 'Tirás 4d6 seis veces (se descarta el menor). Solo se tira una vez.' },
] as const

export function AbilitiesStep({ rules, c, set, pool, setPool }: StepProps & { pool: number[]; setPool: (p: number[]) => void }) {
  const cls = rules.classes.find((x) => x.id === c.classId)
  const race = rules.races.find((x) => x.id === c.raceId)
  const racial = useMemo(() => {
    const r: Partial<Record<AbilityKey, number>> = { ...(race?.asi ?? {}) }
    if (race?.asiChoice) for (const k of c.raceAsi) r[k] = (r[k] ?? 0) + race.asiChoice.amount
    return r
  }, [race, c.raceAsi])

  function setMethod(m: Choices['method']) {
    if (m === c.method) return
    set({ method: m, base: m === 'pointbuy' ? Object.fromEntries(ABILITIES.map((a) => [a.key, 8])) : {} })
  }
  const values = c.method === 'standard' ? STANDARD_ARRAY : c.method === 'roll' ? pool : []
  const spent = ABILITIES.reduce((s, a) => s + (POINT_COST[c.base[a.key] ?? 8] ?? 0), 0)

  function rollAll() {
    if (pool.length) return
    setPool(Array.from({ length: 6 }, roll4d6).sort((a, b) => b - a))
  }

  function remaining(v: number, except: AbilityKey) {
    const total = values.filter((x) => x === v).length
    const used = ABILITIES.filter((a) => a.key !== except && c.base[a.key] === v).length
    return total - used
  }

  return (
    <div>
      <Intro>
        Los seis <Term id="atributo">atributos</Term> describen qué tan fuerte, ágil, resistente, listo, perceptivo y carismático es tu personaje.
        Poné los números más altos en lo que más importa para tu clase{cls && <> (para <strong>{cls.name}</strong>: {cls.primary.map(abilityName).join(' / ')})</>}.
      </Intro>

      <div role="radiogroup" aria-label="Método" className="grid gap-2 sm:grid-cols-3">
        {METHODS.map((m) => (
          <OptionCard key={m.id} selected={c.method === m.id} onClick={() => setMethod(m.id)}>
            <span className="block p-3 pr-9">
              <span className="block font-semibold">{m.name} {m.tag && <Chip tone="good">{m.tag}</Chip>}</span>
              <span className="mt-1 block text-sm text-parchment-dim">{m.desc}</span>
            </span>
          </OptionCard>
        ))}
      </div>

      {c.method === 'roll' && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="button" onClick={rollAll} disabled={pool.length > 0}
            className="rounded-lg bg-ember px-4 py-2 font-bold text-ink hover:bg-ember-hot disabled:opacity-40">
            {pool.length ? 'Ya tiraste los dados' : '🎲 Tirar los dados'}
          </button>
          {pool.length > 0 && <p aria-live="polite">Resultados: <strong>{pool.join(', ')}</strong></p>}
        </div>
      )}
      {c.method === 'pointbuy' && (
        <p className="mt-4 font-semibold" aria-live="polite">Puntos disponibles: <span className={spent > 27 ? 'text-blood' : 'text-ember-hot'}>{27 - spent}</span> de 27</p>
      )}

      {c.method && (c.method !== 'roll' || pool.length > 0) && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[460px] text-left">
            <thead className="text-xs uppercase text-parchment-dim">
              <tr><th className="py-1">Atributo</th><th>Base</th><th>Raza</th><th>Total</th><th>Modificador</th></tr>
            </thead>
            <tbody>
              {ABILITIES.map((a) => {
                const base = c.base[a.key]
                const bonus = racial[a.key] ?? 0
                const total = base === undefined ? undefined : base + bonus
                const key = cls?.primary.includes(a.key)
                return (
                  <tr key={a.key} className="border-t border-parchment/10">
                    <td className="py-2 pr-2 font-semibold">
                      <Term id={ABILITY_TERM[a.key]}>{a.name}</Term>
                      {key && <span title="Importante para tu clase" className="ml-1 text-ember-hot">★</span>}
                    </td>
                    <td className="pr-2">
                      {c.method === 'pointbuy' ? (
                        <span className="inline-flex items-center gap-1">
                          <button type="button" aria-label={`Bajar ${a.name}`} disabled={(base ?? 8) <= 8}
                            onClick={() => set({ base: { ...c.base, [a.key]: (base ?? 8) - 1 } })}
                            className="h-8 w-8 rounded-lg border border-parchment/25 text-lg disabled:opacity-30">−</button>
                          <span className="w-7 text-center text-lg font-semibold">{base ?? 8}</span>
                          <button type="button" aria-label={`Subir ${a.name}`}
                            disabled={(base ?? 8) >= 15 || spent + ((POINT_COST[(base ?? 8) + 1] ?? 99) - (POINT_COST[base ?? 8] ?? 0)) > 27}
                            onClick={() => set({ base: { ...c.base, [a.key]: (base ?? 8) + 1 } })}
                            className="h-8 w-8 rounded-lg border border-parchment/25 text-lg disabled:opacity-30">+</button>
                        </span>
                      ) : (
                        <select aria-label={`Valor de ${a.name}`} value={base ?? ''}
                          onChange={(e) => {
                            const next = { ...c.base }
                            if (e.target.value === '') delete next[a.key]
                            else next[a.key] = Number(e.target.value)
                            set({ base: next })
                          }}
                          className="rounded-lg border border-parchment/25 bg-ink px-2 py-1.5">
                          <option value="">—</option>
                          {[...new Set(values)].map((v) => (
                            <option key={v} value={v} disabled={remaining(v, a.key) <= 0}>{v}</option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td className="pr-2 text-ember-hot">{bonus ? `+${bonus}` : '—'}</td>
                    <td className="pr-2 text-lg font-semibold">{total ?? '—'}</td>
                    <td className="text-parchment-dim">{total === undefined ? '—' : signed(Math.floor((total - 10) / 2))}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <p className="mt-2 text-sm text-parchment-dim">El <Term id="modificador">modificador</Term> es el número que realmente sumás a los dados.</p>
        </div>
      )}
    </div>
  )
}

// ───── 5. Trasfondo ─────
export function BackgroundStep({ rules, c, set }: StepProps) {
  const bg = rules.backgrounds.find((b) => b.id === c.backgroundId)
  const skillName = (id: string) => rules.skills.find((s) => s.id === id)?.name ?? id
  return (
    <div>
      <Intro>
        El <Term id="trasfondo">trasfondo</Term> cuenta qué hacía tu personaje antes de aventurarse. Te regala dos habilidades, algo de equipo y un rasgo especial.
      </Intro>
      <div role="radiogroup" aria-label="Trasfondo" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {rules.backgrounds.map((b) => (
          <OptionCard key={b.id} selected={c.backgroundId === b.id} onClick={() => set({ backgroundId: b.id })} label={b.name}>
            <ArtImage kind="background" refId={b.id} name={b.name} className="h-24 w-full" />
            <span className="block p-3">
              <span className="block font-display font-semibold">{b.name}</span>
              <span className="mt-1 block text-xs text-ember-hot">{b.skills.map(skillName).join(' · ')}</span>
            </span>
          </OptionCard>
        ))}
      </div>
      {bg && (
        <Panel title={bg.name} className="mt-5">
          <p><RichText text={bg.desc} /></p>
          <dl className="mt-3 space-y-1 text-sm">
            <div><dt className="inline font-semibold">Habilidades: </dt><dd className="inline text-parchment-dim">{bg.skills.map(skillName).join(', ')}</dd></div>
            {bg.tools && <div><dt className="inline font-semibold">Herramientas: </dt><dd className="inline text-parchment-dim">{bg.tools}</dd></div>}
            {bg.languages > 0 && <div><dt className="inline font-semibold">Idiomas: </dt><dd className="inline text-parchment-dim">{bg.languages} a elección</dd></div>}
            <div><dt className="inline font-semibold">Equipo: </dt><dd className="inline text-parchment-dim">{bg.equipment} y {bg.gold} po</dd></div>
            <div><dt className="inline font-semibold">{bg.feature.name}. </dt><dd className="inline text-parchment-dim"><RichText text={bg.feature.desc} /></dd></div>
          </dl>
        </Panel>
      )}
    </div>
  )
}

// ───── 6. Competencias y dote ─────
function SkillPicker({ rules, selected, max, blocked, onChange, from }: {
  rules: Ruleset; selected: string[]; max: number; blocked: Set<string>; from: string[]; onChange: (ids: string[]) => void
}) {
  const list = rules.skills.filter((s) => from.includes('*') || from.includes(s.id))
  return (
    <div className="grid gap-2 sm:grid-cols-2" role="group">
      {list.map((s) => {
        const on = selected.includes(s.id)
        const isBlocked = blocked.has(s.id)
        const full = !on && selected.length >= max
        return (
          <label key={s.id} className={`flex items-start gap-2 rounded-lg border px-3 py-2 ${on ? 'border-ember bg-ember/10' : 'border-parchment/15'} ${isBlocked || full ? 'opacity-45' : 'cursor-pointer'}`}>
            <input type="checkbox" className="mt-1 h-4 w-4 accent-[#e0a030]" checked={on} disabled={isBlocked || full}
              onChange={() => onChange(on ? selected.filter((x) => x !== s.id) : [...selected, s.id])} />
            <span>
              <span className="font-semibold">{s.name}</span> <span className="text-xs text-parchment-dim">({abilityShort(s.ability)})</span>
              <span className="block text-xs text-parchment-dim">{isBlocked ? 'Ya la tenés por tu raza o trasfondo' : s.desc}</span>
            </span>
          </label>
        )
      })}
    </div>
  )
}

export function SkillsStep({ rules, c, set }: StepProps) {
  const race = rules.races.find((r) => r.id === c.raceId)
  const cls = rules.classes.find((k) => k.id === c.classId)
  const bg = rules.backgrounds.find((b) => b.id === c.backgroundId)
  const granted = grantedSkills(race, bg)
  const prof = proficientSkills(c, race, bg)
  const nameOf = (id: string) => rules.skills.find((s) => s.id === id)?.name ?? id
  const total = (k: AbilityKey) => (c.base[k] ?? 10) + (race?.asi?.[k] ?? 0) + (race?.asiChoice && c.raceAsi.includes(k) ? race.asiChoice.amount : 0)
  const update = (patch: Partial<Choices>) => set(normalize(rules, { ...c, ...patch }))

  return (
    <div className="space-y-5">
      <Intro>
        Las <Term id="habilidad">habilidades</Term> son cosas concretas que sabés hacer. En las que sos <Term id="competencia">competente</Term> sumás un bonus extra a tus tiradas.
      </Intro>

      {granted.size > 0 && (
        <Panel title="Ya las tenés">
          <p className="text-sm text-parchment-dim">Por tu raza y trasfondo: <strong className="text-parchment">{[...granted].map(nameOf).join(', ')}</strong>.</p>
        </Panel>
      )}

      {cls && (
        <Panel title={`Habilidades de ${cls.name}: elegí ${cls.skillCount}`}>
          <p className="mb-2 text-sm text-parchment-dim" aria-live="polite">Elegidas: {c.classSkills.length} de {cls.skillCount}</p>
          <SkillPicker rules={rules} selected={c.classSkills} max={cls.skillCount} from={cls.skillFrom}
            blocked={new Set([...granted, ...c.raceSkills])} onChange={(ids) => update({ classSkills: ids })} />
        </Panel>
      )}

      {race && (race.skillChoices ?? 0) > 0 && (
        <Panel title={`Habilidades de tu raza (${race.name}): elegí ${race.skillChoices}`}>
          <p className="mb-2 text-sm text-parchment-dim" aria-live="polite">Elegidas: {c.raceSkills.length} de {race.skillChoices}</p>
          <SkillPicker rules={rules} selected={c.raceSkills} max={race.skillChoices!} from={['*']}
            blocked={new Set([...granted, ...c.classSkills])} onChange={(ids) => update({ raceSkills: ids })} />
        </Panel>
      )}

      {cls && (cls.expertise ?? 0) > 0 && (
        <Panel title={<><Term id="pericia">Pericia</Term>: elegí {cls.expertise} habilidades</>}>
          <p className="mb-2 text-sm text-parchment-dim">Tu bonus por competencia se duplica en ellas. Tienen que ser habilidades en las que ya seas competente.</p>
          <SkillPicker rules={rules} selected={c.expertise} max={cls.expertise!} from={[...prof]}
            blocked={new Set()} onChange={(ids) => set({ expertise: ids })} />
        </Panel>
      )}

      {race?.featChoice && (
        <Panel title={<>Elegí una <Term id="dote">dote</Term></>}>
          <div role="radiogroup" aria-label="Dote" className="grid gap-2">
            {rules.feats.map((f) => {
              const ok = !f.prereq || total(f.prereq.ability) >= f.prereq.min
              return (
                <OptionCard key={f.id} selected={c.feat === f.id} disabled={!ok} onClick={() => set({ feat: f.id })}>
                  <span className="block p-3 pr-9">
                    <span className="block font-semibold">{f.name}</span>
                    {f.prereq && <span className={`text-xs ${ok ? 'text-parchment-dim' : 'text-blood'}`}>Requiere {abilityName(f.prereq.ability)} {f.prereq.min}+</span>}
                    <span className="mt-0.5 block text-sm text-parchment-dim"><RichText text={f.desc} /></span>
                  </span>
                </OptionCard>
              )
            })}
          </div>
        </Panel>
      )}
    </div>
  )
}

// ───── 7. Equipo ─────
function itemFilterOptions(items: Item[], filter: string) {
  const f = filter.replace('@', '')
  const melee = f.endsWith('-melee')
  const cat = melee ? f.replace('-melee', '') : f
  return items.filter((i) => i.kind === 'weapon' && i.cat === cat && (!melee || i.melee))
}

export function EquipmentStep({ rules, c, set }: StepProps) {
  const cls: ClassDef | undefined = rules.classes.find((k) => k.id === c.classId)
  const itemName = (ref: string) => {
    const [id, q] = ref.split('*')
    const n = rules.items.find((i) => i.id === id)?.name ?? id
    return q ? `${q} × ${n}` : n
  }
  if (!cls) return <Intro>Elegí primero tu clase para ver su equipo.</Intro>
  return (
    <div className="space-y-5">
      <Intro>Este es tu equipo de arranque. Elegí una opción en cada punto; el resto ya viene incluido.</Intro>
      {cls.equipment.map((ec) => {
        const chosen = ec.options.find((o) => o.id === c.equip[ec.id])
        return (
          <Panel key={ec.id} title={ec.prompt}>
            <div role="radiogroup" aria-label={ec.prompt} className="grid gap-2 sm:grid-cols-2">
              {ec.options.map((o) => (
                <OptionCard key={o.id} selected={c.equip[ec.id] === o.id}
                  onClick={() => set({
                    equip: { ...c.equip, [ec.id]: o.id },
                    weapons: omit(c.weapons, Object.keys(c.weapons).filter((k) => k.startsWith(ec.id + '/'))),
                  })}>
                  <span className="block p-3 pr-9 font-semibold">{o.label}</span>
                </OptionCard>
              ))}
            </div>
            {chosen?.items.map((ref, i) =>
              ref.startsWith('@') ? (
                <label key={i} className="mt-3 block">
                  <span className="mb-1 block text-sm font-semibold">Elegí el arma</span>
                  <select value={c.weapons[`${ec.id}/${i}`] ?? ''}
                    onChange={(e) => set({ weapons: { ...c.weapons, [`${ec.id}/${i}`]: e.target.value } })}
                    className="w-full rounded-lg border border-parchment/25 bg-ink px-2 py-2">
                    <option value="">— Elegí un arma —</option>
                    {itemFilterOptions(rules.items, ref).map((w) => (
                      <option key={w.id} value={w.id}>{w.name} ({w.dmg} {w.dmgType})</option>
                    ))}
                  </select>
                </label>
              ) : null,
            )}
          </Panel>
        )
      })}
      {cls.fixed.length > 0 && (
        <Panel title="Ya incluido">
          <p className="text-parchment-dim">{cls.fixed.map(itemName).join(', ')}</p>
        </Panel>
      )}
    </div>
  )
}
