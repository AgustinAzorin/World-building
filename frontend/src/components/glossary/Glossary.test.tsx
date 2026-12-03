import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { GlossaryProvider, RichText, Term } from './Glossary'
import type { GlossaryEntry } from '../../lib/api'

const entries: GlossaryEntry[] = [
  { id: 'ventaja', term: 'Ventaja', aliases: [], short: 'Tirás dos d20 y te quedás con el mejor.', long: 'Se cancela con la desventaja.' },
  { id: 'ca', term: 'Clase de Armadura', aliases: ['CA'], short: 'Qué tan difícil es golpearte.', long: '' },
]

const wrap = (ui: React.ReactNode) => render(<GlossaryProvider entries={entries}>{ui}</GlossaryProvider>)

describe('glosario', () => {
  it('abre la descripción con el teclado y la cierra con Esc', async () => {
    const user = userEvent.setup()
    wrap(<Term id="ventaja" />)
    await user.tab()
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Tirás dos d20')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('"Ver más" muestra el texto largo', async () => {
    const user = userEvent.setup()
    wrap(<Term id="ventaja" />)
    await user.click(screen.getByRole('button', { name: 'Ventaja' }))
    await user.click(await screen.findByRole('button', { name: 'Ver más' }))
    expect(screen.getByRole('tooltip')).toHaveTextContent('Se cancela con la desventaja')
  })

  it('resalta los términos solos, solo la primera vez, y respeta las siglas', () => {
    wrap(<p><RichText text="Con ventaja tirás dos dados; otra ventaja no se resalta. Tu CA importa y la ca de un camino no." /></p>)
    expect(screen.getAllByRole('button', { name: /ventaja/i })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: 'CA' })).toHaveLength(1)
    expect(screen.getByRole('paragraph').textContent).toBe('Con ventaja tirás dos dados; otra ventaja no se resalta. Tu CA importa y la ca de un camino no.')
  })

  it('sin glosario cargado muestra el texto plano', () => {
    render(<p><RichText text="Una ventaja cualquiera" /></p>)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})
