/** Rendu 2D seul, sur des scènes figées. `banc.shot('echo')` prépare une image, `banc.run()` anime en continu. */
import type { ArenaId } from '@/contracts'
import { createRenderer2D } from '..'
import { SCENES, stateOf } from './scenes'

const q = new URLSearchParams(location.search)
const canvas = document.querySelector('canvas')!
const r = createRenderer2D(canvas)
const FRAME = 1000 / 60

const fit = () => r.resize(innerWidth, innerHeight, devicePixelRatio)
const low = innerHeight < 500
r.setInsets({ top: low ? 0.05 : 0.02, bottom: low ? 0.1 : 0.04, left: 0, right: 0 })
fit()
addEventListener('resize', fit)
const banc = {
  renderer: r,
  scenes: Object.keys(SCENES),
  arena: (id: ArenaId) => r.setArena(id),
  /** Joue les deux secondes qui précèdent la scène, sans attendre, puis s'arrête sur l'image. */
  shot(name: string) {
    const s = SCENES[name]!
    r.setView(s.view ?? 'match')
    r.onEvent({ type: 'countdown', value: 3 })
    const lead = 2600, events = [...(s.events ?? [])]
    for (let ms = lead; ms >= 0; ms -= FRAME) {
      while (events.length && events[0]![0] >= ms) r.onEvent(events.shift()![1])
      const st = stateOf(name, ms)
      r.render(st, st, 1, FRAME)
    }
  },
  run(name = 'idle') {
    let last = performance.now()
    const loop = (t: number) => {
      const st = stateOf(name)
      r.render(st, st, 1, t - last)
      last = t
      requestAnimationFrame(loop)
    }
    requestAnimationFrame(loop)
  },
}
Object.assign(window, { banc })
if (q.has('calm')) r.setReducedMotion(true)
if (q.get('quality')) r.setQuality(q.get('quality') as 'low')
await document.fonts.load("800 40px Anybody")
await banc.arena((q.get('arena') ?? 'vonkoro') as ArenaId)
document.title = 'ok'
