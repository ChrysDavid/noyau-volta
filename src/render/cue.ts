import type { GameEvent, PlayerId, PlayerState } from '@/contracts'
import { defaultConfig } from '@/contracts/config'

/**
 * Le moment de parer et la charge gardée, lus une seule fois dans la configuration.
 * Partagé par la 3D, la 2D et l'interface : les trois battent ensemble. Aucun import de three ici.
 */
const { parry, feint, charge } = defaultConfig
const CUES: readonly number[] = parry.cueMs
/** Dernier temps, en ms restantes : l'instant d'appuyer. */
export const PRESS_MS = CUES[CUES.length - 1]!
export const LAST_BEAT = CUES.length

/** Temps déjà battus. Un écho renversé est plus court : son premier temps bat dès le départ. */
export function beats(ms: number) {
  let n = 0
  for (const c of CUES) if (ms <= c) n++
  return n
}
/** Écart entre l'anneau et sa cible : 1 au premier temps, 0 à l'instant d'appuyer. */
export const gap = (ms: number) => Math.max(0, ms - PRESS_MS) / (CUES[0]! - PRESS_MS)

/** Moins que ça ne se voit pas sur la jauge. */
const WORTH_MS = 90

/** Charge gardée par une feinte ou une parade : on peut la reprendre pendant un court moment. */
export class Kept {
  /** Durée de charge gardée ; 0 : rien à reprendre. */
  ms = 0
  private left = 0
  private last = 0
  constructor(readonly id: PlayerId) {}

  /** Part de la jauge, 0..1. */
  get level() {
    return this.ms / charge.overloadMs
  }
  /** Temps restant pour la reprendre, 1 à 0. */
  get time() {
    return Math.min(1, this.left / feint.keepMs)
  }
  onEvent(e: GameEvent) {
    if (e.type === 'countdown' || e.type === 'round-start' || e.type === 'round-over') return this.clear()
    if (!('player' in e) || e.player !== this.id) return
    if (e.type === 'charge-start') this.clear()
    if (e.type === 'feint' || e.type === 'parry-start') {
      const ms = this.last * feint.keepRatio
      this.ms = ms > WORTH_MS ? ms : 0
      this.left = (e.type === 'feint' ? feint.signalMs : parry.activeMs) + feint.keepMs
    }
  }
  update(p: PlayerState, dt: number) {
    this.last = p.phase === 'charging' ? p.phaseMs : 0
    if (this.ms && (this.left -= dt * 1000) <= 0) this.ms = 0
  }
  clear() {
    this.ms = this.left = 0
  }
}
