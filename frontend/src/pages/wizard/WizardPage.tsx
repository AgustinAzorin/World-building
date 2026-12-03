import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router-dom'
import { api } from '../../lib/api'
import { emptyChoices, useRules } from '../../lib/rules'
import { useMe } from '../../lib/useMe'
import { Wizard, loadDraft } from './Wizard'
import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { GuestGate, Shell } from '../Shell'

/** /personajes/nuevo y /personajes/:id/editar */
export function WizardPage() {
  const { id } = useParams()
  const characterId = id ? Number(id) : undefined
  const me = useMe()
  const navigate = useNavigate()
  const rules = useRules()
  const existing = useQuery({
    queryKey: ['character', characterId],
    queryFn: () => api.character(characterId!),
    enabled: characterId !== undefined,
  })

  useEffect(() => {
    if (me.data && me.data.role === 'dm') navigate('/home', { replace: true })
  }, [me.data, navigate])

  return (
    <GuestGate>
      <Shell title={characterId ? 'Editar personaje' : 'Nuevo personaje'}>
        {!rules.data || (characterId !== undefined && !existing.data) || !me.data ? (
          <p className="p-8 text-center text-parchment-dim">{rules.isError || existing.isError ? 'No se pudo cargar. Probá de nuevo.' : 'Cargando…'}</p>
        ) : (
          <Wizard
            key={characterId ?? 'new'}
            rules={rules.data}
            characterId={characterId}
            draftKey={characterId ? undefined : `wb-draft-v1-${me.data.id}`}
            initial={
              characterId
                ? { c: { ...emptyChoices(), ...existing.data!.choices }, step: 7, pool: [] }
                : (loadDraft(`wb-draft-v1-${me.data.id}`) ?? { c: emptyChoices(), step: 0, pool: [] })
            }
          />
        )}
      </Shell>
    </GuestGate>
  )
}
