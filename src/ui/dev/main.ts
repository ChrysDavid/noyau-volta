import type { ArenaId, Quality } from '@/contracts'
import { createRenderer } from '@/render'
import { PRESETS, type Preset } from '@/render/quality'
import { createIntro } from '../intro'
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
  /** L'arbitre se charge juste après la première arène : on l'attend avant de capturer. */
  arena: async (id: ArenaId) => {
    await renderer.setArena(id)
    await new Promise((r) => setTimeout(r, 1500))
  },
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
  /** Introduction figée à l'instant demandé. */
  async intro(ms: number) {
    running = false
    renderer.setView('match')
    renderer.setSource(createIntro(() => undefined, () => undefined, () => undefined))
    for (let t = 0; t < ms; t += 1000 / 60) {
      mock.advance(1000 / 60)
      if (Math.round(t * 0.06) % 30 === 29) await new Promise((r) => requestAnimationFrame(r))
    }
  },
  film: (on: boolean) => on || renderer.setSource(null),
  play(name: SceneName) {
    renderer.setView('match')
    mock.play(name)
    running = true
    last = performance.now()
    requestAnimationFrame(loop)
  },
  stop: () => void (running = false),
  /** Temps GPU réel par image, en ms, avec des réglages forcés sur la qualité moyenne. */
  async gpu(force: Partial<Preset> = {}, count = 90) {
    const g = canvas.getContext('webgl2')!
    const ext = g.getExtension('EXT_disjoint_timer_query_webgl2')
    if (!ext) return null
    const base = { ...PRESETS.medium }
    Object.assign(PRESETS.medium, force)
    renderer.setQuality('medium')
    if (!running) banc.play('match')
    await new Promise((r) => setTimeout(r, 120))
    const waiting: WebGLQuery[] = [], out: number[] = []
    const raw = renderer.render
    renderer.render = (...a) => {
      const id = g.createQuery()!
      g.beginQuery(ext.TIME_ELAPSED_EXT, id)
      raw(...a)
      g.endQuery(ext.TIME_ELAPSED_EXT)
      waiting.push(id)
      while (waiting.length && g.getQueryParameter(waiting[0]!, g.QUERY_RESULT_AVAILABLE)) {
        out.push(g.getQueryParameter(waiting[0]!, g.QUERY_RESULT) / 1e6)
        g.deleteQuery(waiting.shift()!)
      }
    }
    const limit = performance.now() + 9000
    while (out.length < count && performance.now() < limit) await new Promise((r) => setTimeout(r, 50))
    renderer.render = raw
    Object.assign(PRESETS.medium, base)
    out.sort((a, b) => a - b)
    const st = renderer.stats()
    return { ms: +(out[out.length >> 1] ?? 0).toFixed(2), p90: +(out[Math.floor(out.length * 0.9)] ?? 0).toFixed(2), n: out.length, calls: st.drawCalls, tris: st.triangles }
  },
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
