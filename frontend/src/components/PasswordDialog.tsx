import { useEffect, useState, type FormEvent } from 'react'
import { api, ApiError, type Profile, type PublicProfile } from '../lib/api'
import { Sigil } from './Sigil'
import { HiddenUsername, PasswordField } from './PasswordField'
import { ChangePasswordForm } from './ChangePasswordForm'

interface Props {
  profile: PublicProfile
  onClose: () => void
  onAuthenticated: (p: Profile) => void
}

export function PasswordDialog({ profile, onClose, onAuthenticated }: Props) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [mustChange, setMustChange] = useState(false)
  const [lockedUntil, setLockedUntil] = useState(0)
  const [now, setNow] = useState(Date.now())

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => {
    if (lockedUntil <= Date.now()) return
    const t = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(t)
  }, [lockedUntil])

  const wait = Math.max(0, Math.ceil((lockedUntil - now) / 1000))

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!password || busy || wait > 0) return
    setBusy(true)
    setError('')
    try {
      const p = await api.login(profile.id, password)
      if (p.mustChangePassword) setMustChange(true)
      else onAuthenticated(p)
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        const until = Date.now() + (err.retryAfter ?? 15) * 1000
        setLockedUntil(until)
        setNow(Date.now())
        setError('Demasiados intentos.')
      } else {
        setError(err instanceof ApiError ? err.message : 'No se pudo conectar con el servidor.')
      }
      setPassword('')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-10 overflow-y-auto bg-black/75 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="flex min-h-full items-center justify-center p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="dlg-title" className="rise w-full max-w-sm rounded-2xl border border-parchment/15 bg-ink-2 p-6 shadow-2xl">
        <div className="mb-5 flex flex-col items-center gap-2 text-center">
          <Sigil sigil={profile.sigil} color={profile.color} size={84} dm={profile.role === 'dm'} />
          <h2 id="dlg-title" className="font-display text-2xl font-semibold">
            {mustChange ? 'Elegí tu contraseña' : `Hola, ${profile.name}`}
          </h2>
        </div>

        {mustChange ? (
          <ChangePasswordForm profileName={profile.name} currentPassword={password} onDone={onAuthenticated} />
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <HiddenUsername name={profile.name} />
            <PasswordField label="Contraseña" value={password} onChange={setPassword} autoComplete="current-password" autoFocus describedBy="login-error" />
            <p id="login-error" role="alert" className="min-h-6 text-blood">
              {wait > 0 ? `${error} Probá de nuevo en ${wait} s.` : error}
            </p>
            <button disabled={busy || wait > 0 || !password} className="w-full rounded-lg bg-ember px-4 py-3 font-display text-lg font-semibold text-ink hover:bg-ember-hot disabled:opacity-50">
              {busy ? 'Entrando…' : 'Entrar'}
            </button>
            <button type="button" onClick={onClose} className="w-full py-2 text-parchment-dim hover:text-parchment">
              Volver
            </button>
          </form>
        )}
      </div>
      </div>
    </div>
  )
}
