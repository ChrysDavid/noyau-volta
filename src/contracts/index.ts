/**
 * Contrat commun Noyau Volta. Propriétaire : chef d'orchestre.
 * Unités : temps en ms (sauf `tick`), position normalisée [-1, 1], vitesse en unités/s.
 * Joueur 0 = gauche, pousse vers +1. Joueur 1 = droite, pousse vers -1.
 */

export type PlayerId = 0 | 1
/** Sens de poussée du joueur : 0 → +1, 1 → -1. */
export const pushDir = (p: PlayerId): 1 | -1 => (p === 0 ? 1 : -1)

// ───────────── Entrées ─────────────
/** `chargeCancel` : perte de focus, pointercancel… annule la charge sans pousser ni feinter. */
export type ActionType = 'chargeStart' | 'chargeRelease' | 'chargeCancel' | 'parry'
export interface PlayerAction {
  readonly player: PlayerId
  readonly type: ActionType
}

// ───────────── État (lecture seule hors du moteur) ─────────────
export type MatchPhase = 'idle' | 'countdown' | 'playing' | 'round-over' | 'match-over'
export type PlayerPhase = 'idle' | 'charging' | 'parrying' | 'feinting' | 'recovering' | 'stunned'

export interface PlayerState {
  readonly id: PlayerId
  readonly phase: PlayerPhase
  /** Temps écoulé dans la phase courante. */
  readonly phaseMs: number
  /** Durée totale de la phase ; 0 si elle n'est pas bornée (idle). Pour charging : seuil de surcharge. */
  readonly phaseDurationMs: number
  /** Puissance 0..1 si on relâchait maintenant ; 0 hors charge. */
  readonly power: number
  /** Vrai si relâcher maintenant demanderait un écho. */
  readonly echoArmed: boolean
  /** Temps depuis la dernière charge ; déclenche la dérive anti-passivité. */
  readonly passiveMs: number
  readonly roundsWon: number
}

export interface EchoState {
  readonly owner: PlayerId
  /** Sens dans lequel l'écho va pousser le noyau. */
  readonly dir: 1 | -1
  /** Joueur menacé, seul à pouvoir parer. */
  readonly target: PlayerId
  readonly remainingMs: number
  readonly totalMs: number
  readonly power: number
  readonly reversed: boolean
}

export interface CoreState {
  readonly position: number
  readonly velocity: number
}

export interface GameState {
  readonly tick: number
  readonly phase: MatchPhase
  readonly paused: boolean
  /** Temps restant du compte à rebours ou de l'écran de fin de manche. */
  readonly phaseRemainingMs: number
  readonly round: number
  readonly roundRemainingMs: number
  readonly overtime: boolean
  readonly core: CoreState
  readonly players: readonly [PlayerState, PlayerState]
  readonly echo: EchoState | null
  /** Sens de la dérive anti-passivité, 0 si aucune. */
  readonly drift: -1 | 0 | 1
  readonly lastRoundWinner: PlayerId | null
  /** null tant que le match n'est pas fini, ou si match nul. */
  readonly matchWinner: PlayerId | null
}

// ───────────── Événements ─────────────
/** early : l'écho arrive encore. late : il vient de frapper. none : aucun écho à parer. */
export type ParryTiming = 'early' | 'late' | 'none'
export type GameEvent =
  | { readonly type: 'countdown'; readonly value: number } // 3, 2, 1
  | { readonly type: 'round-start'; readonly round: number }
  | { readonly type: 'charge-start'; readonly player: PlayerId }
  | { readonly type: 'charge-cancel'; readonly player: PlayerId }
  | { readonly type: 'echo-armed'; readonly player: PlayerId }
  | { readonly type: 'push'; readonly player: PlayerId; readonly power: number }
  | { readonly type: 'overload'; readonly player: PlayerId }
  | { readonly type: 'feint'; readonly player: PlayerId }
  | { readonly type: 'parry-start'; readonly player: PlayerId }
  | { readonly type: 'parry-miss'; readonly player: PlayerId; readonly timing: ParryTiming }
  | { readonly type: 'echo-scheduled'; readonly player: PlayerId; readonly dir: 1 | -1 }
  /** Un écho attendait déjà : la poussée est normale et l'écho existant est préservé. */
  | { readonly type: 'echo-refused'; readonly player: PlayerId }
  | { readonly type: 'echo-fired'; readonly dir: 1 | -1; readonly power: number }
  | { readonly type: 'echo-reversed'; readonly player: PlayerId; readonly dir: 1 | -1 }
  | { readonly type: 'echo-dissipated'; readonly player: PlayerId }
  | { readonly type: 'overtime' }
  | { readonly type: 'round-over'; readonly winner: PlayerId | null; readonly reason: 'edge' | 'time' | 'overtime' | 'null' }
  | { readonly type: 'match-over'; readonly winner: PlayerId | null }
  | { readonly type: 'paused' }
  | { readonly type: 'resumed' }

// ───────────── Moteur ─────────────
export interface GameEngine {
  /** Même référence ou instantané : ne jamais le modifier ni le conserver d'un pas à l'autre. */
  readonly state: GameState
  /** Démarre un match neuf (sert aussi de rematch) ; remet tout à zéro. */
  start(): void
  /** Avance d'exactement un pas fixe (`GameConfig.tickMs`). Renvoie les événements du pas. */
  step(actions: readonly PlayerAction[]): readonly GameEvent[]
  /** Pause : le temps n'avance plus et les charges en cours sont annulées. */
  pause(): void
  resume(): void
}

// ───────────── Bots ─────────────
export type BotProfile = 'aggressive' | 'defensive' | 'echo-master'
/** 1 = débutant … 5 = finale. */
export type BotLevel = 1 | 2 | 3 | 4 | 5
export interface Bot {
  /** Appelé une fois par pas. Ne voit que l'état public, avec son délai de réaction. */
  decide(state: GameState): readonly PlayerAction[]
  reset(): void
}
export interface BotOptions {
  readonly player: PlayerId
  readonly profile: BotProfile
  readonly level: BotLevel
  readonly seed: number
}

// ───────────── Entrées matérielles ─────────────
export interface KeyBindings {
  /** Valeurs `KeyboardEvent.code` (position physique, indépendantes d'AZERTY/QWERTY). */
  readonly charge: readonly [string, string]
  readonly parry: readonly [string, string]
}
export interface InputAdapter {
  setBindings(b: KeyBindings): void
  /** Joueurs contrôlés par un humain ; les autres entrées sont ignorées. */
  setHumans(players: readonly PlayerId[]): void
  /** Relie un élément tactile/souris (un pointerId par bouton). Renvoie la fonction de détachement. */
  bindButton(el: HTMLElement, player: PlayerId, button: 'charge' | 'parry'): () => void
  /** Vide la file des actions depuis le dernier pas. */
  drain(): readonly PlayerAction[]
  /** Annule tout ce qui est maintenu (pause, focus perdu, nouveau match). */
  reset(): void
  setEnabled(on: boolean): void
  dispose(): void
}

// ───────────── Rendu ─────────────
export type ArenaId = 'vonkoro' | 'bassam' | 'ebrie'
export type Quality = 'auto' | 'low' | 'medium' | 'high'
export interface GameRenderer {
  setArena(id: ArenaId): Promise<void>
  /** `alpha` 0..1 : interpolation entre `prev` et `state`. `frameMs` : durée réelle de l'image. */
  render(prev: GameState, state: GameState, alpha: number, frameMs: number): void
  onEvent(e: GameEvent): void
  /** `menu` : caméra d'ambiance ; `match` : cadrage de jeu. */
  setView(view: 'menu' | 'match'): void
  setQuality(q: Quality): void
  setReducedMotion(on: boolean): void
  resize(width: number, height: number, dpr: number): void
  stats(): { drawCalls: number; triangles: number; geometries: number; textures: number; quality: string }
  dispose(): void
}

// ───────────── Audio ─────────────
export interface AudioEngine {
  /** À appeler dans un geste utilisateur ; aucun son avant. */
  unlock(): void
  onEvent(e: GameEvent): void
  /** Appelé à chaque image pour les sons continus (charge, ambiance). */
  update(state: GameState): void
  setArena(id: ArenaId): void
  ui(sound: 'tap' | 'back' | 'unlock'): void
  setVolumes(v: { effects: number; ambience: number; muted: boolean }): void
  suspend(): void
  resume(): void
}

// ───────────── Sauvegarde ─────────────
export type Lang = 'fr' | 'en'
export interface Settings {
  lang: Lang
  effects: number // 0..1
  ambience: number // 0..1
  muted: boolean
  quality: Quality
  reducedMotion: boolean
  cameraShake: boolean
  keys: { charge: [string, string]; parry: [string, string] }
}
export interface Progress {
  /** Nombre de défis gagnés = index du prochain défi. */
  cleared: number
  introSeen: boolean
  helpSeen: boolean
}
export type GameMode = 'solo' | 'duel' | 'booth'
export type ScoreCategory = 'duel' | 'solo-legacy' | 'booth-legacy' | 'booth-duel' | `solo-${BotLevel}` | `booth-solo-${BotLevel}`
export const SCORE_CATEGORIES: readonly ScoreCategory[] = ['solo-1', 'solo-2', 'solo-3', 'solo-4', 'solo-5', 'duel', 'booth-solo-1', 'booth-solo-2', 'booth-solo-3', 'booth-solo-4', 'booth-solo-5', 'booth-duel', 'solo-legacy', 'booth-legacy']
/** Une ancienne sauvegarde n'identifie pas sa difficulté ; ne jamais la déduire des points. */
export function scoreCategory(entry: { mode: GameMode; category?: unknown }): ScoreCategory {
  const c = entry.category
  if (entry.mode === 'duel') return 'duel'
  if (entry.mode === 'solo') return typeof c === 'string' && /^solo-[1-5]$/.test(c) ? c as ScoreCategory : 'solo-legacy'
  return c === 'booth-duel' || (typeof c === 'string' && /^booth-solo-[1-5]$/.test(c)) ? c as ScoreCategory : 'booth-legacy'
}
export interface ScoreEntry {
  /** Alias local facultatif, 12 caractères max. */
  alias: string
  points: number
  mode: GameMode
  /** Facultatif pour les anciennes sauvegardes locales v1. */
  category?: ScoreCategory
  at: number // epoch ms
}
export interface Store {
  readonly settings: Settings
  readonly progress: Progress
  saveSettings(patch: Partial<Settings>): void
  saveProgress(patch: Partial<Progress>): void
  addScore(e: ScoreEntry): void
  /** Classement du jour local, meilleur d'abord. */
  todayScores(category?: ScoreCategory): readonly ScoreEntry[]
  clearScores(): void
  resetAll(): void
}

// ───────────── PWA ─────────────
export type OfflineStatus = 'unsupported' | 'installing' | 'ready' | 'error'
export interface PwaService {
  readonly offline: OfflineStatus
  readonly canInstall: boolean
  readonly updateReady: boolean
  /** iOS Safari : installation manuelle via Partager. */
  readonly needsManualInstall: boolean
  subscribe(cb: () => void): () => void
  install(): Promise<boolean>
  /** À n'appeler qu'entre deux matchs. */
  applyUpdate(): Promise<void>
  /** Vérifie réellement que les fichiers essentiels sont en cache. */
  verifyCache(): Promise<OfflineStatus>
}
