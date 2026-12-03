import { ABILITIES, type AbilityKey, type Choices, type Ruleset, type Race, type ClassDef, type Background, type Spell, type Spells } from '../../lib/api'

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

export const emptySpells = (): Spells => ({ cantrips: [], list: [], prepared: [], raceCantrip: '' })

/** Valor total de un atributo (base + bonos de raza), igual que lo calcula el servidor. */
export function abilityTotal(c: Choices, race: Race | undefined, k: AbilityKey): number {
  const choice = race?.asiChoice && c.raceAsi.includes(k) ? race.asiChoice.amount : 0
  return (c.base[k] ?? 10) + (race?.asi?.[k] ?? 0) + choice
}
export const abilityMod = (score: number) => Math.floor((score - 10) / 2)

/** Cuántos hechizos de nivel 1 elige (list) y cuántos prepara de su libro (prepare, solo mago). Espejo de rules.SpellCounts. */
export function spellCounts(mode: 'known' | 'prepared' | 'book', count: number | undefined, mod: number) {
  const prep = Math.max(1, mod + 1)
  if (mode === 'known') return { list: count ?? 0, prepare: 0 }
  if (mode === 'book') return { list: count ?? 0, prepare: prep }
  return { list: prep, prepare: 0 }
}

/** Hechizos que la clase del personaje puede elegir, con los que suma su elección (patrón) y los que ya tiene siempre (dominio). */
export function spellPool(rules: Ruleset, c: Choices) {
  const cls = rules.classes.find((k) => k.id === c.classId)
  const opts = (cls?.choices ?? []).flatMap((ch) => ch.options.filter((o) => o.id === c.choices[ch.id]))
  const granted = new Set(opts.flatMap((o) => o.granted ?? []))
  const expanded = new Set(opts.flatMap((o) => o.expanded ?? []))
  const mine = (s: Spell) => !!cls?.spellcasting && ((s.classes ?? []).includes(cls.id) || expanded.has(s.id))
  const byName = (a: Spell, b: Spell) => a.name.localeCompare(b.name, 'es')
  return {
    granted,
    cantrips: rules.spells.filter((s) => s.level === 0 && mine(s)).sort(byName),
    level1: rules.spells.filter((s) => s.level === 1 && mine(s) && !granted.has(s.id)).sort(byName),
  }
}

/** Los trucos de mago que puede elegir un elfo alto (o similar). */
export function raceCantripPool(rules: Ruleset, race?: Race): Spell[] {
  const from = race?.spell?.choose
  return from ? rules.spells.filter((s) => s.level === 0 && (s.classes ?? []).includes(from)).sort((a, b) => a.name.localeCompare(b.name, 'es')) : []
}

function normalizeSpells(rules: Ruleset, c: Choices, race: Race | undefined): Spells {
  const cls = rules.classes.find((k) => k.id === c.classId)
  const sp = cls?.spellcasting
  const keep = (ids: string[], allowed: Spell[], max: number) => {
    const ok = new Set(allowed.map((s) => s.id))
    return [...new Set(ids)].filter((id) => ok.has(id)).slice(0, max)
  }
  let cantrips: string[] = [], list: string[] = [], prepared: string[] = []
  if (cls && sp) {
    const pool = spellPool(rules, c)
    const n = spellCounts(sp.mode, sp.count, abilityMod(abilityTotal(c, race, cls.caster ?? 'int')))
    cantrips = keep(c.spells.cantrips, pool.cantrips, sp.cantrips)
    list = keep(c.spells.list, pool.level1, n.list)
    prepared = sp.mode === 'book' ? keep(c.spells.prepared, pool.level1.filter((s) => list.includes(s.id)), n.prepare) : []
  }
  const rc = c.spells.raceCantrip
  const raceCantrip = rc && raceCantripPool(rules, race).some((s) => s.id === rc) && !cantrips.includes(rc) ? rc : ''
  const next = { cantrips, list, prepared, raceCantrip }
  return JSON.stringify(next) === JSON.stringify(c.spells) ? c.spells : next
}

/** Deja las elecciones coherentes después de un cambio (por ejemplo, quita pericias o hechizos que ya no corresponden). */
export function normalize(rules: Ruleset, c: Choices): Choices {
  const race = rules.races.find((r) => r.id === c.raceId)
  const bg = rules.backgrounds.find((b) => b.id === c.backgroundId)
  const prof = proficientSkills(c, race, bg)
  const expertise = c.expertise.filter((s) => prof.has(s))
  const spells = normalizeSpells(rules, c, race)
  return expertise.length === c.expertise.length && spells === c.spells ? c : { ...c, expertise, spells }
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
