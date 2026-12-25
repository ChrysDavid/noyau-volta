import { inject, type InjectionKey } from 'vue'
import type { AudioEngine, Progress, PwaService, Settings, Store } from '@/contracts'
import type { GameSession } from '@/contracts/session'
import type { ArenaRenderer } from '@/render'

/** Ce que tous les écrans partagent. `settings` et `progress` sont des copies réactives du stockage. */
export interface Game {
  session: GameSession
  audio: AudioEngine
  store: Store
  pwa: PwaService
  settings: Settings
  progress: Progress
  renderer(): ArenaRenderer | null
  save(patch: Partial<Settings>): void
  sync(): void
}
export const GAME: InjectionKey<Game> = Symbol('jeu')
export const useGame = () => inject(GAME)!
