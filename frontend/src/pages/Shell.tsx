import { useEffect, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import { useMe } from '../lib/useMe'
import { Sigil } from '../components/Sigil'

/** Redirige al selector de perfiles si no hay sesión (o si falta elegir contraseña). */
export function GuestGate({ children }: { children: ReactNode }) {
  const me = useMe()
  const navigate = useNavigate()
  useEffect(() => {
    if (me.data === null) navigate('/', { replace: true })
    else if (me.data?.mustChangePassword) navigate('/home', { replace: true })
  }, [me.data, navigate])
  if (!me.data || me.data.mustChangePassword) return <main className="tavern-bg min-h-screen" />
  return <>{children}</>
}

/** Marco común de las pantallas con sesión: cabecera con el perfil y navegación. */
export function Shell({ title, children, back }: { title?: string; children: ReactNode; back?: { to: string; label: string } }) {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const p = useMe().data
  async function logout() {
    await api.logout().catch(() => {})
    qc.clear()
    navigate('/')
  }
  return (
    <main className="tavern-bg min-h-screen">
      <header className="relative z-[1] flex items-center justify-between gap-3 border-b border-parchment/10 px-4 py-3">
        <Link to="/home" className="flex items-center gap-3 hover:opacity-90">
          {p && <Sigil sigil={p.sigil} color={p.color} size={36} dm={p.role === 'dm'} />}
          <span className="font-display text-lg">{p?.name}</span>
        </Link>
        {title && <span className="hidden font-display text-parchment-dim sm:block">{title}</span>}
        <div className="flex items-center gap-2">
          {back && <Link to={back.to} className="rounded-lg border border-parchment/25 px-3 py-1.5 text-sm text-parchment-dim hover:border-ember hover:text-ember">{back.label}</Link>}
          <button onClick={logout} className="rounded-lg border border-parchment/25 px-3 py-1.5 text-sm text-parchment-dim hover:border-ember hover:text-ember">Cambiar de perfil</button>
        </div>
      </header>
      <div className="relative z-[1]">{children}</div>
    </main>
  )
}
