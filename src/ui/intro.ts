import type { GameEvent, GameState, PlayerAction } from '@/contracts'
import { defaultConfig } from '@/contracts/config'
import { createEngine } from '@/game/core'
import type { CueName, StateSource } from '@/render'

/** Les deux phrases de l'histoire. */
export type IntroLine = 'brothers' | 'referee'

/** Sept secondes : la dispute, coup pour coup, puis l'arbitre qui descend et remet le noyau au centre. */
export const INTRO_MS = 7200
const CUTS: readonly (readonly [ms: number, cue: CueName])[] = [[0, 'earth'], [1500, 'water'], [3050, 'wide'], [4150, 'referee'], [6500, 'wide']]
const REFEREE_AT = 3900
/** Coups échangés, sous le seuil d'écho : le vrai moteur fait bouger le noyau et les champions. */
const MOVES: readonly (readonly [ms: number, action: PlayerAction])[] = [
  [200, { player: 0, type: 'chargeStart' }], [1420, { player: 0, type: 'chargeRelease' }],
  [1450, { player: 1, type: 'chargeStart' }], [2850, { player: 1, type: 'chargeRelease' }],
  [2350, { player: 0, type: 'chargeStart' }], [3380, { player: 0, type: 'chargeRelease' }],
  [3150, { player: 1, type: 'chargeStart' }], [3800, { player: 1, type: 'chargeRelease' }],
]
const ORDERED = [...MOVES].sort((a, b) => a[0] - b[0])

export function createIntro(onLine: (l: IntroLine) => void, onSound: (e: GameEvent) => void, onEnd: () => void): StateSource {
  const engine = createEngine({ ...defaultConfig, countdownMs: 0 })
  engine.start()
  const { tickMs } = defaultConfig
  let state: GameState = engine.state
  let prev = state
  let clock = 0, acc = 0, next = 0
  let line: IntroLine | null = null
  let done = false
  const hush = (s: GameState): GameState => {
    // L'arbitre reprend le noyau : il revient au centre pendant qu'elle descend
    const k = Math.min(Math.max((clock - REFEREE_AT) / 700, 0), 1)
    return k > 0 ? { ...s, echo: null, core: { ...s.core, position: s.core.position * (1 - k * k * (3 - 2 * k)), velocity: 0 } } : s
  }
  return {
    get prev() {
      return prev
    },
    get state() {
      return state
    },
    get cue() {
      let c: CueName = 'earth'
      for (const [ms, name] of CUTS) if (clock >= ms) c = name
      return c
    },
    get referee() {
      return clock >= REFEREE_AT
    },
    advance(ms, emit) {
      if (done) return 1
      acc += Math.min(ms, 100)
      while (acc >= tickMs) {
        acc -= tickMs
        clock += tickMs
        const actions: PlayerAction[] = []
        while (next < ORDERED.length && ORDERED[next]![0] <= clock) actions.push(ORDERED[next++]![1])
        prev = state
        const events = engine.step(actions)
        state = hush(engine.state)
        for (const e of events) {
          if (e.type !== 'push' && e.type !== 'charge-start') continue
          emit(e)
          onSound(e)
        }
      }
      const l: IntroLine = clock < REFEREE_AT + 300 ? 'brothers' : 'referee'
      if (l !== line) queueMicrotask(() => onLine(l))
      line = l
      if (clock >= INTRO_MS) {
        done = true
        queueMicrotask(onEnd)
      }
      return acc / tickMs
    },
  }
}
