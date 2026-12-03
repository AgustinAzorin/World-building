import { useRef, useState } from 'react'
import type { Bio, Ruleset } from '../../lib/api'
import { RichText } from '../../components/glossary/Glossary'
import { OptionCard, Panel } from '../../components/ui'
import type { StepProps } from './steps'

const Intro = ({ children }: { children: React.ReactNode }) => (
  <p className="mb-4 rounded-lg border-l-4 border-ember bg-ink-2 px-4 py-3 text-parchment-dim">{children}</p>
)

const inputCls = 'w-full rounded-lg border border-parchment/25 bg-ink px-3 py-2 outline-none focus:border-ember'

export const PORTRAIT_TYPES = ['image/png', 'image/jpeg', 'image/webp']
export const PORTRAIT_MAX = 2 << 20

const roll = (n: number) => Math.floor(Math.random() * n)

/** Cambia solo los campos indicados de la historia (el asistente mezcla el parche con el estado más reciente). */
function setStory(set: StepProps['set']) {
  return (patch: Partial<Bio>) => set({ story: patch as Bio })
}

/**
 * Tabla de ejemplos: se puede tirar un dado o elegir una fila; el resultado se vuelca en el campo,
 * que siempre se puede editar o escribir de cero.
 */
function TablePicker({ options, label, onPick }: { options: string[]; label: string; onPick: (text: string) => void }) {
  const [last, setLast] = useState<number | null>(null)
  const [open, setOpen] = useState(false)
  const die = `d${options.length}`
  function pick(i: number) {
    setLast(i)
    onPick(options[i]!)
  }
  return (
    <div className="mt-1.5">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button type="button" onClick={() => pick(roll(options.length))}
          className="rounded-lg border border-ember/60 px-2.5 py-1 font-semibold text-ember-hot hover:bg-ember/10">
          🎲 Tirar {die}
        </button>
        <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}
          className="rounded-lg border border-parchment/25 px-2.5 py-1 hover:border-parchment/50">
          {open ? 'Ocultar' : 'Ver'} tabla de {label}
        </button>
        {last !== null && <span className="text-parchment-dim">Salió el {last + 1}</span>}
      </div>
      {open && (
        <ol className="mt-2 grid gap-1 sm:grid-cols-2">
          {options.map((o, i) => (
            <li key={i}>
              <button type="button" onClick={() => pick(i)}
                className={`flex w-full gap-2 rounded-lg border px-2.5 py-1.5 text-left text-sm hover:border-ember ${last === i ? 'border-ember bg-ink-3' : 'border-parchment/15 bg-ink-2'}`}>
                <span className="font-display text-ember">{i + 1}</span><span>{o}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

function Field({ label, value, onChange, max, placeholder, className = '' }: {
  label: string; value: string; onChange: (v: string) => void; max: number; placeholder?: string; className?: string
}) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-sm font-semibold">{label}</span>
      <input value={value} maxLength={max} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className={inputCls} />
    </label>
  )
}

/** Solo números: lo que no sea un dígito se descarta al escribir o pegar. */
function NumField({ label, unit, value, onChange, max, placeholder }: {
  label: string; unit: string; value: string; onChange: (v: string) => void; max: number; placeholder?: string
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-semibold">{label}</span>
      <span className="flex items-center gap-2">
        <input value={value} inputMode="numeric" pattern="[0-9]*" maxLength={max} placeholder={placeholder}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, max))} className={inputCls} />
        <span className="text-sm text-parchment-dim">{unit}</span>
      </span>
    </label>
  )
}

function Area({ label, hint, value, onChange, max, rows = 3, children }: {
  label: string; hint?: string; value: string; onChange: (v: string) => void; max: number; rows?: number; children?: React.ReactNode
}) {
  return (
    <div className="block">
      <label>
        <span className="mb-1 flex items-baseline justify-between gap-2">
          <span className="font-semibold">{label}</span>
          <span className="text-xs text-parchment-dim">{value.length}/{max}</span>
        </span>
        {hint && <span className="mb-1 block text-sm text-parchment-dim">{hint}</span>}
        <textarea value={value} rows={rows} maxLength={max} onChange={(e) => onChange(e.target.value)} className={`${inputCls} resize-y`} />
      </label>
      {children}
    </div>
  )
}

// ───── Apariencia y retrato ─────
interface LookProps extends StepProps {
  /** Retrato actual (ya guardado o recién elegido) para la vista previa. */
  portraitSrc?: string
  onPortrait: (file: File | null) => void
}

export function LookStep({ rules, c, set, portraitSrc, onPortrait }: LookProps) {
  const s = c.story
  const up = setStory(set)
  const look = rules.story.look
  const [err, setErr] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  function choose(f: File | undefined) {
    setErr('')
    if (!f) return
    if (!PORTRAIT_TYPES.includes(f.type)) return setErr('Subí una imagen PNG, JPG o WebP.')
    if (f.size > PORTRAIT_MAX) return setErr('La imagen pesa más de 2 MB.')
    onPortrait(f)
  }

  const tables: { key: 'eyes' | 'hair' | 'skin' | 'build' | 'features'; label: string; wide?: boolean }[] = [
    { key: 'eyes', label: 'Ojos' }, { key: 'hair', label: 'Pelo' }, { key: 'skin', label: 'Piel' },
    { key: 'build', label: 'Complexión' }, { key: 'features', label: 'Rasgo distintivo', wide: true },
  ]

  return (
    <div>
      <Intro>
        Cómo se ve tu personaje y cómo lo vas a reconocer en la mesa. Todo es opcional: podés escribir lo que quieras,
        tirar dados en las tablas de ejemplo o dejarlo para más adelante.
      </Intro>

      <Panel title="Retrato" className="mb-4">
        <div className="flex flex-wrap items-center gap-4">
          <div className="grid h-40 w-32 shrink-0 place-items-center overflow-hidden rounded-xl border-2 border-dashed border-parchment/25 bg-ink">
            {portraitSrc
              ? <img src={portraitSrc} alt="Retrato de tu personaje" className="h-full w-full object-cover" />
              : <span className="px-2 text-center text-sm text-parchment-dim">Sin retrato</span>}
          </div>
          <div className="min-w-0 flex-1 space-y-2 text-sm">
            <p className="text-parchment-dim">Una imagen tuya (dibujo, arte que te guste, lo que quieras). PNG, JPG o WebP de hasta 2 MB. Se guarda cuando creás o guardás el personaje.</p>
            <input ref={fileRef} type="file" accept={PORTRAIT_TYPES.join(',')} className="sr-only" aria-label="Elegir retrato"
              onChange={(e) => { choose(e.target.files?.[0]); e.target.value = '' }} />
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => fileRef.current?.click()}
                className="rounded-lg bg-ember px-3 py-1.5 font-semibold text-ink hover:bg-ember-hot">{portraitSrc ? 'Cambiar imagen' : 'Subir imagen'}</button>
              {portraitSrc && <button type="button" onClick={() => { setErr(''); onPortrait(null) }}
                className="rounded-lg border border-parchment/30 px-3 py-1.5 hover:border-blood hover:text-blood">Quitar</button>}
            </div>
            {err && <p role="alert" className="text-blood">{err}</p>}
          </div>
        </div>
      </Panel>

      <Panel title="Aspecto">
        <div className="grid gap-3 sm:grid-cols-3">
          <NumField label="Edad" unit="años" value={s.age} max={4} onChange={(v) => up({ age: v })} placeholder="27" />
          <NumField label="Altura" unit="cm" value={s.height} max={4} onChange={(v) => up({ height: v })} placeholder="175" />
          <NumField label="Peso" unit="kg" value={s.weight} max={4} onChange={(v) => up({ weight: v })} placeholder="70" />
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {tables.map((t) => (
            <div key={t.key} className={t.wide ? 'sm:col-span-2' : ''}>
              {t.wide
                ? <Area label={t.label} value={s[t.key]} max={300} rows={2} onChange={(v) => up({ [t.key]: v })} />
                : <Field label={t.label} value={s[t.key]} max={60} onChange={(v) => up({ [t.key]: v })} />}
              <TablePicker label={t.label.toLowerCase()} options={look[t.key]} onPick={(text) => up({ [t.key]: text })} />
            </div>
          ))}
        </div>
      </Panel>
    </div>
  )
}

// ───── Personalidad e historia ─────
function personalityFor(rules: Ruleset, bgId: string) {
  return rules.story.personality[bgId]
}

/** Los rasgos de personalidad son dos, uno por línea: tirar o elegir agrega uno y se queda con los dos últimos. */
function addTrait(current: string, text: string) {
  const lines = current.split('\n').map((l) => l.trim()).filter(Boolean)
  if (lines.includes(text)) return current
  return [...lines, text].slice(-2).join('\n')
}

export function StoryStep({ rules, c, set }: StepProps) {
  const s = c.story
  const up = setStory(set)
  const bg = rules.backgrounds.find((b) => b.id === c.backgroundId)
  const table = personalityFor(rules, c.backgroundId)

  return (
    <div>
      <Intro>
        Quién es tu personaje por dentro y de dónde viene. {bg ? <>Las tablas son las de su trasfondo (<b>{bg.name}</b>): sirven de inspiración, y siempre podés cambiar el texto o escribir lo tuyo.</> : 'Elegí un trasfondo para ver tablas de ejemplo.'} Todo es opcional.
      </Intro>

      <Panel title={<RichText text="Alineamiento" />} className="mb-4">
        <p className="mb-3 text-sm text-parchment-dim">Es una guía para interpretar a tu personaje, no una regla rígida. Podés dejarlo sin elegir.</p>
        <div role="radiogroup" aria-label="Alineamiento" className="grid gap-2 sm:grid-cols-3">
          {rules.story.alignments.map((a) => (
            <OptionCard key={a.id} selected={s.alignment === a.id} onClick={() => up({ alignment: s.alignment === a.id ? '' : a.id })}>
              <span className="block p-2.5 pr-9">
                <span className="block font-semibold">{a.name}</span>
                <span className="mt-0.5 block text-xs text-parchment-dim">{a.desc}</span>
              </span>
            </OptionCard>
          ))}
        </div>
      </Panel>

      <Panel title="Personalidad" className="mb-4">
        <div className="space-y-5">
          <Area label="Rasgos de personalidad" hint="Dos rasgos que se noten enseguida (uno por línea)." value={s.traits} max={400} rows={3} onChange={(v) => up({ traits: v })}>
            {table && <TablePicker label="rasgos" options={table.traits} onPick={(t) => up({ traits: addTrait(s.traits, t) })} />}
          </Area>
          <Area label="Ideal" hint="Lo que más valora o en lo que cree." value={s.ideal} max={300} rows={2} onChange={(v) => up({ ideal: v })}>
            {table && <TablePicker label="ideales" options={table.ideals} onPick={(t) => up({ ideal: t })} />}
          </Area>
          <Area label="Vínculo" hint="Una persona, lugar u objeto que le importa mucho." value={s.bond} max={300} rows={2} onChange={(v) => up({ bond: v })}>
            {table && <TablePicker label="vínculos" options={table.bonds} onPick={(t) => up({ bond: t })} />}
          </Area>
          <Area label="Defecto" hint="Una debilidad que le trae problemas (¡es lo que hace divertido interpretarlo!)." value={s.flaw} max={300} rows={2} onChange={(v) => up({ flaw: v })}>
            {table && <TablePicker label="defectos" options={table.flaws} onPick={(t) => up({ flaw: t })} />}
          </Area>
        </div>
      </Panel>

      <Panel title="Historia">
        <div className="space-y-5">
          <Area label="¿Por qué se volvió aventurero?" value={s.motive} max={300} rows={2} onChange={(v) => up({ motive: v })}>
            <TablePicker label="motivaciones" options={rules.story.motives} onPick={(t) => up({ motive: t })} />
          </Area>
          <Area label="Su historia" hint="¿Dónde creció? ¿Qué le pasó? No hace falta que sea larga: unas líneas alcanzan." value={s.backstory} max={3000} rows={7} onChange={(v) => up({ backstory: v })} />
          <Area label="Aliados y organizaciones" hint="Familia, maestros, gremios, rivales… lo que quieras que el DM tenga en cuenta." value={s.allies} max={600} rows={3} onChange={(v) => up({ allies: v })} />
        </div>
      </Panel>
    </div>
  )
}
