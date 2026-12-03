export type Role = 'player' | 'dm'

/** Lo que el servidor muestra a cualquiera para dibujar la mesa. */
export interface PublicProfile {
  id: number
  name: string
  role: Role
  color: string
  sigil: string
}

/** Perfil con sesión iniciada. */
export interface Profile extends PublicProfile {
  mustChangePassword: boolean
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public retryAfter?: number,
  ) {
    super(message)
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    ...init,
  })
  if (res.status === 204) return undefined as T
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'Algo salió mal', data.retryAfter)
  return data as T
}

const post = (body?: unknown): RequestInit => ({ method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) })

export const api = {
  profiles: () => request<PublicProfile[]>('/api/profiles'),
  me: () => request<Profile>('/api/me'),
  login: (profileId: number, password: string) => request<Profile>('/api/auth/login', post({ profileId, password })),
  logout: () => request<void>('/api/auth/logout', post()),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<Profile>('/api/auth/change-password', post({ currentPassword, newPassword })),
}
