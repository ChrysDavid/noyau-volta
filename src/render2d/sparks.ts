import { dice, fill, type G } from './paint'

type Kind = 'chip' | 'drop' | 'petal' | 'mote' | 'puff'
interface Spark {
  kind: Kind
  tone: number
  x: number
  y: number
  vx: number
  vy: number
  size: number
  age: number
  life: number
  spin: number
}
/** Une couleur par ton : toutes les particules d'un ton partent en un seul aplat. */
const TONES = ['#e8642f', '#ffb25e', '#22c3bc', '#c9fff5', '#fff3cf', '#d23c2a', '#ffcf4d', '#8d6a48'] as const
const GRAVITY: Record<Kind, number> = { chip: 1150, drop: 1250, petal: 120, mote: 0, puff: -40 }

/** Éclats, gouttes et pétales : petits triangles de papier, en mètres-centimètres du plateau. */
export class Sparks {
  budget = 150
  calm = false
  private live: Spark[] = []
  private r = dice(77)

  private add(s: Omit<Spark, 'age' | 'spin'>) {
    if (this.live.length >= this.budget) this.live.shift()
    this.live.push({ ...s, age: 0, spin: this.r.in(0, 6) })
  }
  /** Gerbe : `dir` 0 = en éventail vers le haut. */
  burst(kind: Kind, tones: readonly number[], n: number, x: number, y: number, dir: number, force: number, size = 9) {
    const { r } = this
    if (this.calm) n = Math.ceil(n * 0.3)
    for (let i = 0; i < n; i++) {
      const v = force * r.in(0.35, 1.1)
      this.add({ kind, tone: r.pick(tones), x: x + r.in(-14, 14), y: y + r.in(-14, 14), vx: dir * v + r.in(-0.45, 0.45) * force, vy: -r.in(0.2, 0.95) * force * (dir ? 0.62 : 1), size: size * r.in(0.6, 1.4), life: kind === 'petal' ? r.in(1.6, 3) : r.in(0.35, 0.8) })
    }
  }

  update(dt: number) {
    for (const s of this.live) {
      s.age += dt
      s.vy += GRAVITY[s.kind] * dt
      if (s.kind === 'petal') {
        s.vx = s.vx * (1 - 1.6 * dt) + Math.sin(s.age * 5 + s.spin) * 90 * dt
        s.vy = Math.min(s.vy * (1 - 1.9 * dt), 150)
      }
      s.x += s.vx * dt
      s.y += s.vy * dt
    }
    this.live = this.live.filter((s) => s.age < s.life)
  }

  draw(g: G) {
    if (!this.live.length) return
    const by: (Path2D | undefined)[] = []
    for (const s of this.live) {
      const p = (by[s.tone] ??= new Path2D()), k = 1 - s.age / s.life, z = s.size * Math.min(k * 2.4, 1)
      if (s.kind === 'drop') {
        // Goutte étirée dans le sens de sa course
        const v = Math.hypot(s.vx, s.vy) || 1, c = (s.vx / v) * z, d = (s.vy / v) * z
        p.moveTo(s.x + c * 1.5, s.y + d * 1.5); p.lineTo(s.x - d * 0.55, s.y + c * 0.55); p.lineTo(s.x - c * 1.9, s.y - d * 1.9); p.lineTo(s.x + d * 0.55, s.y - c * 0.55); p.closePath()
      } else if (s.kind === 'petal') {
        const a = s.spin + s.age * 4, c = Math.cos(a) * z, d = Math.sin(a) * z, f = Math.abs(Math.sin(s.age * 6 + s.spin)) * 0.7 + 0.2
        p.moveTo(s.x + c, s.y + d)
        p.quadraticCurveTo(s.x - d * f * 1.3, s.y + c * f * 1.3, s.x - c, s.y - d)
        p.quadraticCurveTo(s.x + d * f * 1.3, s.y - c * f * 1.3, s.x + c, s.y + d)
      } else {
        const a = s.spin + s.age * 9
        for (let i = 0; i < 3; i++) {
          const b = a + i * 2.1, q = i === 1 ? 0.6 : 1
          if (i) p.lineTo(s.x + Math.cos(b) * z * q, s.y + Math.sin(b) * z * q)
          else p.moveTo(s.x + Math.cos(b) * z, s.y + Math.sin(b) * z)
        }
        p.closePath()
      }
    }
    by.forEach((p, i) => p && fill(g, p, TONES[i]!))
  }

  get count() {
    return this.live.length
  }
  clear() {
    this.live = []
  }
}
