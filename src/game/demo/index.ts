import type { GameEvent, GameState, PlayerAction } from '@/contracts'
import { defaultConfig, type GameConfig } from '@/contracts/config'
import { createEngine } from '@/game/core'

export type DemoStage = 'charge' | 'echo' | 'parry'

export interface DemoStepResult {
  readonly events: readonly GameEvent[]
  readonly stage: DemoStage
}

export interface Demo {
  readonly state: GameState
  readonly prev: GameState
  readonly done: boolean
  readonly stage: DemoStage
  step(): DemoStepResult
  reset(): void
}

const DEMO_CONFIG: GameConfig = {
  ...defaultConfig,
  countdownMs: 0,
}

const ECHO_STAGE_TICK = 101
const PARRY_STAGE_TICK = 341
/** 660 pas à 60 Hz = 11,0 s (sous la limite de 15 s). */
const TOTAL_TICKS = 660

const SCRIPTED_ACTIONS: ReadonlyMap<number, readonly PlayerAction[]> = new Map([
  // Étape 'charge' : joueur 0 charge moyennement (45 pas = 750 ms) et pousse
  [12, [{ player: 0, type: 'chargeStart' }]],
  [57, [{ player: 0, type: 'chargeRelease' }]],

  // Étape 'echo' : joueur 0 charge longtemps (102 pas = 1700 ms), l'écho se programme puis se déclenche au pas 300
  [108, [{ player: 0, type: 'chargeStart' }]],
  [210, [{ player: 0, type: 'chargeRelease' }]],

  // Étape 'parry' : joueur 1 charge longtemps (102 pas = 1700 ms), joueur 0 pare l'écho (pas 533) et le renverse au pas 540
  [348, [{ player: 1, type: 'chargeStart' }]],
  [450, [{ player: 1, type: 'chargeRelease' }]],
  [533, [{ player: 0, type: 'parry' }]],
])

const EMPTY_ACTIONS: readonly PlayerAction[] = []

function stageForTick(tick: number): DemoStage {
  if (tick < ECHO_STAGE_TICK) return 'charge'
  if (tick < PARRY_STAGE_TICK) return 'echo'
  return 'parry'
}

export function createDemo(): Demo {
  const engine = createEngine(DEMO_CONFIG)
  engine.start()

  let prevState: GameState = engine.state
  let currentState: GameState = engine.state
  let currentStage: DemoStage = 'charge'
  let isDone = false

  const reset = (): void => {
    engine.start()
    prevState = engine.state
    currentState = engine.state
    currentStage = 'charge'
    isDone = false
  }

  const step = (): DemoStepResult => {
    if (isDone) {
      prevState = currentState
      return { events: [], stage: currentStage }
    }

    const nextTick = currentState.tick + 1
    const actions = SCRIPTED_ACTIONS.get(nextTick) ?? EMPTY_ACTIONS

    prevState = currentState
    const events = engine.step(actions)
    currentState = engine.state
    currentStage = stageForTick(currentState.tick)

    if (currentState.tick >= TOTAL_TICKS) {
      isDone = true
    }

    return { events, stage: currentStage }
  }

  return {
    get state() {
      return currentState
    },
    get prev() {
      return prevState
    },
    get done() {
      return isDone
    },
    get stage() {
      return currentStage
    },
    step,
    reset,
  }
}
