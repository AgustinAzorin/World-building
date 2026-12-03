import { useState } from 'react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SpellsStep } from './spellSteps'
import { normalize } from './helpers'
import { withDefaults } from '../../lib/rules'
import type { Choices, Ruleset, Spell } from '../../lib/api'

const spell = (id: string, name: string, level: 0 | 1, classes: string[]): Spell => ({
  id, name, level, school: 'Evocación', time: '1 acción', range: '60 pies', comp: 'V, S', dur: 'Instantánea', desc: `Efecto de ${name}.`, classes,
})
const rules = {
  races: [
    { id: 'humano', name: 'Humano', asi: { int: 1 } },
    { id: 'elfo-alto', name: 'Elfo alto', spell: { ability: 'int', choose: 'mago' } },
  ],
  classes: [
    { id: 'mago', name: 'Mago', caster: 'int', spellcasting: { cantrips: 2, mode: 'book', count: 3, slots: 2 }, choices: [] },
    { id: 'clerigo', name: 'Clérigo', caster: 'wis', spellcasting: { cantrips: 1, mode: 'prepared', slots: 2 },
      choices: [{ id: 'dominio', options: [{ id: 'vida', granted: ['bless'] }] }] },
    { id: 'guerrero', name: 'Guerrero', choices: [] },
  ],
  spells: [
    spell('fire-bolt', 'Rayo de fuego', 0, ['mago']), spell('light', 'Luz', 0, ['mago', 'clerigo']), spell('mage-hand', 'Mano de mago', 0, ['mago']),
    spell('sacred-flame', 'Llama sagrada', 0, ['clerigo']),
    spell('sleep', 'Dormir', 1, ['mago']), spell('shield', 'Escudo', 1, ['mago']), spell('mage-armor', 'Armadura de mago', 1, ['mago']), spell('identify', 'Identificar', 1, ['mago']),
    spell('bless', 'Bendecir', 1, ['clerigo']), spell('cure-wounds', 'Curar heridas', 1, ['clerigo']),
  ],
  backgrounds: [], skills: [], feats: [], items: [], glossary: [],
} as unknown as Ruleset

function Harness({ classId, raceId = 'humano', start }: { classId: string; raceId?: string; start?: Partial<Choices> }) {
  const [c, setC] = useState<Choices>({ ...withDefaults({}), raceId, classId, base: { int: 14, wis: 14 }, ...start })
  const set = (p: Partial<Choices>) => setC((prev) => normalize(rules, { ...prev, ...p, spells: { ...prev.spells, ...p.spells } }))
  return (
    <>
      <button type="button" onClick={() => set({ classId: 'guerrero' })}>cambiar a guerrero</button>
      <SpellsStep rules={rules} c={c} set={set} />
      <output data-testid="spells">{JSON.stringify(c.spells)}</output>
    </>
  )
}
const state = () => JSON.parse(screen.getByTestId('spells').textContent!)

describe('paso de hechizos', () => {
  it('muestra solo los hechizos de la clase y no deja pasarse del límite', async () => {
    const user = userEvent.setup()
    render(<Harness classId="mago" />)
    expect(screen.queryByRole('checkbox', { name: /Llama sagrada/ })).not.toBeInTheDocument() // truco de clérigo
    for (const n of ['Rayo de fuego', 'Luz']) await user.click(screen.getByRole('checkbox', { name: new RegExp(n) }))
    expect(screen.getByText('Elegidos: 2 de 2')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /Mano de mago/ })).toBeDisabled()
    await user.click(screen.getByRole('checkbox', { name: /Luz/ })) // desmarcar libera el cupo
    expect(screen.getByRole('checkbox', { name: /Mano de mago/ })).toBeEnabled()
    expect(state().cantrips).toEqual(['fire-bolt'])
  })

  it('pasar el mouse o enfocar un hechizo muestra su descripción sin hacer clic', async () => {
    const user = userEvent.setup()
    render(<Harness classId="mago" />)
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
    await user.hover(screen.getByRole('checkbox', { name: /Rayo de fuego/ }))
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Efecto de Rayo de fuego.')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
    await user.tab() // el foco del teclado también lo abre
    expect(state().cantrips).toEqual([])
  })

  it('el mago prepara solo hechizos de su libro, y quitar uno del libro lo quita de los preparados', async () => {
    const user = userEvent.setup()
    // Int 14 → +2: prepara 3.
    render(<Harness classId="mago" start={{ spells: { cantrips: [], list: ['sleep', 'shield', 'mage-armor'], prepared: ['sleep'], raceCantrip: '' } }} />)
    const prepared = screen.getByRole('list', { name: 'Hechizos preparados' })
    expect(prepared.querySelectorAll('li')).toHaveLength(3) // solo los del libro
    await user.click(within(screen.getByRole('list', { name: 'Hechizos de nivel 1' })).getByRole('checkbox', { name: /Dormir/ }))
    expect(state().list).toEqual(['shield', 'mage-armor'])
    expect(state().prepared).toEqual([])
  })

  it('el clérigo ve sus hechizos siempre preparados y no los puede elegir de nuevo', () => {
    render(<Harness classId="clerigo" start={{ choices: { dominio: 'vida' } }} />)
    expect(screen.getByText(/siempre preparados/)).toHaveTextContent('Bendecir')
    const list = screen.getByRole('list', { name: 'Hechizos de nivel 1' })
    expect(list).toHaveTextContent('Curar heridas')
    expect(list).not.toHaveTextContent('Bendecir')
  })

  it('un elfo alto elige un truco de mago distinto de los de su clase', async () => {
    const user = userEvent.setup()
    render(<Harness classId="guerrero" raceId="elfo-alto" />)
    expect(screen.getByText(/no lanza hechizos en nivel 1/)).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: /Rayo de fuego/ }))
    expect(state().raceCantrip).toBe('fire-bolt')
  })

  it('al cambiar de clase se descartan los hechizos que ya no corresponden', async () => {
    const user = userEvent.setup()
    render(<Harness classId="mago" start={{ spells: { cantrips: ['fire-bolt'], list: ['sleep'], prepared: ['sleep'], raceCantrip: '' } }} />)
    await user.click(screen.getByRole('button', { name: 'cambiar a guerrero' }))
    expect(state()).toEqual({ cantrips: [], list: [], prepared: [], raceCantrip: '' })
  })
})
