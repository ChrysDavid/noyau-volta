import type { GameState, PlayerId, PlayerState } from '@/contracts'
import { defaultConfig } from '@/contracts/config'

const still = (id: PlayerId): PlayerState => ({ id, phase: 'idle', phaseMs: 0, phaseDurationMs: 0, power: 0, echoArmed: false, passiveMs: 0, roundsWon: 0 })
/** Personne ne joue : noyau au centre, champions au repos. */
export const REST: GameState = {
  tick: 0, phase: 'idle', paused: false, phaseRemainingMs: 0, round: 0, roundRemainingMs: defaultConfig.roundMs, overtime: false,
  core: { position: 0, velocity: 0 }, players: [still(0), still(1)], echo: null, drift: 0, lastRoundWinner: null, matchWinner: null,
}

/**
 * Ardoise du rendu, la même en 3D et en 2D : dit quand tout oublier du match précédent, et quoi montrer entre deux parties.
 * On repart de zéro quand le compteur du moteur recule (nouvelle partie), quand un film commence ou finit, et au retour à l'accueil.
 */
export class Slate {
  private tick = 0
  private film: object | null = null
  private dirty = false
  /** Le moteur reste figé sur la dernière image du match quitté : on l'ignore jusqu'à ce qu'il reparte. */
  private frozen: number | null = null

  /** Retour à l'accueil. */
  home() {
    this.dirty = true
    this.frozen = -1
  }
  /** À chaque image, avec l'état du moteur. Vrai : tout remettre à neuf avant de dessiner. */
  turn(film: object | null, tick: number): boolean {
    const wipe = this.dirty || film !== this.film || tick < this.tick
    this.dirty = false
    this.film = film
    this.tick = tick
    if (this.frozen === -1) this.frozen = tick
    else if (this.frozen !== null && tick !== this.frozen) this.frozen = null
    return wipe
  }
  get resting() {
    return this.frozen !== null
  }
}
