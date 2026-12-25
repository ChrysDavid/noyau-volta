import { TEAM } from '@/render/layout'
import { clamp, damp, Spring } from '@/render/util'
import { fade, fill, line, mix, NIGHT, type G } from './paint'

/** Demi-axes du noyau, en centimètres. */
export const CORE_A = 72
export const CORE_B = 51
const BANDS = 4, WIDE = 0.62, TWIST = 1.5, N = 14

/**
 * Le noyau : une turbine de lumière. Les pales sont calculées sur l'ellipsoïde, face avant seulement,
 * donc sans masque ni image tournée.
 */
export class Core {
  /** Écrasement à l'impact et inclinaison. */
  private squash = new Spring(0, 300, 13)
  private tilt = new Spring(0, 120, 11)
  private spin = 0
  private rate = 1.2
  private flash = 0
  private side: 0 | 1 = 0
  private t = 0

  hit(dir: 1 | -1, power: number) {
    this.squash.kick(4.6 * power)
    this.tilt.kick(dir * 2.8 * power)
    this.flash = Math.max(this.flash, 0.5 + power * 0.5)
    this.side = dir > 0 ? 0 : 1
  }

  reset() {
    this.squash.set(0)
    this.tilt.set(0)
    this.flash = 0
    this.rate = 1.1
  }

  update(vel: number, dt: number, calm: boolean) {
    this.t += dt
    const speed = Math.abs(vel)
    this.rate = damp(this.rate, (calm ? 0.5 : 1.1) + Math.min(speed, 1.6) * 7, 5, dt)
    this.spin += this.rate * dt * (vel < 0 ? -1 : 1)
    this.squash.step(calm ? 0 : clamp(speed * 0.1, 0, 0.12), dt)
    this.tilt.step(calm ? 0 : clamp(vel * 0.12, -0.2, 0.2), dt)
    this.flash = damp(this.flash, 0, 6, dt)
  }

  /** Dessine le noyau centré sur l'origine, en centimètres. */
  draw(g: G, detail: boolean) {
    const q = this.squash.x, sx = 1 + q, sy = 1 - q * 0.8, A = CORE_A, B = CORE_B
    g.save()
    g.rotate(this.tilt.x)
    g.scale(sx, sy)
    const rod = new Path2D('M-3.5-74L3.5-74L3.5 74L-3.5 74Z')
    line(g, rod, NIGHT, 5)
    fill(g, rod, '#4a5450')
    const shell = new Path2D()
    shell.moveTo(-A, 0)
    shell.bezierCurveTo(-A * 0.86, -B * 0.92, -A * 0.4, -B * 1.08, 0, -B * 1.08)
    shell.bezierCurveTo(A * 0.4, -B * 1.08, A * 0.86, -B * 0.92, A, 0)
    shell.bezierCurveTo(A * 0.86, B * 0.92, A * 0.4, B * 1.08, 0, B * 1.08)
    shell.bezierCurveTo(-A * 0.4, B * 1.08, -A * 0.86, B * 0.92, -A, 0)
    shell.closePath()
    line(g, shell, NIGHT, 17)
    fill(g, shell, this.flash > 0.04 ? mix('#ffe9a8', '#ffffff', this.flash) : '#ffe9a8')
    if (detail) {
      const heart = new Path2D()
      heart.ellipse(-4, -6, A * 0.62, B * 0.62, 0, 0, Math.PI * 2)
      fill(g, heart, '#fffbea')
    }
    // Pales : bandes hélicoïdales sombres, visibles seulement devant
    const blades = new Path2D(), H = Math.PI / 2
    for (let i = 0; i < BANDS; i++) {
      const base = ((this.spin + (i * Math.PI * 2) / BANDS) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2)
      for (const turn of [-Math.PI * 2, 0]) {
        const up: number[] = [], low: number[] = []
        for (let j = 0; j <= N; j++) {
          const v = (j / N) * 2 - 1, r = B * 1.04 * Math.sqrt(Math.max(1 - v * v * 0.98, 0)), a = base + turn + v * TWIST
          const y0 = clamp(a, -H, H), y1 = clamp(a + WIDE, -H, H)
          if (y1 - y0 < 0.02) continue
          up.push(v * A * 0.99, r * Math.sin(y0))
          low.push(v * A * 0.99, r * Math.sin(y1))
        }
        if (up.length < 4) continue
        blades.moveTo(up[0]!, up[1]!)
        for (let j = 2; j < up.length; j += 2) blades.lineTo(up[j]!, up[j + 1]!)
        for (let j = low.length - 2; j >= 0; j -= 2) blades.lineTo(low[j]!, low[j + 1]!)
        blades.closePath()
      }
    }
    fill(g, blades, '#1d3a3c')
    line(g, shell, '#2b3a38', 7)
    const caps = new Path2D('M-81-13L-66-18L-66 18L-81 13ZM81-13L66-18L66 18L81 13ZM-9-61L9-61L6-50L-6-50ZM-9 61L9 61L6 50L-6 50Z')
    line(g, caps, NIGHT, 4)
    fill(g, caps, '#c88a4a')
    const shine = new Path2D()
    shine.moveTo(-A * 0.7, -B * 0.62)
    shine.quadraticCurveTo(-A * 0.36, -B * 0.98, A * 0.06, -B * 0.97)
    line(g, shine, fade('#fffdf0', 0.85), 3.4)
    g.restore()
    if (this.flash > 0.05) {
      const ring = new Path2D()
      ring.ellipse(0, 0, A * (1.2 + (1 - this.flash) * 0.9), B * (1.35 + (1 - this.flash) * 1.1), 0, 0, Math.PI * 2)
      line(g, ring, TEAM[this.side], 15 * this.flash)
      line(g, ring, '#fff', 6 * this.flash)
    }
  }
}
