/** Quelles formes d'un champion coûtent le plus ? Chaque appel fill/stroke est mesuré seul, tracé compris. */
import { Elephant } from '../elephant'
import { Hippo } from '../hippo'
import { hides } from '../look'
import type { G } from '../paint'
import { stateOf } from './scenes'

const canvas = document.querySelector('canvas')!, g = canvas.getContext('2d', { alpha: false }) as G
const pair = hides('vonkoro'), rows: { who: string; n: number; op: string; ms: number }[] = []
const s = stateOf('idle')
for (const c of [new Elephant(), new Hippo()] as const) {
  for (let i = 0; i < 40; i++) c.update(s.players[c.id], { lookX: 1, lookY: 0 }, 1 / 60, false)
  const calls: { op: string; run: () => void; m: DOMMatrix }[] = []
  const spy = new Proxy(g, {
    get(t, k) {
      const v = Reflect.get(t, k) as unknown
      if (k === 'fill' || k === 'stroke') return (p: Path2D) => {
        const m = t.getTransform(), style = k === 'fill' ? t.fillStyle : t.strokeStyle, w = t.lineWidth, dash = t.getLineDash()
        calls.push({ op: `${k} ${String(style)} ${k === 'stroke' ? w : ''}`, m, run: () => { t.setTransform(m); t.fillStyle = t.strokeStyle = style; t.lineWidth = w; t.setLineDash(dash); t[k](p) } })
      }
      return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(t) : v
    },
    set: (t, k, v) => Reflect.set(t, k, v),
  })
  g.save()
  g.lineJoin = g.lineCap = 'round'
  g.setTransform(0.795, 0, 0, 0.795, 300, 500)
  c.draw(spy, pair[c.id], true)
  g.restore()
  g.lineJoin = g.lineCap = 'round'
  calls.forEach((call, n) => {
    const t = performance.now()
    for (let i = 0; i < 60; i++) call.run()
    g.getImageData(0, 0, 1, 1)
    rows.push({ who: c.id ? 'eau' : 'terre', n, op: call.op, ms: Math.round(((performance.now() - t) / 60) * 1000) / 1000 })
  })
}
rows.sort((a, b) => b.ms - a.ms)
Object.assign(window, { cout: { total: rows.reduce((a, r) => a + r.ms, 0), appels: rows.length, traits: rows.filter((r) => r.op.startsWith('stroke')).reduce((a, r) => a + r.ms, 0), pires: rows.slice(0, 26).map((r) => `${r.who} ${r.n} ${r.op} ${r.ms}`) } })
document.title = 'ok'
