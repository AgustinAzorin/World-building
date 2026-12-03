import { useState, type FormEvent } from 'react'
import { api, ApiError, type Profile } from '../lib/api'
import { offerToSavePassword } from '../lib/credentials'
import { generatePassword } from '../lib/password'
import { HiddenUsername, PasswordField } from './PasswordField'

interface Props {
  profileName: string
  currentPassword?: string // si ya se conoce (viene del login), no se vuelve a pedir
  onDone: (p: Profile) => void
}

export function ChangePasswordForm({ profileName, currentPassword, onDone }: Props) {
  const [current, setCurrent] = useState(currentPassword ?? '')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [suggested, setSuggested] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  function suggest() {
    const pw = generatePassword()
    setNext(pw)
    setAgain(pw)
    setSuggested(true)
    setCopied(false)
    setError('')
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(next)
      setCopied(true)
    } catch {
      /* sin permiso de portapapeles: la clave igual está visible */
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (next.length < 10) return setError('Usá al menos 10 caracteres.')
    if (next !== again) return setError('Las contraseñas no coinciden.')
    setBusy(true)
    try {
      const p = await api.changePassword(current, next)
      offerToSavePassword(profileName, next)
      onDone(p)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo cambiar la contraseña.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <HiddenUsername name={profileName} />
      <p className="text-parchment-dim">
        Tu contraseña es temporal. Elegí una propia (mínimo 10 caracteres) o dejá que te sugiramos una segura.
      </p>
      {currentPassword === undefined && (
        <PasswordField label="Contraseña actual" value={current} onChange={setCurrent} autoComplete="current-password" />
      )}

      <button type="button" onClick={suggest} className="w-full rounded-lg border border-ember/60 px-4 py-2.5 text-ember hover:bg-ember/10">
        ✦ Sugerir una contraseña segura
      </button>

      {suggested && (
        <div className="rounded-lg border border-ember/40 bg-ink px-3 py-2 text-sm text-parchment-dim">
          <p>Tu contraseña sugerida:</p>
          <p data-testid="suggested" className="my-1 select-all font-mono text-lg tracking-wide text-parchment">{next}</p>
          <p>
            Al guardar, tu navegador (Google, etc.) te va a ofrecer <strong className="text-parchment">guardarla</strong>: decile que sí y no
            tendrás que acordarte de ella.{' '}
            <button type="button" onClick={copy} className="text-ember underline">
              {copied ? '¡Copiada!' : 'Copiar'}
            </button>
          </p>
        </div>
      )}

      {/* Siempre type=password: si fueran type=text el navegador no reconocería el formulario y no ofrecería guardar. */}
      <PasswordField label="Nueva contraseña" value={next} onChange={(v) => { setNext(v); setSuggested(false) }} autoComplete="new-password" autoFocus noToggle />
      <PasswordField label="Repetila" value={again} onChange={setAgain} autoComplete="new-password" noToggle />

      <p role="alert" className="min-h-6 text-blood">{error}</p>
      <button disabled={busy} className="w-full rounded-lg bg-ember px-4 py-3 font-display text-lg font-semibold text-ink hover:bg-ember-hot disabled:opacity-60">
        {busy ? 'Guardando…' : 'Guardar contraseña'}
      </button>
    </form>
  )
}
