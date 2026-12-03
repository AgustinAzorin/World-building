export type Role = 'player' | 'dm'

/** Lo que el servidor muestra a cualquiera para dibujar la mesa. */
export interface PublicProfile {
  id: number
  name: string
  role: Role
  color: string
  sigil: string
}

/** Perfil con sesión iniciada. */
export interface Profile extends PublicProfile {
  mustChangePassword: boolean
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public retryAfter?: number,
  ) {
    super(message)
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    ...init,
  })
  if (res.status === 204) return undefined as T
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'Algo salió mal', data.retryAfter)
  return data as T
}

const send = (method: string, body?: unknown): RequestInit => ({ method, body: body === undefined ? undefined : JSON.stringify(body) })
const post = (body?: unknown): RequestInit => ({ method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) })

export const api = {
  profiles: () => request<PublicProfile[]>('/api/profiles'),
  me: () => request<Profile>('/api/me'),
  login: (profileId: number, password: string) => request<Profile>('/api/auth/login', post({ profileId, password })),
  logout: () => request<void>('/api/auth/logout', post()),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<Profile>('/api/auth/change-password', post({ currentPassword, newPassword })),

  rules: () => request<Ruleset>('/api/rules'),
  characters: () => request<CharacterOut[]>('/api/characters'),
  allCharacters: () => request<CharacterOut[]>('/api/dm/characters'),
  character: (id: number) => request<CharacterOut>(`/api/characters/${id}`),
  previewCharacter: (c: Choices, id?: number) =>
    request<{ sheet: Sheet; problems: Problem[] }>(`/api/characters/preview${id ? `?id=${id}` : ''}`, post(c)),
  settings: () => request<{ abilityMethod: AbilityMethod }>('/api/settings'),
  setAbilityMethod: (abilityMethod: AbilityMethod) => request<{ abilityMethod: AbilityMethod }>('/api/dm/settings', send('PUT', { abilityMethod })),
  createCharacter: (c: Choices) => request<CharacterOut>('/api/characters', post(c)),
  updateCharacter: (id: number, c: Choices) => request<CharacterOut>(`/api/characters/${id}`, send('PUT', c)),
  deleteCharacter: (id: number) => request<void>(`/api/characters/${id}`, send('DELETE')),

  uploadPortrait: async (id: number, file: File) => {
    const body = new FormData()
    body.append('file', file)
    const res = await fetch(`/api/characters/${id}/portrait`, {
      method: 'POST', body, credentials: 'same-origin', headers: { 'X-Requested-With': 'wb' },
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new ApiError(res.status, data.error ?? 'No se pudo subir el retrato')
  },
  deletePortrait: (id: number) => request<void>(`/api/characters/${id}/portrait`, send('DELETE')),

  art: () => request<ArtItem[]>('/api/art'),
  deleteArt: (kind: ArtKind, refId: string) => request<void>(`/api/dm/art/${kind}/${refId}`, send('DELETE')),
  uploadArt: async (kind: ArtKind, refId: string, file: File) => {
    const body = new FormData()
    body.append('file', file)
    const res = await fetch(`/api/dm/art/${kind}/${refId}`, {
      method: 'POST', body, credentials: 'same-origin', headers: { 'X-Requested-With': 'wb' },
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new ApiError(res.status, data.error ?? 'No se pudo subir la imagen')
    return data as ArtItem
  },
}

export const portraitUrl = (id: number, v: string) => `/api/characters/${id}/portrait?v=${encodeURIComponent(v)}`

export const artUrl = (a: ArtItem) => `/api/art/${a.kind}/${a.refId}?v=${encodeURIComponent(a.v)}`

// ───── Reglas y personajes (espejo de backend/internal/rules) ─────
export type AbilityKey = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha'
export const ABILITIES: { key: AbilityKey; name: string; short: string }[] = [
  { key: 'str', name: 'Fuerza', short: 'FUE' },
  { key: 'dex', name: 'Destreza', short: 'DES' },
  { key: 'con', name: 'Constitución', short: 'CON' },
  { key: 'int', name: 'Inteligencia', short: 'INT' },
  { key: 'wis', name: 'Sabiduría', short: 'SAB' },
  { key: 'cha', name: 'Carisma', short: 'CAR' },
]

export type ArtKind = 'race' | 'class' | 'background'
export interface ArtItem { kind: ArtKind; refId: string; v: string }

export interface Trait { name: string; desc: string }
export interface Effects { rangedAttack?: number; acArmored?: number; dmgOneHanded?: number; hpPerLevel?: number; unarmoredBase?: number }
export interface Option { id: string; name: string; desc: string; effects?: Effects; granted?: string[]; expanded?: string[] }
export interface Choice { id: string; label: string; help: string; options: Option[] }
export interface Race {
  id: string; name: string; desc: string; beginner?: boolean; size: string; speed: number
  asi?: Partial<Record<AbilityKey, number>>
  asiChoice?: { count: number; amount: number; exclude?: AbilityKey[] }
  skills?: string[]; skillChoices?: number; featChoice?: boolean; languages: string
  traits: Trait[]; choices?: Choice[]
  spell?: { ability: AbilityKey; choose?: string; fixed?: string[] }
}
export interface EquipOption { id: string; label: string; items: string[] }
export interface EquipChoice { id: string; prompt: string; options: EquipOption[] }
export interface ClassDef {
  id: string; name: string; desc: string; beginner?: boolean; role: string; hitDie: number
  primary: AbilityKey[]; saves: AbilityKey[]; skillCount: number; skillFrom: string[]
  armorText: string; weaponsText: string; toolsText: string; expertise?: number
  features: Trait[]; choices?: Choice[]; equipment: EquipChoice[]; fixed: string[]
  caster?: AbilityKey; spellcasting?: Spellcasting
}
export interface Background {
  id: string; name: string; desc: string; skills: string[]; tools: string; languages: number
  feature: Trait; equipment: string; gold: number
}
export interface Skill { id: string; name: string; ability: AbilityKey; desc: string }
export interface Feat { id: string; name: string; desc: string; prereq?: { ability: AbilityKey; min: number } }
export interface Item {
  id: string; name: string; kind: 'weapon' | 'armor' | 'shield' | 'gear' | 'pack'; cat?: string
  melee?: boolean; ranged?: boolean; dmg?: string; dmgType?: string; props?: string[]; ac?: number; desc?: string
}
export interface GlossaryEntry { id: string; term: string; aliases: string[]; short: string; long: string }
export interface Ruleset {
  races: Race[]; classes: ClassDef[]; backgrounds: Background[]; skills: Skill[]
  feats: Feat[]; items: Item[]; glossary: GlossaryEntry[]; story: StoryRules; spells: Spell[]
}

export interface Personality { traits: string[]; ideals: string[]; bonds: string[]; flaws: string[] }
export interface StoryRules {
  alignments: { id: string; name: string; desc: string }[]
  look: { eyes: string[]; hair: string[]; skin: string[]; build: string[]; features: string[] }
  motives: string[]
  personality: Record<string, Personality>
}

/** Apariencia, personalidad e historia (parte 2 de la hoja). Todo es texto libre y opcional. */
export interface Bio {
  alignment: string; age: string; height: string; weight: string
  eyes: string; hair: string; skin: string; build: string; features: string
  traits: string; ideal: string; bond: string; flaw: string; motive: string; backstory: string; allies: string
}

export type AbilityMethod = 'standard' | 'pointbuy' | 'roll'
/** Las decisiones del jugador; el servidor calcula todo lo demás. */
export interface Choices {
  name: string
  raceId: string
  classId: string
  backgroundId: string
  method: AbilityMethod | ''
  base: Partial<Record<AbilityKey, number>>
  raceAsi: AbilityKey[]
  raceSkills: string[]
  classSkills: string[]
  expertise: string[]
  feat: string
  choices: Record<string, string>
  equip: Record<string, string>
  weapons: Record<string, string>
  story: Bio
  spells: Spells
}

export interface Problem { step: string; msg: string }
export interface Sheet {
  name: string; level: number; race: string; class: string; background: string; size: string; speed: number
  abilities: Record<AbilityKey, { base: number; racial: number; total: number; mod: number }>
  profBonus: number
  saves: Record<AbilityKey, { prof: boolean; bonus: number }>
  skills: { id: string; name: string; ability: AbilityKey; prof: boolean; expertise: boolean; bonus: number }[]
  hp: number; hitDie: string; ac: number; acNote?: string; initiative: number; passivePerception: number
  languages: string; armorProf: string; weaponProf: string; toolProf: string
  features: Trait[]
  attacks: { name: string; bonus: number; damage: string; props: string[]; prof: boolean }[]
  items: { id: string; name: string; qty: number; desc?: string }[]
  backgroundGear: string; gold: number; alignment?: string
  spellcasting?: SpellcastingOut
}
export interface CharacterOut {
  id: number; ownerId: number; owner: string; name: string
  choices: Choices; sheet: Sheet; problems: Problem[]; portrait: string; createdAt: string; updatedAt: string
}

// ───── Hechizos (nivel 0 y 1) ─────
export interface Spell {
  id: string; name: string; level: 0 | 1; school: string; time: string; range: string; comp: string; dur: string
  desc: string; ritual?: boolean; conc?: boolean; classes?: string[]
}
/** known: conoce N; prepared: prepara mod + nivel de toda su lista; book: libro de N y prepara mod + nivel. */
export interface Spellcasting { cantrips: number; mode: 'known' | 'prepared' | 'book'; count?: number; slots: number; pact?: boolean }
export interface Spells {
  cantrips: string[]
  /** Conocidos, preparados o libro de conjuros, según la clase. */
  list: string[]
  /** Solo el mago: cuáles de su libro prepara. */
  prepared: string[]
  raceCantrip: string
}
export interface SpellOut extends Spell { source: string; prepared: boolean; always?: boolean }
export interface SpellcastingOut {
  ability: AbilityKey; abilityName: string; dc: number; attack: number; mode: 'known' | 'prepared' | 'book' | 'race'
  slots: number; pact?: boolean; cantrips: SpellOut[]; spells: SpellOut[]; prepareMax?: number
}
