import { useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { useEffect } from 'react'
import { api, ApiError, type ArtKind } from '../lib/api'
import { ART_KEY, findArt, useArt, useRules } from '../lib/rules'
import { useMe } from '../lib/useMe'
import { ArtImage } from '../components/ArtImage'
import { GuestGate, Shell } from './Shell'

const TABS: { kind: ArtKind; label: string }[] = [
  { kind: 'race', label: 'Razas' },
  { kind: 'class', label: 'Clases' },
  { kind: 'background', label: 'Trasfondos' },
]
const MAX_BYTES = 2 * 1024 * 1024

function ArtCard({ kind, id, name }: { kind: ArtKind; id: string; name: string }) {
  const qc = useQueryClient()
  const art = findArt(useArt().data, kind, id)
  const input = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')
  const refresh = () => qc.invalidateQueries({ queryKey: ART_KEY })
  const upload = useMutation({
    mutationFn: (f: File) => api.uploadArt(kind, id, f),
    onSuccess: () => { setError(''); refresh() },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'No se pudo subir'),
  })
  const remove = useMutation({ mutationFn: () => api.deleteArt(kind, id), onSuccess: refresh })

  function onFile(f?: File) {
    if (!f) return
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) return setError('Usá una imagen PNG, JPG o WebP')
    if (f.size > MAX_BYTES) return setError('Pesa más de 2 MB: achicala un poco')
    upload.mutate(f)
  }

  return (
    <li className="overflow-hidden rounded-xl border border-parchment/15 bg-ink-2">
      <ArtImage kind={kind} refId={id} name={name} className="h-36 w-full" />
      <div className="p-3">
        <p className="font-display font-semibold">{name}</p>
        <div className="mt-2 flex gap-2">
          <button onClick={() => input.current?.click()} disabled={upload.isPending}
            className="flex-1 rounded-lg bg-ember px-3 py-1.5 text-sm font-bold text-ink hover:bg-ember-hot disabled:opacity-50">
            {upload.isPending ? 'Subiendo…' : art ? 'Reemplazar' : 'Subir imagen'}
          </button>
          {art && (
            <button onClick={() => remove.mutate()} disabled={remove.isPending} aria-label={`Quitar ilustración de ${name}`}
              className="rounded-lg border border-blood/50 px-3 py-1.5 text-sm text-blood hover:bg-blood/10">Quitar</button>
          )}
        </div>
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden aria-label={`Archivo para ${name}`}
          onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = '' }} />
        {error && <p role="alert" className="mt-2 text-sm text-blood">{error}</p>}
      </div>
    </li>
  )
}

/** Panel del DM: ilustraciones propias para las tarjetas del creador de personajes. */
export function DmArt() {
  const me = useMe().data
  const navigate = useNavigate()
  const rules = useRules().data
  const art = useArt().data
  const [kind, setKind] = useState<ArtKind>('race')
  useEffect(() => {
    if (me && me.role !== 'dm') navigate('/home', { replace: true })
  }, [me, navigate])

  const items = rules ? (kind === 'race' ? rules.races : kind === 'class' ? rules.classes : rules.backgrounds) : []
  const pairs: [ArtKind, string][] = rules ? [...rules.races.map((r): [ArtKind, string] => ['race', r.id]), ...rules.classes.map((r): [ArtKind, string] => ['class', r.id]), ...rules.backgrounds.map((r): [ArtKind, string] => ['background', r.id])] : []
  const done = pairs.filter(([k, i]) => findArt(art, k, i)).length
  const total = rules ? rules.races.length + rules.classes.length + rules.backgrounds.length : 0

  return (
    <GuestGate>
      <Shell back={{ to: '/home', label: '← La mesa' }}>
        <div className="mx-auto max-w-5xl px-4 py-6">
          <h1 className="font-display text-3xl font-extrabold">Ilustraciones</h1>
          <p className="mt-1 text-parchment-dim">
            Subí tus propias imágenes: aparecen en las tarjetas del creador de personajes. Hasta que subas una, se ve un marco con la inicial.
            PNG, JPG o WebP, máximo 2&nbsp;MB. Cargadas: <strong className="text-parchment">{done} de {total}</strong>.
          </p>
          <div role="tablist" className="mt-4 flex gap-2">
            {TABS.map((t) => (
              <button key={t.kind} role="tab" aria-selected={kind === t.kind} onClick={() => setKind(t.kind)}
                className={`rounded-lg border px-4 py-1.5 font-semibold ${kind === t.kind ? 'border-ember bg-ember text-ink' : 'border-parchment/25 hover:border-ember'}`}>
                {t.label}
              </button>
            ))}
          </div>
          <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {items.map((i) => <ArtCard key={`${kind}-${i.id}`} kind={kind} id={i.id} name={i.name} />)}
          </ul>
          <p className="mt-6 text-sm text-parchment-dim"><Link className="underline" to="/home">Volver a la mesa</Link></p>
        </div>
      </Shell>
    </GuestGate>
  )
}
