import { useEffect, useMemo, useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { api, ApiError, portraitUrl, type Choices, type Problem, type Ruleset, type Sheet } from '../../lib/api'
import { modStyle, signed, withDefaults } from '../../lib/rules'
import { ChoiceBlocks } from '../../components/ChoiceBlocks'
import { SheetView } from '../../components/SheetView'
import { ABILITIES } from '../../lib/api'
import {
  AbilitiesStep, BackgroundStep, ClassStep, EquipmentStep, NameStep, RaceStep, SkillsStep, type StepProps,
} from './steps'
import { normalize } from './helpers'
import { LookStep, StoryStep } from './storySteps'
import { SpellsStep } from './spellSteps'

const STEPS = [
  { id: 'name', label: 'Nombre' },
  { id: 'race', label: 'Raza' },
  { id: 'class', label: 'Clase' },
  { id: 'abilities', label: 'Atributos' },
  { id: 'background', label: 'Trasfondo' },
  { id: 'skills', label: 'Competencias' },
  { id: 'equipment', label: 'Equipo' },
  { id: 'spells', label: 'Hechizos' },
  { id: 'look', label: 'Apariencia' },
  { id: 'story', label: 'Historia' },
  { id: 'review', label: 'Revisión' },
] as const

/** Índice del último paso (la revisión): al editar un personaje ya creado se empieza ahí. */
export const REVIEW_STEP = STEPS.length - 1

interface Draft { c: Choices; step: number; pool: number[] }

export function loadDraft(key: string): Draft | null {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const d = JSON.parse(raw) as Draft
    return { c: withDefaults(d.c), step: Math.min(Math.max(d.step | 0, 0), STEPS.length - 1), pool: d.pool ?? [] }
  } catch {
    return null
  }
}

function MiniSheet({ sheet, portraitSrc }: { sheet?: Sheet; portraitSrc?: string }) {
  if (!sheet) return null
  return (
    <div className="rounded-xl border border-parchment/15 bg-ink-2 p-4">
      <div className="flex items-center gap-3">
        {portraitSrc && <img src={portraitSrc} alt="" className="h-14 w-12 shrink-0 rounded-lg object-cover" />}
        <p className="font-display text-2xl font-semibold">{sheet.name || 'Tu personaje'}</p>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center sm:grid-cols-6 lg:grid-cols-3 xl:grid-cols-6">
        {ABILITIES.map((a) => (
          <div key={a.key} className="rounded-lg bg-ink px-1 py-2">
            <div className="text-xs font-semibold tracking-wide text-parchment-dim">{a.short}</div>
            <div className="font-display text-3xl font-semibold leading-tight" style={modStyle(sheet.abilities[a.key].mod)}>{signed(sheet.abilities[a.key].mod)}</div>
            <div className="text-sm text-parchment-dim">{sheet.abilities[a.key].total}</div>
          </div>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg bg-ink py-2"><div className="text-xs uppercase text-parchment-dim">CA</div><div className="font-display text-3xl">{sheet.ac}</div></div>
        <div className="rounded-lg bg-ink py-2"><div className="text-xs uppercase text-parchment-dim">PG</div><div className="font-display text-3xl">{sheet.hp || '—'}</div></div>
        <div className="rounded-lg bg-ink py-2"><div className="text-xs uppercase text-parchment-dim">Vel.</div><div className="font-display text-3xl">{sheet.speed || '—'}</div></div>
      </div>
    </div>
  )
}

interface Props {
  rules: Ruleset
  initial: Draft
  /** Si hay id, se edita ese personaje; si no, se crea uno nuevo. */
  characterId?: number
  draftKey?: string
  /** Versión del retrato ya guardado (al editar), si tiene. */
  savedPortrait?: string
}

export function Wizard({ rules, initial, characterId, draftKey, savedPortrait }: Props) {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [c, setC] = useState(initial.c)
  const [step, setStep] = useState(initial.step)
  const [pool, setPool] = useState(initial.pool)
  const [debounced, setDebounced] = useState(c)
  const [error, setError] = useState('')
  // El retrato se sube después de guardar: mientras tanto solo existe en el navegador.
  const [portrait, setPortrait] = useState<File | null>(null)
  const [dropPortrait, setDropPortrait] = useState(false)
  const [preview_, setPreviewUrl] = useState<string>()
  useEffect(() => {
    if (!portrait) return setPreviewUrl(undefined)
    const u = URL.createObjectURL(portrait)
    setPreviewUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [portrait])
  const portraitSrc = preview_ ?? (savedPortrait && !dropPortrait && characterId ? portraitUrl(characterId, savedPortrait) : undefined)
  function onPortrait(f: File | null) {
    setPortrait(f)
    setDropPortrait(f === null)
  }

  // El borrador se guarda solo: si se cierra la pestaña no se pierde nada.
  useEffect(() => {
    if (draftKey) localStorage.setItem(draftKey, JSON.stringify({ c, step, pool } satisfies Draft))
  }, [c, step, pool, draftKey])
  useEffect(() => {
    const t = setTimeout(() => setDebounced(c), 250)
    return () => clearTimeout(t)
  }, [c])

  const preview = useQuery({
    queryKey: ['preview', debounced, characterId],
    queryFn: () => api.previewCharacter(debounced, characterId),
    placeholderData: keepPreviousData,
  })
  const settled = debounced === c && !preview.isFetching
  const problems: Problem[] = preview.data?.problems ?? []

  // La historia se mezcla campo a campo: así dos cambios seguidos no se pisan.
  const set = (patch: Partial<StepProps['c']>) =>
    setC((prev) => normalize(rules, { ...prev, ...patch, story: { ...prev.story, ...patch.story }, spells: { ...prev.spells, ...patch.spells } }))

  // Primer paso con problemas: no se puede saltar más allá.
  const stepIndex = (id: string) => STEPS.findIndex((s) => s.id === id)
  const blockedAt = useMemo(() => {
    const idx = problems.map((p) => stepIndex(p.step)).filter((i) => i >= 0)
    return idx.length ? Math.min(...idx) : STEPS.length - 1
  }, [problems])
  const stepProblems = problems.filter((p) => p.step === STEPS[step]!.id)
  const canNext = settled && stepProblems.length === 0
  const isReview = step === STEPS.length - 1

  const save = useMutation({
    mutationFn: async () => {
      const ch = await (characterId ? api.updateCharacter(characterId, c) : api.createCharacter(c))
      let notice = ''
      try {
        if (portrait) await api.uploadPortrait(ch.id, portrait)
        else if (dropPortrait && savedPortrait) await api.deletePortrait(ch.id)
      } catch (e) {
        notice = `Tu personaje se guardó, pero el retrato no: ${e instanceof ApiError ? e.message : 'error de red'}. Podés volver a subirlo desde Editar.`
      }
      return { ch, notice }
    },
    onSuccess: ({ ch, notice }) => {
      if (draftKey) localStorage.removeItem(draftKey)
      qc.invalidateQueries({ queryKey: ['characters'] })
      qc.invalidateQueries({ queryKey: ['character', ch.id] })
      navigate(`/personajes/${ch.id}`, { replace: true, state: notice ? { notice } : undefined })
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'No se pudo guardar'),
  })

  const common: StepProps = { rules, c, set }
  const stepNode = [
    <NameStep key="name" {...common} />,
    <RaceStep key="race" {...common} />,
    <ClassStep key="class" {...common} />,
    <AbilitiesStep key="abilities" {...common} pool={pool} setPool={setPool} />,
    <BackgroundStep key="background" {...common} />,
    <SkillsStep key="skills" {...common} />,
    <EquipmentStep key="equipment" {...common} />,
    <SpellsStep key="spells" {...common} />,
    <LookStep key="look" {...common} portraitSrc={portraitSrc} onPortrait={onPortrait} />,
    <StoryStep key="story" {...common} />,
    <ReviewStep key="review" sheet={preview.data?.sheet} bio={c.story} portraitSrc={portraitSrc} problems={problems} goTo={setStep} />,
  ][step]

  function go(i: number) {
    window.scrollTo({ top: 0 })
    setStep(i)
  }

  return (
    <div className={`mx-auto grid gap-6 px-4 py-5 ${isReview ? 'max-w-5xl' : 'max-w-[1900px] lg:grid-cols-[minmax(0,1fr)_440px] xl:grid-cols-[minmax(0,1.15fr)_minmax(520px,1fr)] xl:gap-8 xl:px-8 2xl:grid-cols-[minmax(0,1.2fr)_minmax(600px,1fr)]'}`}>
      <div className="min-w-0">
        <nav aria-label="Pasos" className="mb-5">
          <ol className="flex gap-1 overflow-x-auto pb-1">
            {STEPS.map((s, i) => {
              const reachable = i <= blockedAt && settled
              return (
                <li key={s.id} className="flex-1">
                  <button type="button" disabled={!reachable && i !== step} onClick={() => go(i)}
                    aria-current={i === step ? 'step' : undefined}
                    className={`w-full whitespace-nowrap rounded-lg border px-2 py-1.5 text-xs font-semibold sm:text-sm ${
                      i === step ? 'border-ember bg-ember text-ink' : reachable ? 'border-parchment/30 hover:border-ember' : 'border-parchment/10 text-parchment-dim opacity-60'}`}>
                    <span className="mr-1 opacity-70">{i + 1}.</span>{s.label}
                  </button>
                </li>
              )
            })}
          </ol>
        </nav>

        <div className={`mb-4 space-y-2 lg:hidden ${isReview ? 'hidden' : ''}`}><MiniSheet sheet={preview.data?.sheet} portraitSrc={portraitSrc} /><ChoiceBlocks rules={rules} c={c} sheet={preview.data?.sheet} step={STEPS[step]!.id} /></div>

        <h1 className="mb-3 font-display text-2xl font-extrabold">{STEPS[step]!.label === 'Revisión' ? 'Revisá tu personaje' : `Paso ${step + 1}: ${STEPS[step]!.label}`}</h1>
        {stepNode}

        {stepProblems.length > 0 && !isReview && (
          <ul className="mt-4 space-y-1 text-sm text-parchment-dim" aria-live="polite">
            <li className="font-semibold">Para seguir te falta:</li>
            {stepProblems.map((p, i) => <li key={i}>• {p.msg}</li>)}
          </ul>
        )}

        <div className="mt-6 flex items-center justify-between gap-3 border-t border-parchment/10 pt-4">
          {step > 0 ? (
            <button type="button" onClick={() => go(step - 1)} className="rounded-lg border border-parchment/30 px-4 py-2 hover:border-ember">← Atrás</button>
          ) : <Link to="/home" className="rounded-lg border border-parchment/30 px-4 py-2 hover:border-ember">Cancelar</Link>}
          {!isReview ? (
            <button type="button" disabled={!canNext} onClick={() => go(step + 1)}
              className="rounded-lg bg-ember px-5 py-2 font-bold text-ink hover:bg-ember-hot disabled:opacity-40">Siguiente →</button>
          ) : (
            <button type="button" disabled={problems.length > 0 || !settled || save.isPending} onClick={() => { setError(''); save.mutate() }}
              className="rounded-lg bg-ember px-5 py-2 font-bold text-ink hover:bg-ember-hot disabled:opacity-40">
              {save.isPending ? 'Guardando…' : characterId ? 'Guardar cambios' : 'Crear personaje'}
            </button>
          )}
        </div>
        {error && <p role="alert" className="mt-3 text-blood">{error}</p>}
      </div>

      <aside className={isReview ? 'hidden' : 'hidden lg:block'}>
        <div className="sticky top-4 max-h-[calc(100vh-2rem)] space-y-3 overflow-y-auto pr-1">
          <p className="font-display text-sm uppercase tracking-widest text-parchment-dim">Tu hoja hasta ahora</p>
          <MiniSheet sheet={preview.data?.sheet} portraitSrc={portraitSrc} />
          <ChoiceBlocks rules={rules} c={c} sheet={preview.data?.sheet} step={STEPS[step]!.id} />
        </div>
      </aside>
    </div>
  )
}

function ReviewStep({ sheet, bio, portraitSrc, problems, goTo }: { sheet?: Sheet; bio: Choices['story']; portraitSrc?: string; problems: Problem[]; goTo: (i: number) => void }) {
  return (
    <div>
      {problems.length > 0 && (
        <div className="mb-4 rounded-lg border border-blood/60 bg-blood/10 p-3">
          <p className="font-semibold">Todavía falta resolver:</p>
          <ul className="mt-1 space-y-1 text-sm">
            {problems.map((p, i) => (
              <li key={i}>
                • {p.msg}{' '}
                <button type="button" className="underline" onClick={() => goTo(STEPS.findIndex((s) => s.id === p.step))}>Ir al paso</button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {sheet && <SheetView sheet={sheet} bio={bio} portraitSrc={portraitSrc} />}
    </div>
  )
}
