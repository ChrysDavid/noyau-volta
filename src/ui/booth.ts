import type { ArenaId, BotLevel, BotProfile, PlayerId } from '@/contracts'
import type { MatchSetup } from '@/contracts/session'

/** Logique pure du mode stand : aucun DOM, l'horloge est toujours passée en paramètre (ms). */
export const BOOTH_IDLE_MS = 20_000
export const BOOTH_MAX_LEVEL: BotLevel = 5
export const BOOTH_ARENAS: readonly ArenaId[] = ['vonkoro', 'bassam', 'ebrie']
export const BOOTH_PROFILES: readonly BotProfile[] = ['aggressive', 'defensive', 'echo-master']

export type BoothPlayers = 'solo' | 'duel'

export interface BoothState {
  /** Niveau du robot pour le prochain match solo. */
  readonly level: BotLevel
  /** Matchs lancés depuis la création : fait tourner l'arène et le profil. */
  readonly matches: number
  readonly inMatch: boolean
  readonly players: BoothPlayers | null
}

export interface Booth {
  readonly state: BoothState
  /** Lance un match tout de suite, sans intro. L'arène change à chaque match. */
  start(players: BoothPlayers, now: number): MatchSetup
  /** Fin de match. En solo, le joueur 0 est la personne au stand : sa victoire monte le robot d'un niveau. */
  finish(winner: PlayerId | null, now: number): void
  /** Toute action sur l'écran de résultat : repousse le retour à l'accueil. */
  touch(now: number): void
  /** Millisecondes avant le retour à l'accueil ; null hors écran de résultat. */
  idleRemainingMs(now: number): number | null
  /** À appeler régulièrement : vrai (une seule fois) quand le stand est revenu à l'accueil et remis au niveau 1. */
  tick(now: number): boolean
  /** Retour immédiat à l'accueil : niveau 1 pour la personne suivante. */
  reset(): void
}

export function createBooth(idleMs = BOOTH_IDLE_MS): Booth {
  let level: BotLevel = 1
  let matches = 0
  let inMatch = false
  let players: BoothPlayers | null = null
  let resultAt: number | null = null // début de l'attente sur l'écran de résultat

  const api: Booth = {
    get state() {
      return { level, matches, inMatch, players }
    },
    start(p, now) {
      const arena = BOOTH_ARENAS[matches % BOOTH_ARENAS.length]!
      const profile = BOOTH_PROFILES[matches % BOOTH_PROFILES.length]!
      matches++
      inMatch = true
      players = p
      resultAt = null
      void now
      // Mode 'booth' : jamais de `challenge`, la progression solo n'est pas touchée
      return p === 'solo' ? { mode: 'booth', arena, bot: { profile, level } } : { mode: 'booth', arena }
    },
    finish(winner, now) {
      if (!inMatch) return
      inMatch = false
      if (players === 'solo' && winner === 0 && level < BOOTH_MAX_LEVEL) level = (level + 1) as BotLevel
      resultAt = now
    },
    touch(now) {
      if (resultAt !== null) resultAt = now
    },
    idleRemainingMs(now) {
      return resultAt === null ? null : Math.max(0, idleMs - (now - resultAt))
    },
    tick(now) {
      if (resultAt === null || now - resultAt < idleMs) return false
      api.reset()
      return true
    },
    reset() {
      level = 1
      inMatch = false
      players = null
      resultAt = null
    },
  }
  return api
}

/** Alias de classement : espaces simplifiés, sans caractères de contrôle, 12 caractères au plus. */
export function cleanAlias(raw: string, max = 12): string {
  // eslint-disable-next-line no-control-regex
  return Array.from(raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, max).join('').trim()
}
