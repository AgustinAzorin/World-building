import { useQuery } from '@tanstack/react-query'
import { api, ApiError, type Profile } from './api'

export const ME_KEY = ['me'] as const

/** Perfil autenticado, o null si no hay sesión. */
export function useMe() {
  return useQuery<Profile | null>({
    queryKey: ME_KEY,
    queryFn: async () => {
      try {
        return await api.me()
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null
        throw e
      }
    },
    staleTime: 60_000,
    retry: false,
  })
}
