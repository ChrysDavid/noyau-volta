import type { ArenaId, Quality } from '@/contracts'
import { createRenderer } from '@/render'
import { createMock, type SceneName } from './mock'

/**
 * Page d'essai du rendu seul : /src/ui/dev/index.html?arena=vonkoro&scene=match&quality=medium
 * Sans `scene`, la page attend les ordres du script de capture (window.banc).
 */
const q = new URLSearchParams(location.search)
const canvas = document.createElement('canvas')
canvas.id = 'banc'
document.body.append(canvas)
const renderer = createRenderer(canvas)
const mock = createMock(false)
mock.attachRenderer(renderer)

const fit = () => renderer.resize(innerWidth, innerHeight, Number(q.get('dpr')) || devicePixelRatio)
addEventListener('resize', fit)
fit()
renderer.setQuality((q.get('quality') as Quality) ?? 'medium')

let running = false
const frames: number[] = []
let last = 0
const loop = (now: number) => {
  if (!running) return
  requestAnimationFrame(loop)
  const ms = Math.min(now - last, 100)
  last = now
  frames.push(ms)
  if (mock.done) mock.rematch()
  mock.advance(ms)
}

const banc = {
  renderer,
  mock,
  arena: (id: ArenaId) => renderer.setArena(id),
  quality: (v: Quality) => renderer.setQuality(v),
  /** Rejoue la scène jusqu'à son instant clé, puis fige l'image. */
  async shot(name: SceneName | 'menu') {
    running = false
    if (name === 'menu') {
      renderer.setView('menu')
      for (let i = 0; i < 90; i++) mock.advance(33)
      return
    }
    renderer.setView('match')
    mock.play(name)
    for (let i = 0; !mock.done && i < 4000; i++) {
      mock.advance(1000 / 60)
      if (i % 30 === 29) await new Promise((r) => requestAnimationFrame(r))
    }
  },
  play(name: SceneName) {
    renderer.setView('match')
    mock.play(name)
    running = true
    last = performance.now()
    requestAnimationFrame(loop)
  },
  stop: () => void (running = false),
  /** Images par seconde réelles pendant `s` secondes. */
  async measure(s: number) {
    if (!running) banc.play('match')
    await new Promise((r) => setTimeout(r, 700))
    frames.length = 0
    await new Promise((r) => setTimeout(r, s * 1000))
    const f = [...frames].sort((a, b) => a - b)
    const sum = f.reduce((a, b) => a + b, 0)
    return { fps: +((f.length / sum) * 1000).toFixed(1), p95: +(f[Math.floor(f.length * 0.95)] ?? 0).toFixed(1), max: +(f.at(-1) ?? 0).toFixed(1), ...renderer.stats() }
  },
}
declare global {
  interface Window {
    banc: typeof banc
    pret: Promise<void>
  }
}
window.banc = banc
window.pret = renderer.setArena((q.get('arena') as ArenaId) ?? 'vonkoro').then(() => {
  const scene = q.get('scene') as SceneName | null
  if (scene) banc.play(scene)
})
