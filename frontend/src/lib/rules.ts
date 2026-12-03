import { useQuery } from '@tanstack/react-query'
import { api, type ArtItem, type Choices } from './api'

export const RULES_KEY = ['rules'] as const
export const ART_KEY = ['art'] as const

/** Las reglas no cambian mientras la app está abierta: se piden una sola vez. */
export function useRules() {
  return useQuery({ queryKey: RULES_KEY, queryFn: api.rules, staleTime: Infinity })
}

export function useArt() {
  return useQuery({ queryKey: ART_KEY, queryFn: api.art, staleTime: 60_000 })
}

export function findArt(list: ArtItem[] | undefined, kind: ArtItem['kind'], refId: string) {
  return Array.isArray(list) ? list.find((a) => a.kind === kind && a.refId === refId) : undefined
}

export const SETTINGS_KEY = ['settings'] as const

export function useSettings() {
  return useQuery({ queryKey: SETTINGS_KEY, queryFn: api.settings, staleTime: 30_000 })
}

export const emptyChoices = (): Choices => ({
  name: '', raceId: '', classId: '', backgroundId: '', method: '', base: {},
  raceAsi: [], raceSkills: [], classSkills: [], expertise: [], feat: '',
  choices: {}, equip: {}, weapons: {},
})

export const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`)

/** Color de un modificador: cuanto más negativo, más rojo; cuanto más positivo, más verde; 0 queda neutro. */
export function modStyle(mod: number): { color: string } {
  if (mod === 0) return { color: 'var(--color-parchment)' }
  const strength = Math.min(Math.abs(mod), 4) / 4 // 0.25 … 1
  const hue = mod < 0 ? 4 : 135
  return { color: `hsl(${hue} ${45 + strength * 40}% ${72 - strength * 14}%)` }
}
