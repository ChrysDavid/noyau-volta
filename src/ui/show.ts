import type { DemoStage } from '@/game/demo'
import { createDemo } from '@/game/demo'
import { defaultConfig } from '@/contracts/config'
import type { GameEvent, GameState } from '@/contracts'
import type { StateSource } from '@/render'
import type { Feed } from './Signal.vue'

/** Démonstration du stand : les trois gestes, joués par le vrai moteur dans la vraie arène, sans son ni commande. */
export function createShow(onStage: (s: DemoStage) => void, onEnd: () => void): StateSource & { feed: Feed } {
  const demo = createDemo()
  const { tickMs } = defaultConfig
  let stage: DemoStage | null = null
  let acc = 0
  let rest = 1500 // le temps de voir l'écho renversé partir
  const frames = new Set<(s: GameState) => void>(), events = new Set<(e: GameEvent, s: GameState) => void>()
  const on = <T>(all: Set<T>, cb: T) => {
    all.add(cb)
    return () => void all.delete(cb)
  }
  return {
    /** Le signal de parade suit la démonstration comme il suit un match. */
    feed: { onFrame: (cb) => on(frames, cb), onEvent: (cb) => on(events, cb) },
    get prev() {
      return demo.prev
    },
    get state() {
      return demo.state
    },
    advance(ms, emit) {
      acc += Math.min(ms, 100)
      while (acc >= tickMs && !demo.done) {
        acc -= tickMs
        const r = demo.step()
        for (const e of r.events) {
          emit(e)
          events.forEach((f) => f(e, demo.state))
        }
        if (r.stage !== stage) onStage((stage = r.stage))
      }
      frames.forEach((f) => f(demo.state))
      if (!demo.done) return acc / tickMs
      acc = 0
      // Hors de l'image en cours : le rendu lit encore cette source
      if (rest > 0 && (rest -= ms) <= 0) queueMicrotask(onEnd)
      return 1
    },
  }
}
