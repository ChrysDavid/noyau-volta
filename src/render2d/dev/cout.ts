/** Coût réel de chaque pièce, tracé compris : `getImageData` force le rendu, qui serait sinon différé. */
import type { ArenaId } from '@/contracts'
import { Boat } from '../boat'
import { Core } from '../core'
import { Echo } from '../echo'
import { Elephant } from '../elephant'
import { Gauge } from '../gauge'
import { Hippo } from '../hippo'
import { hides } from '../look'
import { fade, line, type G } from '../paint'
import { paint, SCENERY } from '../scenery'
import { backdrop } from '../view'
import { Waves } from '../waves'
import { stateOf } from './scenes'

const canvas = document.querySelector('canvas')!, W = canvas.width, H = canvas.height
const g = canvas.getContext('2d', { alpha: false }) as G
const arena = (new URLSearchParams(location.search).get('arena') ?? 'vonkoro') as ArenaId
const k = SCENERY[arena], pair = hides(arena), a = backdrop(W, H), out: Record<string, number> = {}
const median = (l: number[]) => l.sort((x, y) => x - y)[Math.floor(l.length / 2)]!
const measure = (name: string, draw: (i: number) => void) => {
  const l: number[] = []
  for (let i = 0; i < 40; i++) {
    const t = performance.now()
    g.save()
    draw(i)
    g.restore()
    g.getImageData(0, 0, 1, 1)
    l.push(performance.now() - t)
  }
  out[name] = Math.round(median(l) * 100) / 100
}
const stage = (draw: () => void) => {
  g.lineJoin = g.lineCap = 'round'
  g.translate(W / 2, a.deck)
  g.scale(a.s / 100, a.s / 100)
  draw()
}
const d = (await paint(k, a, () => true))!
const waves = new Waves(), boat = new Boat(), core = new Core(), echo = new Echo(), gauge = new Gauge(0)
const actors = [new Elephant(), new Hippo()] as const
const rest = stateOf('idle'), busy = stateOf('chargeBoth'), echoing = stateOf('echo')
const settle = (s: typeof rest) => {
  for (let i = 0; i < 50; i++) {
    actors.forEach((c, j) => c.update(s.players[j as 0]!, { lookX: 1, lookY: 0 }, 1 / 60, false))
    boat.update(s, 0, 1 / 60, false)
    core.update(0, 1 / 60, false)
    gauge.update(s.players[0], 1 / 60)
  }
}
waves.bake(k, a, 1)
measure('rien', () => {})
measure('fond', () => g.drawImage(d.back.canvas, -d.back.x, -d.back.y, W, H, 0, 0, W, H))
measure('plan proche', () => g.drawImage(d.near.canvas, -d.near.x, 0, W, d.near.canvas.height, 0, 0, W, d.near.canvas.height))
measure('avant-plan', () => g.drawImage(d.fore.canvas, -d.fore.x, 0, W, d.fore.canvas.height, 0, d.fore.y, W, d.fore.canvas.height))
measure('vagues arrière', () => waves.draw(g, false, 0, W, H))
measure('vagues avant', () => waves.draw(g, true, 0, W, H))
settle(rest)
measure('coque détaillée', () => stage(() => boat.hull(g, k, true)))
measure('coque simple', () => stage(() => boat.hull(g, k, false)))
measure('piste', () => stage(() => boat.lane(g, rest, 0, true)))
measure('portiques', () => stage(() => boat.gates(g, rest)))
let fine = true
const both = () => stage(() => {
  for (const i of [0, 1] as const) {
    g.save()
    g.translate(i ? 630 : -630, 0)
    if (i) g.scale(-1, 1)
    actors[i].draw(g, pair[i], fine)
    g.restore()
  }
})
measure('champions au repos', both)
fine = false
measure('champions sans ornements', both)
fine = true
settle(busy)
measure('champions en charge', both)
measure('contours de charge', () => stage(() => {
  for (const i of [0, 1] as const) {
    g.save()
    g.translate(i ? 630 : -630, 0)
    if (i) g.scale(-1, 1)
    actors[i].trace(g, (p) => line(g, p, '#f0713a', 24))
    g.restore()
  }
}))
measure('noyau', () => stage(() => { g.translate(0, -142); core.draw(g, true) }))
echo.update(echoing.echo, 1)
measure('écho', () => stage(() => { g.translate(0, -142); echo.draw(g, ',', 'sans-serif', 30, true) }))
measure('jauge', () => stage(() => { g.translate(-600, -350); gauge.draw(g, 1, false) }))
measure('aplat transparent 300 px', () => { g.fillStyle = fade('#102030', 0.4); g.fillRect(100, 100, 300, 300) })
document.querySelector('#o')!.textContent = JSON.stringify(out, null, 1)
Object.assign(window, { cout: out })
document.title = 'ok'
