import type { GameEvent, GameState, PlayerId, Lang, ScoreCategory } from '@/contracts'
import { defaultConfig } from '@/contracts/config'

/** Ce qui compte pour les points d'un camp. */
export interface Tally {
  rounds: number
  reversed: number
  /** Secondes restantes au chrono sur les manches gagnées par sortie du noyau. */
  seconds: number
}
export interface Score extends Tally {
  /** Multiplicateur de difficulté : 1 à 2. */
  factor: number
  points: number
}

export const POINTS = { round: 500, reversed: 200, second: 10 }
export const newTally = (): Tally => ({ rounds: 0, reversed: 0, seconds: 0 })

/** (500 par manche + 200 par écho renversé + 10 par seconde gagnée) × difficulté. */
export function scoreOf(t: Tally, level = 1): Score {
  const factor = 1 + (level - 1) * 0.25
  return { ...t, factor, points: Math.round((t.rounds * POINTS.round + t.reversed * POINTS.reversed + t.seconds * POINTS.second) * factor) }
}

/** Compte les deux camps à partir des seuls événements du moteur. */
export function countEvent(t: readonly [Tally, Tally], e: GameEvent, s: GameState) {
  if (e.type === 'echo-reversed') t[e.player].reversed++
  if (e.type === 'round-over' && e.winner !== null) {
    const w = t[e.winner as PlayerId]
    w.rounds++
    if (e.reason === 'edge' && !s.overtime) w.seconds += Math.floor(Math.min(s.roundRemainingMs, defaultConfig.roundMs) / 1000)
  }
}

/** Libellé explicite de chaque catégorie, dans les deux langues. */
export function categoryLabel(c: ScoreCategory, lang: Lang): string {
  const fr = lang === 'fr'
  if (c === 'duel') return fr ? 'Duel local' : 'Local duel'
  if (c === 'booth-duel') return fr ? 'Stand · duel' : 'Booth · duel'
  if (c === 'solo-legacy') return fr ? 'Solo · anciens scores' : 'Solo · legacy scores'
  if (c === 'booth-legacy') return fr ? 'Stand · anciens scores' : 'Booth · legacy scores'
  const level = c.slice(-1)
  return c.startsWith('booth-') ? (fr ? `Stand · solo N${level}` : `Booth · solo L${level}`) : (fr ? `Solo · niveau ${level}` : `Solo · level ${level}`)
}
