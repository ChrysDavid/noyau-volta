import { inject, type InjectionKey } from 'vue'
import type { AudioEngine, Progress, PwaService, Settings, Store } from '@/contracts'
import type { GameSession } from '@/contracts/session'
import type { ArenaRenderer } from '@/render'
import type { Moments } from './highlight'

/** Ce que tous les écrans partagent. `settings` et `progress` sont des copies réactives du stockage. */
export interface Game {
  session: GameSession
  audio: AudioEngine
  store: Store
  pwa: PwaService
  settings: Settings
  progress: Progress
  /** Faits marquants du match en cours. */
  moments: Moments
  renderer(): ArenaRenderer | null
  /** Vrai quand l'arène est dessinée en 2D. */
  flat(): boolean
  save(patch: Partial<Settings>): void
  sync(): void
}
export const GAME: InjectionKey<Game> = Symbol('jeu')
export const useGame = () => inject(GAME)!
