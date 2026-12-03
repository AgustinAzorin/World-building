import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router-dom'
import { api, type AbilityMethod } from '../../lib/api'
import { emptyChoices, useRules, useSettings, withDefaults } from '../../lib/rules'
import { startingBase } from './helpers'
import { useMe } from '../../lib/useMe'
import { REVIEW_STEP, Wizard, loadDraft } from './Wizard'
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
  const settings = useSettings()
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
        {!rules.data || (characterId !== undefined && !existing.data) || !me.data || !settings.data ? (
          <p className="p-8 text-center text-parchment-dim">{rules.isError || existing.isError ? 'No se pudo cargar. Probá de nuevo.' : 'Cargando…'}</p>
        ) : (
          <Wizard
            key={characterId ?? 'new'}
            rules={rules.data}
            characterId={characterId}
            savedPortrait={existing.data?.portrait}
            draftKey={characterId ? undefined : `wb-draft-v1-${me.data.id}`}
            initial={
              characterId
                ? { c: withDefaults(existing.data!.choices), step: REVIEW_STEP, pool: [] }
                : withMethod(loadDraft(`wb-draft-v1-${me.data.id}`), settings.data.abilityMethod)
            }
          />
        )}
      </Shell>
    </GuestGate>
  )
}

/** Un personaje nuevo siempre usa el método que fijó el DM; si el borrador traía otro, se reinicia la asignación. */
function withMethod(draft: ReturnType<typeof loadDraft>, method: AbilityMethod) {
  const d = draft ?? { c: emptyChoices(), step: 0, pool: [] }
  if (d.c.method === method) return d
  return { ...d, c: { ...d.c, method, base: startingBase(method) }, pool: [] }
}
