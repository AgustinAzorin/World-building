import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { api } from '../lib/api'
import { RULES_KEY } from '../lib/rules'
import { GlossaryProvider } from './glossary/Glossary'

/** Pone el glosario a disposición de toda la app en cuanto las reglas están cargadas por alguna página. */
export function GlossaryRoot({ children }: { children: ReactNode }) {
  const { data } = useQuery({ queryKey: RULES_KEY, queryFn: api.rules, enabled: false, staleTime: Infinity })
  return <GlossaryProvider entries={data?.glossary ?? []}>{children}</GlossaryProvider>
}
