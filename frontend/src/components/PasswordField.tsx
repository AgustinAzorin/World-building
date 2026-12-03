import { useId, useState } from 'react'

interface Props {
  label: string
  value: string
  onChange: (v: string) => void
  autoFocus?: boolean
  autoComplete: string
  describedBy?: string
  /** Sin botón Mostrar/Ocultar: el campo siempre es type=password (así el navegador lo reconoce para guardarlo). */
  noToggle?: boolean
}

export function PasswordField({ label, value, onChange, autoFocus, autoComplete, describedBy, noToggle }: Props) {
  const id = useId()
  const [show, setShow] = useState(false)
  const visible = show && !noToggle
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm text-parchment-dim">{label}</label>
      <div className="flex rounded-lg border border-parchment/25 bg-ink focus-within:border-ember">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoFocus={autoFocus}
          autoComplete={autoComplete}
          aria-describedby={describedBy}
          spellCheck={false}
          autoCapitalize="none"
          className="min-w-0 flex-1 bg-transparent px-3 py-3 text-lg outline-none"
        />
        {!noToggle && (
          <button
            type="button"
            onClick={() => setShow((s) => !s)}
            aria-pressed={visible}
            className="px-3 text-sm text-parchment-dim hover:text-ember"
          >
            {visible ? 'Ocultar' : 'Mostrar'}
          </button>
        )}
      </div>
    </div>
  )
}

/** Campo de usuario invisible: permite que el gestor de contraseñas del navegador (Google, etc.) asocie la clave al perfil. */
export function HiddenUsername({ name }: { name: string }) {
  return (
    <input
      type="text"
      name="username"
      autoComplete="username"
      value={name}
      readOnly
      tabIndex={-1}
      aria-hidden="true"
      className="sr-only"
    />
  )
}
