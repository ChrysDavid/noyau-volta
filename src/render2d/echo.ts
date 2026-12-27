import type { EchoState, GameEvent } from '@/contracts'
import { defaultConfig } from '@/contracts/config'
import { LANE, TEAM } from '@/render/layout'
import { damp } from '@/render/util'
import { CORE_A, CORE_B } from './core'
import { fade, KAOLIN, line, NIGHT, type G } from './paint'

/** Rayon de l'impact autour du noyau (centimètres). */
const LAND = 98

/**
 * L'écho du noyau montre sa direction et le déplacement prévu. Le repère de parade temporel est unique : Signal.vue sur le champion humain menacé.
 */
export class Echo {
  private alpha = 0
  private flip = 0
  private burst = 0
  private t = 0
  private last: { dir: 1 | -1; ms: number; total: number; power: number } = { dir: 1, ms: 0, total: 1500, power: 0 }

  onEvent(e: GameEvent) {
    if (e.type === 'echo-reversed') this.flip = 1
    if (e.type === 'echo-fired' || e.type === 'echo-dissipated') this.burst = 1
  }

  reset() {
    this.alpha = this.flip = this.burst = this.last.ms = 0
  }

  update(e: EchoState | null, dt: number) {
    this.t += dt
    this.alpha = damp(this.alpha, e ? 1 : 0, e ? 18 : 16, dt)
    this.flip = damp(this.flip, 0, 6, dt)
    this.burst = damp(this.burst, 0, 5, dt)
    if (e) this.last = { dir: e.dir, ms: e.remainingMs, total: e.totalMs, power: e.power }
    else this.last.ms = Math.max(0, this.last.ms - dt * 1000)
  }

  /** Dessine autour du noyau, en centimètres. Le temps est représenté uniquement par le repère de parade. */
  draw(g: G, detail: boolean) {
    const { last, t } = this, team = TEAM[last.dir > 0 ? 0 : 1]
    if (this.burst > 0.03) {
      const r = LAND + (1 - this.burst) * 210, ring = new Path2D()
      ring.arc(0, 0, r, 0, Math.PI * 2)
      line(g, ring, fade(team, Math.min(this.burst * 1.6, 1)), 20 * this.burst)
      line(g, ring, fade('#ffffff', this.burst), 7 * this.burst)
    }
    if (this.alpha < 0.03) return
    g.save()
    g.globalAlpha = Math.min(this.alpha * 1.1, 1)
    // Chevrons vers la destination, qui s'allument à la suite
    for (let i = 0; i < 3; i++) {
      const on = 1 - Math.min(Math.abs((((t * 1.5 - i * 0.22 - this.flip) % 1) + 1) % 1 - 0.5) * 2, 1), x = (132 + i * 31) * last.dir, c = new Path2D()
      c.moveTo(x, -26)
      c.lineTo(x + 21 * last.dir, 0)
      c.lineTo(x, 26)
      line(g, c, NIGHT, 20)
      line(g, c, on > 0.45 ? '#fff4d0' : team, 11)
    }
    // Contour du noyau là où l'écho l'enverrait
    const shift = last.power * defaultConfig.charge.fullTravel * LANE * 100 * last.dir, ghost = new Path2D()
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + ((t * 0.5) % 1) * last.dir, b = a + 0.22
      ghost.moveTo(shift + Math.cos(a) * CORE_A, Math.sin(a) * CORE_B)
      ghost.lineTo(shift + Math.cos(b) * CORE_A, Math.sin(b) * CORE_B)
    }
    if (detail) line(g, ghost, fade(NIGHT, 0.75), 10)
    line(g, ghost, KAOLIN, 5)
    g.restore()
  }
}
