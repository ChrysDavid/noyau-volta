import type { EchoState, GameEvent } from '@/contracts'
import { defaultConfig } from '@/contracts/config'
import { PRESS_MS } from '@/render/cue'
import { LANE, TEAM } from '@/render/layout'
import { clamp, damp } from '@/render/util'
import { CORE_A, CORE_B } from './core'
import { fade, fill, KAOLIN, line, NIGHT, type G } from './paint'

/** Rayon où l'anneau rejoint le noyau, et vitesse de fermeture : les mêmes qu'en 3D (centimètres). */
const LAND = 98
const CLOSING = 95

/** Couronne de lames découpées. `w` : demi-épaisseur, `span` : part pleine de chaque pas. */
function blades(R: number, w: number, n: number, span: number, turn: number) {
  const p = new Path2D(), step = (Math.PI * 2) / n, half = (step * span) / 2
  for (let i = 0; i < n; i++) {
    const a = i * step + turn, c0 = Math.cos(a - half), s0 = Math.sin(a - half), c = Math.cos(a), s = Math.sin(a), c1 = Math.cos(a + half), s1 = Math.sin(a + half), o = R + w, q = R - w
    p.moveTo(c0 * o, s0 * o); p.lineTo(c * o, s * o); p.lineTo(c1 * o, s1 * o); p.lineTo(c1 * q, s1 * q); p.lineTo(c * q, s * q); p.lineTo(c0 * q, s0 * q); p.closePath()
  }
  return p
}

/**
 * L'écho : un anneau fantôme en tirets se referme sur le noyau ; quand il le touche, la poussée part.
 * Lisible sans couleur : taille de l'anneau (quand), chevrons (où), contour pointillé (jusqu'où), secondes en chiffres.
 */
export class Echo {
  private alpha = 0
  private flip = 0
  private burst = 0
  private t = 0
  private last: { dir: 1 | -1; ms: number; total: number; power: number } = { dir: 1, ms: 0, total: 1500, power: 0 }
  private digits = ''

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

  /** Dessine autour du noyau, en centimètres. `min` : hauteur minimale des chiffres, pour rester lisible sur téléphone. */
  draw(g: G, comma: string, font: string, min: number, detail: boolean) {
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
    const R = LAND + (last.ms / 1000) * CLOSING, now = last.ms <= PRESS_MS
    if (now) {
      const ring = new Path2D()
      ring.arc(0, 0, R, 0, Math.PI * 2)
      // Dernier temps : trait plein et épais
      line(g, ring, NIGHT, 21)
      line(g, ring, team, 15)
      line(g, ring, '#fff', 6)
    } else {
      const turn = (t * 0.34 - this.flip * 0.9) * last.dir
      fill(g, blades(R, 9.5, 20, 0.7, turn), fade(NIGHT, 0.85))
      fill(g, blades(R, 5.4, 20, 0.62, turn), team)
      if (detail) fill(g, blades(R + 17, 1.7, 20, 0.62, turn), KAOLIN)
    }
    // Anneau d'arrivée et part de temps restante
    const land = new Path2D(), arc = new Path2D()
    land.arc(0, 0, LAND, 0, Math.PI * 2)
    arc.arc(0, 0, LAND, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(last.ms / last.total))
    line(g, land, fade(NIGHT, 0.6), 7)
    line(g, arc, NIGHT, 13)
    line(g, arc, '#fff4d0', 7)
    // Chevrons vers la destination, qui s'allument à la suite
    for (let i = 0; i < 3; i++) {
      const on = 1 - Math.min(Math.abs((((t * 1.5 - i * 0.22) % 1) + 1) % 1 - 0.5) * 2, 1), x = (132 + i * 31) * last.dir, c = new Path2D()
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
    // Secondes restantes
    const v = Math.max(last.ms, 0) / 1000 + 0.0499, text = `${Math.floor(v)}${comma}${Math.floor((v % 1) * 10)}`
    if (text !== this.digits) this.digits = text
    const size = Math.max(64, min), y = -LAND - size * 0.62
    g.font = `800 ${size}px ${font}`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    const plate = new Path2D(), w = size * 1.02, h = size * 0.54
    plate.moveTo(-w, -h * 0.82 + y); plate.lineTo(w * 0.94, -h + y); plate.lineTo(w, h * 0.86 + y); plate.lineTo(-w * 0.95, h + y); plate.closePath()
    fill(g, plate, fade(NIGHT, 0.9))
    line(g, plate, team, 4)
    g.fillStyle = now ? '#ffffff' : '#fff4d0'
    g.fillText(this.digits, 0, y + size * 0.05)
    g.restore()
  }
}
