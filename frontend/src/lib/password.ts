// Sin caracteres ambiguos (0/o, 1/l/i): fácil de leer y de tipear si hace falta.
const ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'

/** Contraseña aleatoria de 16 caracteres en 4 grupos (xxxx-xxxx-xxxx-xxxx), ~92 bits de entropía. */
export function generatePassword(): string {
  const limit = 256 - (256 % ALPHABET.length) // rechazo para no sesgar el resultado
  const chars: string[] = []
  while (chars.length < 16) {
    const buf = new Uint8Array(32)
    crypto.getRandomValues(buf)
    for (const b of buf) {
      if (b < limit && chars.length < 16) chars.push(ALPHABET[b % ALPHABET.length]!)
    }
  }
  return [0, 4, 8, 12].map((i) => chars.slice(i, i + 4).join('')).join('-')
}
