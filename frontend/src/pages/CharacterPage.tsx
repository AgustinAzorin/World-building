import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../lib/api'
import { useRules } from '../lib/rules'
import { useMe } from '../lib/useMe'
import { SheetView } from '../components/SheetView'
import { GuestGate, Shell } from './Shell'

/** Hoja de personaje (parte 1) en solo lectura: la ve su dueño y el DM. */
export function CharacterPage() {
  const id = Number(useParams().id)
  const me = useMe().data
  const navigate = useNavigate()
  const qc = useQueryClient()
  const rules = useRules() // carga el glosario para los términos resaltados
  const q = useQuery({ queryKey: ['character', id], queryFn: () => api.character(id) })
  const [confirm, setConfirm] = useState(false)
  const del = useMutation({
    mutationFn: () => api.deleteCharacter(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['characters'] })
      navigate('/home', { replace: true })
    },
  })
  const ch = q.data
  const mine = ch && me && ch.ownerId === me.id

  return (
    <GuestGate>
      <Shell back={{ to: '/home', label: me?.role === 'dm' ? '← La mesa' : '← Mis personajes' }}>
        <div className="mx-auto max-w-4xl px-4 py-6">
          {q.isError && <p className="text-center text-parchment-dim">No encontramos ese personaje. <Link className="underline" to="/home">Volver</Link></p>}
          {(!ch || !rules.data) && !q.isError && <p className="text-center text-parchment-dim">Cargando…</p>}
          {ch && rules.data && (
            <>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-parchment-dim">Personaje de <strong className="text-parchment">{ch.owner}</strong></p>
                {mine && (
                  <div className="flex gap-2">
                    <Link to={`/personajes/${ch.id}/editar`} className="rounded-lg border border-parchment/30 px-3 py-1.5 text-sm hover:border-ember">Editar</Link>
                    {!confirm ? (
                      <button onClick={() => setConfirm(true)} className="rounded-lg border border-blood/50 px-3 py-1.5 text-sm text-blood hover:bg-blood/10">Borrar</button>
                    ) : (
                      <button onClick={() => del.mutate()} disabled={del.isPending} className="rounded-lg bg-blood px-3 py-1.5 text-sm font-bold text-ink">
                        Sí, borrar para siempre
                      </button>
                    )}
                  </div>
                )}
              </div>
              <p className="mb-4 text-sm text-parchment-dim">
                Esta es la primera parte de la hoja: lo que influye directamente en la aventura. La apariencia, la historia y los hechizos llegan más adelante.
              </p>
              <SheetView sheet={ch.sheet} />
            </>
          )}
        </div>
      </Shell>
    </GuestGate>
  )
}
