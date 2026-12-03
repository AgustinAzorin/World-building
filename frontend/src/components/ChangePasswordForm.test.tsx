import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ChangePasswordForm } from './ChangePasswordForm'

describe('ChangePasswordForm', () => {
  it('ofrece guardar la contraseña al navegador tras cambiarla', async () => {
    const store = vi.fn().mockResolvedValue(undefined)
    class FakeCred { constructor(public d: unknown) {} }
    Object.assign(window, { PasswordCredential: FakeCred })
    Object.defineProperty(navigator, 'credentials', { value: { store }, configurable: true })
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({ id: 1, name: 'Mate', role: 'player', color: '#fff', sigil: 'leaf', mustChangePassword: false }), { status: 200 })) as unknown as typeof fetch
    const done = vi.fn()
    render(<ChangePasswordForm profileName="Mate" currentPassword="temporal" onDone={done} />)
    await userEvent.click(screen.getByRole('button', { name: /Sugerir una contraseña segura/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Guardar contraseña' }))
    await vi.waitFor(() => expect(done).toHaveBeenCalled())
    expect(store).toHaveBeenCalledTimes(1)
    expect((store.mock.calls[0]![0] as FakeCred).d).toMatchObject({ id: 'Mate' })
  })

  it('sugiere una contraseña segura y la deja visible en ambos campos', async () => {
    render(<ChangePasswordForm profileName="Mate" currentPassword="temporal" onDone={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: /Sugerir una contraseña segura/ }))
    const next = screen.getByLabelText('Nueva contraseña') as HTMLInputElement
    const again = screen.getByLabelText('Repetila') as HTMLInputElement
    // los campos siguen siendo type=password (el navegador los necesita así para ofrecer guardarlos)
    expect(next.type).toBe('password')
    expect(again.type).toBe('password')
    expect(next.value).toMatch(/^[A-Za-z2-9]{4}(-[A-Za-z2-9]{4}){3}$/)
    expect(again.value).toBe(next.value)
    expect(screen.getByTestId('suggested')).toHaveTextContent(next.value)
    expect(screen.getByText(/guardarla/)).toBeInTheDocument()
  })

  it('rechaza contraseñas cortas sin llamar al servidor', async () => {
    const fetchSpy = vi.fn()
    globalThis.fetch = fetchSpy as unknown as typeof fetch
    render(<ChangePasswordForm profileName="Mate" currentPassword="temporal" onDone={() => {}} />)
    await userEvent.type(screen.getByLabelText('Nueva contraseña'), 'corta')
    await userEvent.type(screen.getByLabelText('Repetila'), 'corta')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar contraseña' }))
    expect(await screen.findByText('Usá al menos 10 caracteres.')).toBeInTheDocument()
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('incluye el usuario oculto para el gestor de contraseñas', () => {
    const { container } = render(<ChangePasswordForm profileName="Mate" currentPassword="x" onDone={() => {}} />)
    const u = container.querySelector('input[autocomplete="username"]') as HTMLInputElement
    expect(u.value).toBe('Mate')
  })
})
