import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { api, type Profile, type PublicProfile } from '../lib/api'
import { ME_KEY, useMe } from '../lib/useMe'
import { RoundTable } from '../components/RoundTable'
import { PasswordDialog } from '../components/PasswordDialog'

export function ProfilePicker() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const me = useMe()
  const profiles = useQuery({ queryKey: ['profiles'], queryFn: api.profiles })
  const [selected, setSelected] = useState<PublicProfile | null>(null)

  useEffect(() => {
    if (me.data) navigate('/home', { replace: true })
  }, [me.data, navigate])

  function authenticated(p: Profile) {
    qc.setQueryData(ME_KEY, p)
    navigate('/home')
  }

  return (
    <main className="tavern-bg flex min-h-screen flex-col items-center justify-center px-5 py-12">
      <div className="relative z-[1] w-full max-w-4xl text-center">
        <p className="rise font-display text-sm tracking-[.4em] text-ember">CRÓNICAS DE LA MESA</p>
        <h1 className="rise mt-3 mb-8 font-display text-4xl font-extrabold sm:text-5xl" style={{ animationDelay: '.05s' }}>
          ¿Quién se sienta a la mesa?
        </h1>

        {profiles.isPending && <p className="text-parchment-dim">Encendiendo las velas…</p>}
        {profiles.isError && (
          <div role="alert" className="text-blood">
            No se pudo conectar con el servidor.{' '}
            <button className="underline" onClick={() => profiles.refetch()}>Reintentar</button>
          </div>
        )}

        {profiles.data && <RoundTable profiles={profiles.data} onSelect={setSelected} />}
      </div>

      {selected && <PasswordDialog profile={selected} onClose={() => setSelected(null)} onAuthenticated={authenticated} />}
    </main>
  )
}
