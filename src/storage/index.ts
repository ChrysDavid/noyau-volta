import { scoreCategory, type GameMode, type Lang, type Progress, type Quality, type ScoreEntry, type Settings, type Store, type ScoreCategory } from '@/contracts'

export const STORAGE_KEY = 'noyau-volta:save:v1'
export const MAX_SCORES = 20
export const MAX_ALIAS = 12
/** Nombre de défis du parcours solo (borne de `progress.cleared`). */
const MAX_CLEARED = 9

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem?(key: string): void
}

export interface StoreDeps {
  /** Fournir `null` simule un stockage indisponible. */
  storage?: StorageLike | null
  language?: string
  prefersReducedMotion?: boolean
  now?: () => number
}

const QUALITIES: readonly Quality[] = ['auto', 'low', 'medium', 'high']
const MODES: readonly GameMode[] = ['solo', 'duel', 'booth']

export const defaultKeys = (): Settings['keys'] => ({ charge: ['KeyA', 'KeyK'], parry: ['KeyS', 'KeyL'] })

export function defaultSettings(lang: Lang, reducedMotion: boolean): Settings {
  return {
    lang,
    effects: 0.8,
    ambience: 0.5,
    muted: false,
    quality: 'auto',
    reducedMotion,
    cameraShake: !reducedMotion,
    keys: defaultKeys(),
  }
}

export const defaultProgress = (): Progress => ({ cleared: 0, introSeen: false, helpSeen: false })

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const unit = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : undefined)
const keyCode = (v: unknown): string | undefined => (typeof v === 'string' && v.length > 0 && v.length <= 32 ? v : undefined)
const keyPair = (v: unknown): [string, string] | undefined => {
  if (!Array.isArray(v) || v.length !== 2) return undefined
  const a = keyCode(v[0])
  const b = keyCode(v[1])
  return a && b && a !== b ? [a, b] : undefined
}

/** Applique les champs valides de `raw` sur `base` ; ignore tout le reste. */
function mergeSettings(base: Settings, raw: unknown): Settings {
  if (!isObj(raw)) return base
  const out: Settings = { ...base, keys: { charge: [...base.keys.charge], parry: [...base.keys.parry] } }
  if (raw.lang === 'fr' || raw.lang === 'en') out.lang = raw.lang
  const effects = unit(raw.effects)
  if (effects !== undefined) out.effects = effects
  const ambience = unit(raw.ambience)
  if (ambience !== undefined) out.ambience = ambience
  if (typeof raw.muted === 'boolean') out.muted = raw.muted
  if (typeof raw.quality === 'string' && (QUALITIES as readonly string[]).includes(raw.quality)) out.quality = raw.quality as Quality
  if (typeof raw.reducedMotion === 'boolean') out.reducedMotion = raw.reducedMotion
  if (typeof raw.cameraShake === 'boolean') out.cameraShake = raw.cameraShake
  if (isObj(raw.keys)) {
    const charge = keyPair(raw.keys.charge)
    const parry = keyPair(raw.keys.parry)
    if (charge) out.keys.charge = charge
    if (parry) out.keys.parry = parry
  }
  return out
}

function mergeProgress(base: Progress, raw: unknown): Progress {
  if (!isObj(raw)) return base
  const out = { ...base }
  if (typeof raw.cleared === 'number' && Number.isFinite(raw.cleared)) out.cleared = Math.min(MAX_CLEARED, Math.max(0, Math.floor(raw.cleared)))
  if (typeof raw.introSeen === 'boolean') out.introSeen = raw.introSeen
  if (typeof raw.helpSeen === 'boolean') out.helpSeen = raw.helpSeen
  return out
}

/** Retire contrôles, caractères invisibles ou directionnels et chevrons ; 12 caractères max. */
export function cleanAlias(v: unknown): string {
  if (typeof v !== 'string') return ''
  const s = v
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return Array.from(s).slice(0, MAX_ALIAS).join('').trim()
}

function cleanScore(raw: unknown): ScoreEntry | null {
  if (!isObj(raw)) return null
  const { points, at, mode } = raw
  if (typeof points !== 'number' || !Number.isFinite(points)) return null
  if (typeof at !== 'number' || !Number.isFinite(at)) return null
  if (typeof mode !== 'string' || !(MODES as readonly string[]).includes(mode)) return null
  const m = mode as GameMode
  const category = scoreCategory({ mode: m, category: raw.category })
  return { alias: cleanAlias(raw.alias), points: Math.max(0, Math.round(points)), mode: m, at, ...(raw.category === category ? { category } : {}) }
}

/** Jour local (AAAA-M-J) d'un instant epoch ms. */
export function dayKey(ms: number): string {
  const d = new Date(ms)
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

const rank = (a: ScoreEntry, b: ScoreEntry) => b.points - a.points || a.at - b.at

function detectLang(language: string | undefined): Lang {
  return typeof language === 'string' && language.toLowerCase().startsWith('fr') ? 'fr' : 'en'
}

function safeStorage(): StorageLike | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

function detectReducedMotion(): boolean {
  try {
    return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
  } catch {
    return false
  }
}

export function createStore(deps: StoreDeps = {}): Store {
  const storage = deps.storage === undefined ? safeStorage() : deps.storage
  const now = deps.now ?? (() => Date.now())
  const lang = detectLang(deps.language ?? (typeof navigator !== 'undefined' ? navigator.language : undefined))
  const reduced = deps.prefersReducedMotion ?? detectReducedMotion()
  const baseSettings = () => defaultSettings(lang, reduced)

  let settings = baseSettings()
  let progress = defaultProgress()
  let scores: ScoreEntry[] = []

  const purge = (): boolean => {
    const today = dayKey(now())
    const counts = new Map<ScoreCategory, number>()
    const kept = scores.filter((s) => dayKey(s.at) === today).sort(rank).filter((s) => {
      const c = scoreCategory(s)
      const n = counts.get(c) ?? 0
      if (n >= MAX_SCORES) return false
      counts.set(c, n + 1)
      return true
    })
    const changed = kept.length !== scores.length
    scores = kept
    return changed
  }

  const persist = () => {
    if (!storage) return
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, settings, progress, scores }))
    } catch {
      // stockage bloqué ou plein : la partie continue en mémoire, nouvel essai à la prochaine écriture
    }
  }

  // Lecture tolérante : champ par champ, jamais d'exception.
  try {
    const text = storage?.getItem(STORAGE_KEY)
    if (text) {
      const data: unknown = JSON.parse(text)
      if (isObj(data)) {
        settings = mergeSettings(settings, data.settings)
        progress = mergeProgress(progress, data.progress)
        if (Array.isArray(data.scores)) scores = data.scores.map(cleanScore).filter((s): s is ScoreEntry => s !== null)
        purge()
      }
    }
  } catch {
    // JSON abîmé ou stockage illisible : valeurs par défaut
  }

  return {
    get settings() {
      return settings
    },
    get progress() {
      return progress
    },
    saveSettings(patch) {
      settings = mergeSettings(settings, patch)
      persist()
    },
    saveProgress(patch) {
      progress = mergeProgress(progress, patch)
      persist()
    },
    addScore(e) {
      const entry = cleanScore(e)
      if (!entry) return
      scores.push(entry)
      purge()
      persist()
    },
    todayScores(category) {
      if (purge()) persist()
      return scores.filter(s => category === undefined || scoreCategory(s) === category).slice(0, MAX_SCORES).map(s => ({ ...s }))
    },
    clearScores() {
      scores = []
      persist()
    },
    resetAll() {
      settings = { ...baseSettings(), lang: settings.lang }
      progress = defaultProgress()
      scores = []
      persist()
    },
  }
}
