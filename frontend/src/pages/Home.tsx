import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { api, type CharacterOut } from '../lib/api'
import { ME_KEY, useMe } from '../lib/useMe'
import { useRules } from '../lib/rules'
import { ArtImage } from '../components/ArtImage'
import { ChangePasswordForm } from '../components/ChangePasswordForm'
import { Shell } from './Shell'

function CharacterCard({ ch, showOwner }: { ch: CharacterOut; showOwner?: boolean }) {
  const s = ch.sheet
  return (
    <li>
      <Link to={`/personajes/${ch.id}`} className="flex h-full overflow-hidden rounded-xl border border-parchment/15 bg-ink-2 transition hover:border-ember">
        <ArtImage kind="race" refId={ch.choices.raceId} name={s.race || '?'} className="h-auto w-24 shrink-0" />
        <span className="block min-w-0 p-3">
          <span className="block truncate font-display text-lg font-semibold">{s.name}</span>
          <span className="block text-sm text-parchment-dim">{s.race} · {s.class}</span>
          <span className="mt-1 block text-sm"><strong>CA</strong> {s.ac} · <strong>PG</strong> {s.hp}{showOwner && <span className="text-parchment-dim"> · {ch.owner}</span>}</span>
        </span>
      </Link>
    </li>
  )
}

function PlayerHome() {
  useRules() // precarga reglas y glosario
  const q = useQuery({ queryKey: ['characters'], queryFn: api.characters })
  const list = q.data ?? []
  return (
    <section className="mx-auto max-w-4xl px-4 py-8">
      <h1 className="rise font-display text-3xl font-extrabold">Tus personajes</h1>
      {q.isSuccess && list.length === 0 && (
        <p className="mt-3 text-lg text-parchment-dim">Todavía no tenés ninguno. Te acompañamos paso a paso para crear el primero.</p>
      )}
      <ul className="mt-5 grid gap-3 sm:grid-cols-2">
        {list.map((ch) => <CharacterCard key={ch.id} ch={ch} />)}
        <li>
          <Link to="/personajes/nuevo" className="grid h-full min-h-[96px] place-items-center rounded-xl border-2 border-dashed border-ember/50 p-4 text-center font-display text-lg text-ember hover:bg-ember/10">
            + Crear personaje
          </Link>
        </li>
      </ul>
    </section>
  )
}

function DmHome() {
  useRules()
  const q = useQuery({ queryKey: ['characters', 'all'], queryFn: api.allCharacters })
  const groups = new Map<string, CharacterOut[]>()
  for (const ch of q.data ?? []) groups.set(ch.owner, [...(groups.get(ch.owner) ?? []), ch])
  return (
    <section className="mx-auto max-w-4xl px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="rise font-display text-3xl font-extrabold">La mesa</h1>
        <Link to="/dm/ilustraciones" className="rounded-lg border border-ember/60 px-4 py-2 font-semibold text-ember hover:bg-ember/10">🖼 Ilustraciones</Link>
      </div>
      {q.isSuccess && groups.size === 0 && <p className="mt-3 text-lg text-parchment-dim">Todavía nadie creó un personaje. Cuando lo hagan, los vas a ver acá.</p>}
      {[...groups].map(([owner, chars]) => (
        <div key={owner} className="mt-6">
          <h2 className="mb-2 font-display text-lg text-parchment-dim">{owner}</h2>
          <ul className="grid gap-3 sm:grid-cols-2">{chars.map((ch) => <CharacterCard key={ch.id} ch={ch} />)}</ul>
        </div>
      ))}
    </section>
  )
}

export function Home() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const me = useMe()

  useEffect(() => {
    if (me.data === null) navigate('/', { replace: true })
  }, [me.data, navigate])

  const p = me.data
  if (!p) return <main className="tavern-bg min-h-screen" />

  if (p.mustChangePassword) {
    return (
      <main className="tavern-bg grid min-h-screen place-items-center p-4">
        <div className="relative z-[1] w-full max-w-sm rounded-2xl border border-parchment/15 bg-ink-2 p-6">
          <h1 className="mb-4 text-center font-display text-2xl font-semibold">Elegí tu contraseña</h1>
          <ChangePasswordForm profileName={p.name} onDone={(np) => qc.setQueryData(ME_KEY, np)} />
        </div>
      </main>
    )
  }

  return (
    <Shell>
      {p.role === 'dm' ? <DmHome /> : <PlayerHome />}
    </Shell>
  )
}
