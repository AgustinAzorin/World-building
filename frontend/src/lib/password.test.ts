import { generatePassword } from './password'

describe('generatePassword', () => {
  it('tiene el formato esperado y no se repite', () => {
    const a = generatePassword()
    expect(a).toMatch(/^[A-Za-z2-9]{4}(-[A-Za-z2-9]{4}){3}$/)
    expect(a).not.toMatch(/[0O1lIo]/)
    expect(generatePassword()).not.toBe(a)
  })
})
