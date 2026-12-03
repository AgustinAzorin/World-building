import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import { ME_KEY, useMe } from '../lib/useMe'
import { Sigil } from '../components/Sigil'
import { ChangePasswordForm } from '../components/ChangePasswordForm'

export function Home() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const me = useMe()

  useEffect(() => {
    if (me.data === null) navigate('/', { replace: true })
  }, [me.data, navigate])

  async function logout() {
    await api.logout().catch(() => {})
    qc.setQueryData(ME_KEY, null)
    navigate('/')
  }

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
    <main className="tavern-bg min-h-screen">
      <header className="relative z-[1] flex items-center justify-between border-b border-parchment/10 px-5 py-3">
        <div className="flex items-center gap-3">
          <Sigil sigil={p.sigil} color={p.color} size={40} dm={p.role === 'dm'} />
          <span className="font-display text-lg">{p.name}</span>
        </div>
        <button onClick={logout} className="rounded-lg border border-parchment/25 px-3 py-1.5 text-parchment-dim hover:border-ember hover:text-ember">
          Cambiar de perfil
        </button>
      </header>
      <section className="relative z-[1] mx-auto max-w-3xl px-5 py-20 text-center">
        <h1 className="rise font-display text-4xl font-extrabold">
          {p.role === 'dm' ? 'Bienvenido, Narrador' : `Bienvenido, ${p.name}`}
        </h1>
        <p className="rise mt-4 text-lg text-parchment-dim" style={{ animationDelay: '.1s' }}>
          {p.role === 'dm' ? 'Pronto vas a ver a todos los personajes de tu mesa acá.' : 'Pronto vas a poder crear y cuidar a tu personaje acá.'}
        </p>
      </section>
    </main>
  )
}
