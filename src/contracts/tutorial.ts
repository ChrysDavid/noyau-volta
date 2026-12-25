import type { GameEngine } from './index'

/** push : relâcher une charge. echo : tenir jusqu'à l'écho. parry : renverser un écho adverse. */
export type TutorialStage = 'push' | 'echo' | 'parry' | 'done'
/** Ce que le joueur doit faire maintenant, ou pourquoi l'essai a raté. */
export type TutorialHint = 'press' | 'hold' | 'release' | 'watch' | 'get-ready' | 'parry-now' | 'too-short' | 'overload' | 'too-early' | 'too-late' | 'success'

/** Moteur réel, adversaire scénarisé : même interface que le jeu, sans compte à rebours ni défaite possible. */
export interface TutorialEngine extends GameEngine {
  readonly stage: TutorialStage
  readonly hint: TutorialHint
  /** Essais ratés de l'étape en cours. */
  readonly misses: number
  /** Passe à l'étape suivante sans la réussir. */
  skip(): void
}
