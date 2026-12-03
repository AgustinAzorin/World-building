import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Wizard } from './Wizard'
import { emptyChoices } from '../../lib/rules'
import type { Ruleset } from '../../lib/api'

const rules = {
  races: [{ id: 'humano', name: 'Humano', desc: 'x', size: 'Mediano', speed: 30, asi: { str: 1 }, languages: 'Común', traits: [] }],
  classes: [], backgrounds: [], skills: [], feats: [], items: [], glossary: [],
} as unknown as Ruleset

const emptySheet = {
  name: '', level: 1, race: '', class: '', background: '', size: '', speed: 0, profBonus: 2, hp: 0, ac: 10,
  abilities: Object.fromEntries(['str', 'dex', 'con', 'int', 'wis', 'cha'].map((k) => [k, { base: 10, racial: 0, total: 10, mod: 0 }])),
  saves: {}, skills: [], features: [], attacks: [], items: [],
}

// El servidor es quien valida: acá lo simulamos con "falta nombre" hasta que haya uno.
function mockApi() {
  globalThis.fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    if (String(url).endsWith('/api/art')) return new Response('[]', { status: 200 })
    const c = JSON.parse(String(init?.body ?? '{}'))
    const problems = c.name?.trim() ? (c.raceId ? [] : [{ step: 'race', msg: 'Elegí una raza' }]) : [{ step: 'name', msg: 'Poné un nombre para tu personaje' }]
    return new Response(JSON.stringify({ sheet: { ...emptySheet, name: c.name ?? '' }, problems }), { status: 200 })
  }) as typeof fetch
}

function renderWizard() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter><Wizard rules={rules} initial={{ c: emptyChoices(), step: 0, pool: [] }} /></MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('asistente de personajes', () => {
  it('no deja avanzar hasta resolver el paso y luego muestra las razas', async () => {
    mockApi()
    const user = userEvent.setup()
    renderWizard()
    const next = screen.getByRole('button', { name: /Siguiente/ })
    await waitFor(() => expect(screen.getByText(/Poné un nombre/)).toBeInTheDocument())
    expect(next).toBeDisabled()

    await user.type(screen.getByRole('textbox'), 'Brenna')
    await waitFor(() => expect(next).toBeEnabled())
    await user.click(next)

    expect(await screen.findByRole('heading', { name: /Paso 2: Raza/ })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Humano' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Siguiente/ })).toBeDisabled() // falta elegir raza
  })
})
