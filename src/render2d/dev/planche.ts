/** Toutes les attitudes des deux champions, côte à côte. ?arena=vonkoro&poses=idle,charge&w=1900&col=4&t=1 */
import type { ArenaId, PlayerId, PlayerPhase, PlayerState } from '@/contracts'
import { Elephant } from '../elephant'
import { Hippo } from '../hippo'
import { hides } from '../look'

const q = new URLSearchParams(location.search)
const arena = (q.get('arena') ?? 'vonkoro') as ArenaId
const names = (q.get('poses') ?? 'idle,charge,over,push,feint,parry,stun,win,lose').split(',')
const col = Number(q.get('col') ?? 3), who = q.get('who') ?? 'both'
const canvas = document.querySelector('canvas')!
const g = canvas.getContext('2d')!
const cellW = who === 'both' ? 860 : 470, cellH = 400, k = Number(q.get('k') ?? 1)
canvas.width = cellW * col * k
canvas.height = cellH * Math.ceil(names.length / col) * k
g.scale(k, k)
const pair = hides(arena)

const phases: Record<string, readonly [PlayerPhase, number]> = {
  idle: ['idle', 500], charge: ['charging', 1300], over: ['charging', 2440], push: ['recovering', 60], feint: ['feinting', 160], parry: ['parrying', 160], stun: ['stunned', 400], win: ['idle', 0], lose: ['idle', 0],
}
const player = (id: PlayerId, name: string): PlayerState => {
  const [phase, phaseMs] = phases[name] ?? phases.idle!
  return { id, phase, phaseMs, phaseDurationMs: 0, power: 0, echoArmed: name === 'charge' || name === 'over', passiveMs: 0, roundsWon: 0 }
}
names.forEach((name, i) => {
  const x = (i % col) * cellW, y = Math.floor(i / col) * cellH + 350
  for (const Kind of [Elephant, Hippo]) {
    const c = new Kind()
    if (who === 'terre' && c.id === 1) continue
    if (who === 'eau' && c.id === 0) continue
    const p = player(c.id, name)
    c.mood = name === 'win' ? 'victory' : name === 'lose' ? 'defeat' : 'play'
    if (name === 'push') c.onEvent({ type: 'push', player: c.id, power: 1 })
    for (let n = 0; n < (name === 'push' ? 7 : 90); n++) c.update(p, { lookX: 1, lookY: 0.1 }, 1 / 60, false)
    g.save()
    if (c.id === 0) g.translate(x + 180, y)
    else {
      g.translate(x + (who === 'both' ? 660 : 290), y)
      g.scale(-1, 1)
    }
    g.lineJoin = 'round'
    g.lineCap = 'round'
    g.fillStyle = 'rgb(40 60 50 / .28)'
    g.beginPath()
    g.ellipse(0, 2, 170, 20, 0, 0, Math.PI * 2)
    g.fill()
    c.draw(g, pair[c.id], !q.has('simple'))
    if (q.has('trace')) {
      g.lineWidth = 2
      g.strokeStyle = '#fff'
      c.trace(g, (s) => g.stroke(s))
    }
    g.restore()
  }
  g.fillStyle = '#0b2423'
  g.font = '600 20px sans-serif'
  g.fillText(name, x + 14, y - 320)
})
document.title = 'ok'
