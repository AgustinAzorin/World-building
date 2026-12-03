import { ABILITIES, type AbilityKey, type Bio, type Sheet, type SpellcastingOut, type SpellOut } from '../lib/api'
import { modStyle, signed } from '../lib/rules'
import { RichText, Term } from './glossary/Glossary'
import { SpellDetails, SpellMeta } from './SpellView'
import { Chip, Panel } from './ui'

export const ABILITY_TERM: Record<AbilityKey, string> = {
  str: 'fuerza', dex: 'destreza', con: 'constitucion', int: 'inteligencia', wis: 'sabiduria', cha: 'carisma',
}

function Stat({ label, value, sub }: { label: React.ReactNode; value: React.ReactNode; sub?: string }) {
  return (
    <div className="rounded-xl border border-parchment/15 bg-ink-2 px-3 py-2 text-center">
      <div className="text-xs uppercase tracking-wider text-parchment-dim">{label}</div>
      <div className="font-display text-3xl font-semibold">{value}</div>
      {sub && <div className="text-xs text-parchment-dim">{sub}</div>}
    </div>
  )
}

function Text({ label, value }: { label: string; value: string }) {
  if (!value.trim()) return null
  return (
    <div>
      <dt className="text-xs uppercase tracking-wider text-parchment-dim">{label}</dt>
      <dd className="whitespace-pre-wrap break-words">{value}</dd>
    </div>
  )
}

function SpellRow({ s }: { s: SpellOut }) {
  return (
    <li className="rounded-lg border border-parchment/10 bg-ink px-3 py-2">
      <details>
        <summary className="flex cursor-pointer flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-semibold">{s.name}</span>
          {s.level === 1 && (s.prepared ? <Chip tone="good">{s.always ? 'Siempre preparado' : 'Preparado'}</Chip> : <Chip>En el libro</Chip>)}
          {s.source && <span className="text-xs text-parchment-dim">({s.source})</span>}
        </summary>
        <div className="mt-2 space-y-1.5"><SpellMeta s={s} /><SpellDetails s={s} /></div>
      </details>
    </li>
  )
}

/** Trucos y hechizos con los números de lanzamiento (CD, ataque y espacios). */
function SpellsPanel({ sc }: { sc: SpellcastingOut }) {
  return (
    <Panel title={<Term id="hechizo">Hechizos</Term>}>
      <div className="mb-3 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
        <Stat label={<Term id="lanzamiento-conjuros">Atributo</Term>} value={ABILITIES.find((a) => a.key === sc.ability)?.short ?? sc.ability} sub={sc.abilityName} />
        <Stat label={<Term id="cd-conjuros">CD de conjuros</Term>} value={sc.dc} />
        <Stat label={<Term id="ataque-hechizo">Ataque</Term>} value={signed(sc.attack)} />
        {sc.slots > 0 && <Stat label={<Term id="espacio-conjuro">{sc.pact ? 'Espacios de pacto' : 'Espacios de conjuro'}</Term>} value={sc.slots} sub="de nivel 1" />}
      </div>
      {sc.cantrips.length > 0 && (
        <div className="mb-3">
          <h4 className="mb-1 text-xs uppercase tracking-wider text-parchment-dim"><Term id="truco">Trucos</Term></h4>
          <ul className="grid gap-1.5 lg:grid-cols-2">{sc.cantrips.map((s) => <SpellRow key={s.id} s={s} />)}</ul>
        </div>
      )}
      {sc.spells.length > 0 && (
        <div>
          <h4 className="mb-1 text-xs uppercase tracking-wider text-parchment-dim">
            Nivel 1{sc.mode === 'book' ? ' (libro de conjuros)' : ''}{sc.prepareMax ? ' · preparás ' + sc.prepareMax : ''}
          </h4>
          <ul className="grid gap-1.5 lg:grid-cols-2">{sc.spells.map((s) => <SpellRow key={s.id} s={s} />)}</ul>
        </div>
      )}
    </Panel>
  )
}

/** Apariencia, personalidad e historia: texto libre del jugador (React lo escapa; no se interpreta como HTML). */
function BioPanels({ bio, alignment }: { bio: Bio; alignment?: string }) {
  const look = [['Edad', bio.age && `${bio.age} años`], ['Altura', bio.height && `${bio.height} cm`], ['Peso', bio.weight && `${bio.weight} kg`], ['Ojos', bio.eyes], ['Pelo', bio.hair], ['Piel', bio.skin], ['Complexión', bio.build]]
    .filter(([, v]) => v?.trim())
  const hasLook = look.length > 0 || bio.features.trim()
  const hasPersonality = alignment || [bio.traits, bio.ideal, bio.bond, bio.flaw].some((v) => v.trim())
  const hasStory = [bio.motive, bio.backstory, bio.allies].some((v) => v.trim())
  if (!hasLook && !hasPersonality && !hasStory) return null
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {hasLook && (
        <Panel title="Apariencia">
          <dl className="space-y-2 text-sm">
            {look.length > 0 && (
              <div className="grid grid-cols-2 gap-x-4 gap-y-1">
                {look.map(([k, v]) => <div key={k}><dt className="inline text-parchment-dim">{k}: </dt><dd className="inline">{v}</dd></div>)}
              </div>
            )}
            <Text label="Rasgos distintivos" value={bio.features} />
          </dl>
        </Panel>
      )}
      {hasPersonality && (
        <Panel title="Personalidad">
          <dl className="space-y-2 text-sm">
            {alignment && <div><dt className="text-xs uppercase tracking-wider text-parchment-dim"><Term id="alineamiento">Alineamiento</Term></dt><dd>{alignment}</dd></div>}
            <Text label="Rasgos" value={bio.traits} />
            <Text label="Ideal" value={bio.ideal} />
            <Text label="Vínculo" value={bio.bond} />
            <Text label="Defecto" value={bio.flaw} />
          </dl>
        </Panel>
      )}
      {hasStory && (
        <Panel title="Historia" className="md:col-span-2">
          <dl className="space-y-3 text-sm">
            <Text label="Por qué se volvió aventurero" value={bio.motive} />
            <Text label="Su historia" value={bio.backstory} />
            <Text label="Aliados y organizaciones" value={bio.allies} />
          </dl>
        </Panel>
      )}
    </div>
  )
}

/** La hoja del personaje: parte 1 (lo que influye en la aventura) y, si hay, apariencia e historia. */
export function SheetView({ sheet, bio, portraitSrc }: { sheet: Sheet; bio?: Bio; portraitSrc?: string }) {
  const hasAttacks = sheet.attacks.length > 0
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        {portraitSrc && <img src={portraitSrc} alt={`Retrato de ${sheet.name}`} className="h-36 w-28 shrink-0 rounded-xl border border-parchment/20 object-cover" />}
        <div>
          <h2 className="font-display text-3xl font-extrabold">{sheet.name || 'Sin nombre'}</h2>
          <p className="text-parchment-dim">
            {[sheet.race, sheet.class, sheet.background].filter(Boolean).join(' · ') || 'Todavía sin elegir'} · Nivel {sheet.level}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {ABILITIES.map((a) => {
          const v = sheet.abilities[a.key]
          return (
            <div key={a.key} className="rounded-xl border border-parchment/15 bg-ink-2 px-2 py-2 text-center">
              <div className="text-xs uppercase tracking-wider text-parchment-dim"><Term id={ABILITY_TERM[a.key]}>{a.name}</Term></div>
              <div className="font-display text-3xl font-semibold" style={modStyle(v.mod)}>{signed(v.mod)}</div>
              <div className="mx-auto mt-0.5 w-fit rounded-full border border-parchment/25 px-2 text-sm">{v.total}</div>
            </div>
          )
        })}
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label={<Term id="ca">Clase de Armadura</Term>} value={sheet.ac} sub={sheet.acNote} />
        <Stat label={<Term id="pg">Puntos de golpe</Term>} value={sheet.hp} sub={`Dado de golpe ${sheet.hitDie}`} />
        <Stat label={<Term id="velocidad">Velocidad</Term>} value={`${sheet.speed} pies`} />
        <Stat label={<Term id="iniciativa">Iniciativa</Term>} value={signed(sheet.initiative)} />
        <Stat label={<Term id="bonificador-competencia">Competencia</Term>} value={signed(sheet.profBonus)} />
        <Stat label="Percepción pasiva" value={sheet.passivePerception} />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Panel title={<Term id="salvacion">Tiradas de salvación</Term>}>
          <ul className="grid grid-cols-2 gap-x-4 gap-y-1">
            {ABILITIES.map((a) => {
              const s = sheet.saves[a.key]
              return (
                <li key={a.key} className="flex items-center gap-2">
                  <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full border ${s.prof ? 'border-ember bg-ember' : 'border-parchment/40'}`} />
                  <span className="w-8 font-semibold" style={modStyle(s.bonus)}>{signed(s.bonus)}</span>
                  <span className={s.prof ? '' : 'text-parchment-dim'}>{a.name}</span>
                </li>
              )
            })}
          </ul>
        </Panel>
        <Panel title={<Term id="habilidad">Habilidades</Term>}>
          <ul className="grid grid-cols-1 gap-y-0.5 sm:grid-cols-2 sm:gap-x-4">
            {sheet.skills.map((s) => (
              <li key={s.id} className="flex items-center gap-2 text-sm">
                <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full border ${s.prof ? 'border-ember bg-ember' : 'border-parchment/40'}`} />
                <span className="w-8 font-semibold" style={modStyle(s.bonus)}>{signed(s.bonus)}</span>
                <span className={s.prof ? '' : 'text-parchment-dim'}>
                  {s.name}{s.expertise && <span className="ml-1 text-xs text-ember-hot">(pericia)</span>}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      {hasAttacks && (
        <Panel title="Ataques y armas">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[420px] text-left text-sm">
              <thead className="text-xs uppercase text-parchment-dim">
                <tr><th className="py-1 pr-2">Arma</th><th className="pr-2">Ataque</th><th className="pr-2">Daño</th><th>Propiedades</th></tr>
              </thead>
              <tbody>
                {sheet.attacks.map((a) => (
                  <tr key={a.name} className="border-t border-parchment/10 align-top">
                    <td className="py-1.5 pr-2 font-semibold">{a.name}</td>
                    <td className="pr-2"><span className="font-semibold" style={modStyle(a.bonus)}>{signed(a.bonus)}</span>{!a.prof && <span className="ml-1 text-xs text-blood">(sin competencia)</span>}</td>
                    <td className="pr-2">{a.damage}</td>
                    <td className="text-parchment-dim"><RichText text={a.props.join(', ') || '—'} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {sheet.spellcasting && <SpellsPanel sc={sheet.spellcasting} />}

      <Panel title="Rasgos y capacidades">
        <ul className="space-y-2">
          {sheet.features.map((f, i) => (
            <li key={i}>
              <span className="font-semibold">{f.name}. </span>
              <span className="text-parchment-dim"><RichText text={f.desc} /></span>
            </li>
          ))}
        </ul>
      </Panel>

      <div className="grid gap-4 md:grid-cols-2">
        <Panel title="Competencias e idiomas">
          <dl className="space-y-1 text-sm">
            {[['Armaduras', sheet.armorProf], ['Armas', sheet.weaponProf], ['Herramientas', sheet.toolProf], ['Idiomas', sheet.languages]].map(([k, v]) =>
              v ? (
                <div key={k}><dt className="inline font-semibold">{k}: </dt><dd className="inline text-parchment-dim"><RichText text={v} /></dd></div>
              ) : null,
            )}
          </dl>
        </Panel>
        <Panel title="Equipo">
          <ul className="space-y-0.5 text-sm">
            {sheet.items.map((i) => (
              <li key={i.id}>
                {i.qty > 1 && <span className="font-semibold">{i.qty} × </span>}{i.name}
                {i.desc && <span className="text-parchment-dim"> — {i.desc}</span>}
              </li>
            ))}
          </ul>
          {(sheet.backgroundGear || sheet.gold > 0) && (
            <p className="mt-2 border-t border-parchment/10 pt-2 text-sm text-parchment-dim">
              Del trasfondo: {sheet.backgroundGear}{sheet.gold > 0 && <> · <strong className="text-parchment">{sheet.gold} po</strong> en la bolsa</>}
            </p>
          )}
        </Panel>
      </div>

      {bio && <BioPanels bio={bio} alignment={sheet.alignment} />}
    </div>
  )
}
