import { ABILITIES, type AbilityKey, type Choices, type Ruleset, type Race, type ClassDef, type Background } from '../../lib/api'

export const POINT_COST: Record<number, number> = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 }
export const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8]
export const abilityName = (k: AbilityKey) => ABILITIES.find((a) => a.key === k)!.name
export const abilityShort = (k: AbilityKey) => ABILITIES.find((a) => a.key === k)!.short

export function raceBonusText(r: Race): string {
  const parts = ABILITIES.filter((a) => r.asi?.[a.key]).map((a) => `+${r.asi![a.key]} ${a.short}`)
  if (r.asiChoice) parts.push(`+${r.asiChoice.amount} a ${r.asiChoice.count} a elección`)
  return parts.join(' · ')
}

export const omit = <T,>(obj: Record<string, T>, keys: string[]) =>
  Object.fromEntries(Object.entries(obj).filter(([k]) => !keys.includes(k)))

/** Habilidades que ya vienen dadas por raza o trasfondo (no se pueden volver a elegir). */
export function grantedSkills(race?: Race, bg?: Background): Set<string> {
  return new Set([...(race?.skills ?? []), ...(bg?.skills ?? [])])
}

export function proficientSkills(c: Choices, race?: Race, bg?: Background): Set<string> {
  return new Set([...grantedSkills(race, bg), ...c.raceSkills, ...c.classSkills])
}

/** Tira 4d6 y descarta el menor, con dados sin sesgo. */
export function roll4d6(): number {
  const dice: number[] = []
  const buf = new Uint8Array(1)
  while (dice.length < 4) {
    crypto.getRandomValues(buf)
    const b = buf[0]!
    if (b < 252) dice.push((b % 6) + 1) // 252 = 6 × 42: sin sesgo
  }
  return dice.reduce((a, b) => a + b, 0) - Math.min(...dice)
}

/** Deja las elecciones coherentes después de un cambio (por ejemplo, quita pericias de habilidades que ya no se tienen). */
export function normalize(rules: Ruleset, c: Choices): Choices {
  const race = rules.races.find((r) => r.id === c.raceId)
  const bg = rules.backgrounds.find((b) => b.id === c.backgroundId)
  const prof = proficientSkills(c, race, bg)
  const expertise = c.expertise.filter((s) => prof.has(s))
  return expertise.length === c.expertise.length ? c : { ...c, expertise }
}

export const METHOD_INFO = {
  standard: { name: 'Serie estándar', desc: 'Repartís 15, 14, 13, 12, 10 y 8 como quieras, un valor para cada atributo.' },
  pointbuy: { name: 'Compra de puntos', desc: 'Tenés 27 puntos para subir cada atributo (de 8 a 15): más cuesta subir cuanto más alto.' },
  roll: { name: 'Tirada de dados', desc: 'Tirás 4d6 seis veces (se descarta el menor) y repartís los resultados. Se tira una sola vez.' },
} as const

/** Atributos iniciales según el método que fijó el DM. */
export const startingBase = (m: keyof typeof METHOD_INFO): Choices['base'] =>
  m === 'pointbuy' ? Object.fromEntries(ABILITIES.map((a) => [a.key, 8])) : {}

export const raceChoiceIds = (r?: Race) => (r?.choices ?? []).map((ch) => ch.id)
export const classChoiceIds = (cl?: ClassDef) => (cl?.choices ?? []).map((ch) => ch.id)
