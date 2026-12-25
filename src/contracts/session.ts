import type { ArenaId, BotLevel, BotProfile, GameEvent, GameMode, GameRenderer, GameState, InputAdapter } from './index'
import type { TutorialEngine } from './tutorial'

export interface MatchSetup {
  readonly mode: GameMode
  readonly arena: ArenaId
  /** Absent en duel local. */
  readonly bot?: { readonly profile: BotProfile; readonly level: BotLevel }
  /** Index dans `challenges`, pour la progression solo. */
  readonly challenge?: number
}

/** Ce que l'interface (src/ui) pilote. Implémenté dans src/app/session.ts. */
export interface GameSession {
  readonly input: InputAdapter
  readonly state: GameState
  attachRenderer(r: GameRenderer): void
  startMatch(setup: MatchSetup): Promise<void>
  /** Tutoriel jouable. Se termine quand `tutorial.stage` vaut 'done' ; appeler ensuite startMatch ou stop. */
  startTutorial(arena: ArenaId): Promise<void>
  /** Non nul pendant le tutoriel ; à lire dans onFrame. */
  readonly tutorial: TutorialEngine | null
  rematch(): void
  pause(): void
  resume(): void
  /** Quitte le match et revient à l'ambiance de menu. */
  stop(): void
  onEvent(cb: (e: GameEvent, s: GameState) => void): () => void
  /** Appelé une fois par image, après le rendu ; pour un HUD sans réactivité Vue. */
  onFrame(cb: (s: GameState) => void): () => void
  dispose(): void
}
