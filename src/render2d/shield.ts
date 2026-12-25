import type { GameEvent, PlayerId, PlayerState } from '@/contracts'
import { TEAM } from '@/render/layout'
import { damp } from '@/render/util'
import { fade, fill, gouge, line, NIGHT, type G } from './paint'

/** Dessiné pour le camp gauche, tourné vers +x, pied à l'origine (centimètres). */
const earth = () => {
  // Muraille de dalles hexagonales, légèrement bombée vers l'adversaire
  const slabs: { p: Path2D; x: number; y: number }[] = []
  const R = 35, dy = R * Math.sqrt(3)
  for (let c = 0; c < 3; c++) {
    for (let r = 0; r < 4; r++) {
      const y = -34 - r * dy - (c % 2 ? dy / 2 : 0), bow = 26 * (1 - ((y + 128) / 128) ** 2), x = (c - 1) * R * 1.52 + bow
      if (y < -262) continue
      const p = new Path2D()
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3
        const px = x + Math.cos(a) * (R - 2.5), py = y + Math.sin(a) * (R - 2.5)
        if (i) p.lineTo(px, py)
        else p.moveTo(px, py)
      }
      p.closePath()
      slabs.push({ p, x, y })
    }
  }
  return slabs
}
const water = () => ({
  sheet: new Path2D('M-34 14C-22-60-26-130-58-196C-70-222-60-250-30-262C28-250 62-196 66-128C68-70 54-20 40 14Z'),
  curl: new Path2D('M-30-262C-74-262-100-236-96-206C-92-184-70-180-62-194C-72-196-76-206-70-216C-62-230-44-232-30-224C-22-236-22-250-30-262Z'),
  lines: (() => {
    const p = new Path2D()
    gouge(p, 26, 8, 30, -190, 5, -22)
    gouge(p, 4, 10, 2, -210, 4, -22)
    gouge(p, -16, 8, -30, -170, 3.4, -14)
    gouge(p, 46, -30, 50, -150, 3.4, -9)
    return p
  })(),
})

/** Parade : visible exactement pendant la fenêtre active, puis se brise ou s'illumine. */
export class Shield {
  private on = 0
  private win = 0
  private miss = 0
  private t = 0
  private slabs = earth()
  private wave = water()
  constructor(readonly id: PlayerId) {}

  onEvent(e: GameEvent) {
    if (!('player' in e) || e.player !== this.id) return
    if (e.type === 'echo-reversed' || e.type === 'echo-dissipated') this.win = 1
    if (e.type === 'parry-miss') this.miss = 1
    if (e.type === 'parry-start') this.win = this.miss = 0
  }

  reset() {
    this.on = this.win = this.miss = 0
  }

  update(p: PlayerState, dt: number) {
    this.t += dt
    const up = p.phase === 'parrying'
    this.on = up ? damp(this.on, 1, 60, dt) : damp(this.on, 0, this.win > 0.1 ? 7 : 30, dt)
    this.win = damp(this.win, 0, 4.5, dt)
    this.miss = damp(this.miss, 0, 6, dt)
  }

  draw(g: G) {
    const a = Math.max(this.on, this.win)
    if (a > 0.03) {
      const grow = 1 + this.win * 0.16
      g.save()
      g.scale(grow, grow * (0.55 + 0.45 * this.on + 0.45 * (1 - this.on) * this.win))
      g.globalAlpha = Math.min(a * 1.2, 1)
      if (this.id === 0) {
        const all = new Path2D()
        for (const s of this.slabs) all.addPath(s.p)
        line(g, all, NIGHT, 10)
        fill(g, all, fade(this.win > 0.25 ? '#ffe2b0' : '#e8642f', 0.92))
        line(g, all, '#ffd9a0', 4)
        const cut = new Path2D()
        for (const s of this.slabs) gouge(cut, s.x - 14, s.y + 10, s.x + 10, s.y - 14, 2.6)
        fill(g, cut, '#ffbf80')
      } else {
        const { sheet, curl, lines } = this.wave
        line(g, sheet, NIGHT, 11)
        line(g, curl, NIGHT, 11)
        fill(g, sheet, fade(this.win > 0.25 ? '#d5fff6' : TEAM[1], 0.92))
        fill(g, curl, '#e9fffb')
        fill(g, lines, '#d5fff6')
        line(g, sheet, '#d5fff6', 4)
      }
      g.restore()
    }
    if (this.miss > 0.04) {
      // Raté : les éclats tombent
      const p = new Path2D(), k = 1 - this.miss
      for (let i = 0; i < 6; i++) {
        const x = -44 + i * 20 + k * (i - 2.5) * 22, y = -210 + (i * 67) % 150 + k * k * 210, r = 15 * this.miss + 3
        p.moveTo(x - r, y + r * 0.5); p.lineTo(x, y - r); p.lineTo(x + r, y + r * 0.3); p.closePath()
      }
      line(g, p, NIGHT, 5)
      fill(g, p, this.id ? '#8fe3da' : '#e8895a')
    }
  }
}
