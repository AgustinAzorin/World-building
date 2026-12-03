import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import App from '../App'

const profiles = [
  { id: 1, name: 'Dungeon Master', role: 'dm', color: '#c9a227', sigil: 'crown', mustChangePassword: false },
  { id: 2, name: 'Mate', role: 'player', color: '#5b8c5a', sigil: 'leaf', mustChangePassword: false },
]

function mockApi(loginStatus: number) {
  globalThis.fetch = vi.fn(async (url: RequestInfo | URL) => {
    const u = String(url)
    const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
    if (u.endsWith('/api/profiles')) return json(200, profiles)
    if (u.endsWith('/api/me')) return json(401, { error: 'No autenticado' })
    if (u.endsWith('/api/auth/login')) return loginStatus === 200 ? json(200, profiles[1]) : json(401, { error: 'Contraseña incorrecta' })
    return json(404, {})
  }) as typeof fetch
}

function renderApp() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter><App /></MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('selector de perfiles', () => {
  it('muestra todos los perfiles', async () => {
    mockApi(401)
    renderApp()
    expect(await screen.findByRole('button', { name: /Dungeon Master/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Mate/ })).toBeInTheDocument()
  })

  it('muestra error con contraseña incorrecta', async () => {
    mockApi(401)
    renderApp()
    await userEvent.click(await screen.findByRole('button', { name: /Mate/ }))
    await userEvent.type(screen.getByLabelText('Contraseña'), 'mala')
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }))
    expect(await screen.findByText('Contraseña incorrecta')).toBeInTheDocument()
  })

  it('entra a la home con la contraseña correcta', async () => {
    mockApi(200)
    renderApp()
    await userEvent.click(await screen.findByRole('button', { name: /Mate/ }))
    await userEvent.type(screen.getByLabelText('Contraseña'), 'buena-clave')
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }))
    await waitFor(() => expect(screen.getByText(/Bienvenido, Mate/)).toBeInTheDocument())
  })
})
