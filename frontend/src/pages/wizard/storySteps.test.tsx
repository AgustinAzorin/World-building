import { useState } from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LookStep, StoryStep } from './storySteps'
import { withDefaults } from '../../lib/rules'
import type { Choices, Ruleset } from '../../lib/api'

const six = (p: string) => Array.from({ length: 6 }, (_, i) => `${p} ${i + 1}`)
const rules = {
  races: [], classes: [], skills: [], feats: [], items: [], glossary: [],
  backgrounds: [{ id: 'soldado', name: 'Soldado' }],
  story: {
    alignments: [{ id: 'lb', name: 'Legal bueno', desc: 'x' }, { id: 'n', name: 'Neutral', desc: 'y' }],
    look: { eyes: ['Verdes', 'Grises'], hair: ['Negro'], skin: ['Clara'], build: ['Atlética'], features: ['Una cicatriz'] },
    motives: ['Busco fama.', 'Necesito dinero.'],
    personality: { soldado: { traits: [...six('Rasgo'), 'Rasgo 7', 'Rasgo 8'], ideals: six('Ideal'), bonds: six('Vínculo'), flaws: six('Defecto') } },
  },
} as unknown as Ruleset

function Harness({ which, onPortrait = () => {} }: { which: 'look' | 'story'; onPortrait?: (f: File | null) => void }) {
  const [c, setC] = useState<Choices>({ ...withDefaults({}), backgroundId: 'soldado' })
  const set = (p: Partial<Choices>) => setC((prev) => ({ ...prev, ...p, story: { ...prev.story, ...p.story } }))
  return which === 'look'
    ? <LookStep rules={rules} c={c} set={set} onPortrait={onPortrait} />
    : <><StoryStep rules={rules} c={c} set={set} /><output data-testid="story">{JSON.stringify(c.story)}</output></>
}

describe('apariencia e historia', () => {
  it('elegir una fila de la tabla rellena el campo, y se puede escribir libremente', async () => {
    const user = userEvent.setup()
    render(<Harness which="story" />)
    const flaw = screen.getByRole('textbox', { name: /Defecto/ })
    await user.click(screen.getAllByRole('button', { name: /Ver tabla de defectos/ })[0]!)
    await user.click(screen.getByRole('button', { name: /Defecto 3/ }))
    expect(flaw).toHaveValue('Defecto 3')
    await user.clear(flaw)
    await user.type(flaw, 'Mío propio')
    expect(flaw).toHaveValue('Mío propio')
  })

  it('tirar el dado completa el campo y los rasgos se quedan en dos', async () => {
    const user = userEvent.setup()
    render(<Harness which="story" />)
    const traits = screen.getByRole('textbox', { name: /Rasgos de personalidad/ })
    const roll = screen.getAllByRole('button', { name: /Tirar d8/ })[0]!
    for (let i = 0; i < 12; i++) await user.click(roll)
    expect((traits as HTMLTextAreaElement).value.split('\n').length).toBeLessThanOrEqual(2)
    expect((traits as HTMLTextAreaElement).value).not.toBe('')
  })

  it('el alineamiento es opcional: se elige y se puede deseleccionar', async () => {
    const user = userEvent.setup()
    render(<Harness which="story" />)
    const lb = screen.getByRole('radio', { name: /Legal bueno/ })
    await user.click(lb)
    expect(screen.getByTestId('story').textContent).toContain('"alignment":"lb"')
    await user.click(lb)
    expect(screen.getByTestId('story').textContent).toContain('"alignment":""')
  })

  it('rechaza retratos que no son imagen o pesan más de 2 MB', () => {
    const onPortrait = vi.fn()
    render(<Harness which="look" onPortrait={onPortrait} />)
    const input = screen.getByLabelText('Elegir retrato')
    fireEvent.change(input, { target: { files: [new File(['<svg/>'], 'x.svg', { type: 'image/svg+xml' })] } })
    expect(screen.getByRole('alert')).toHaveTextContent(/PNG, JPG o WebP/)
    const big = new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'big.png', { type: 'image/png' })
    fireEvent.change(input, { target: { files: [big] } })
    expect(screen.getByRole('alert')).toHaveTextContent(/2 MB/)
    fireEvent.change(input, { target: { files: [new File([new Uint8Array(10)], 'ok.png', { type: 'image/png' })] } })
    expect(onPortrait).toHaveBeenCalledTimes(1)
  })
})
