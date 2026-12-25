import type { Scenery } from './scenery'
import type { Area } from './view'
import { sheet, toss } from './scenery/kit'
import { dice, fade, fill, gouge, line, mix, type G } from './paint'

/**
 * Rangs de vagues découpées qui glissent en sens opposés, comme une mer de théâtre.
 * Chaque rang est peint une fois sur une bande plus large que l'écran, puis recopié à une position entière.
 */
interface Row {
  strip: HTMLCanvasElement
  /** Longueur du motif : au-delà, la bande se répète. */
  period: number
  y: number
  speed: number
  bob: number
  phase: number
  front: boolean
}

export class Waves {
  private rows: Row[] = []
  private t = 0

  bake(k: Scenery, { w, h, s, deck }: Area, amount: number) {
    this.dispose()
    const r = dice(k.seed * 53)
    /** `z` grossit le motif : les rangs proches du spectateur sont plus grands. */
    const add = (y: number, tone: number, front: boolean, depth: number, z = 1) => {
      const period = Math.round((1.5 + tone * 0.3) * s * z), crest = Math.round((0.13 + tone * 0.02) * s * z)
      const height = Math.ceil(front ? Math.min(depth, h - y + crest) + crest : depth + crest * 2), strip = sheet(w + period, Math.max(height, crest * 3))
      const g = strip.getContext('2d') as G
      const color = k.waves[Math.min(tone, k.waves.length - 1)]!, thin = Math.max(crest * 0.085, 1)
      const edge = new Path2D(), body = new Path2D(), marks = new Path2D(), foam = new Path2D()
      const top = crest * 1.35
      body.moveTo(0, height)
      body.lineTo(0, top)
      edge.moveTo(0, top)
      for (let x = 0; x < strip.width; x += period) {
        // Deux crêtes inégales par motif, penchées vers la droite
        for (const [a, b, c] of [[0, 0.58, 1], [0.58, 1, 0.66]] as const) {
          const x0 = x + a * period, x1 = x + b * period, l = x1 - x0, ch = crest * c
          for (const p of [body, edge]) {
            p.bezierCurveTo(x0 + l * 0.34, top + ch * 0.2, x0 + l * 0.46, top - ch * 0.95, x0 + l * 0.72, top - ch)
            p.bezierCurveTo(x0 + l * 0.86, top - ch * 0.98, x0 + l * 0.9, top - ch * 0.1, x1, top)
          }
          gouge(foam, x0 + l * 0.42, top - ch * 0.34, x0 + l * 0.84, top - ch * 0.62, ch * 0.1, -ch * 0.2)
          gouge(marks, x0 + l * 0.2, top + ch * 0.75, x0 + l * 0.78, top + ch * 0.12, ch * 0.09, -ch * 0.34)
        }
      }
      body.lineTo(strip.width, height)
      body.closePath()
      // Traits creusés dans le corps de la vague, eux aussi répétés à chaque motif
      const deep = new Path2D()
      for (let i = 0; i < 9; i++) {
        const x0 = r.in(0, 1) * period, y0 = top + crest * r.in(1.2, 2.2) + i * crest * 0.72, l = period * r.in(0.16, 0.36)
        if (y0 > height) break
        for (let x = -period; x < strip.width; x += period) gouge(i % 3 ? deep : marks, x + x0, y0, x + x0 + l, y0 + r.in(0, 0) * crest, crest * 0.075, -crest * 0.05)
      }
      g.lineJoin = 'round'
      g.save()
      g.translate(0, -crest * 0.12)
      for (const l of [0.62, 0.36, 0.16]) line(g, body, fade(k.trough, 0.1), crest * l)
      g.restore()
      fill(g, body, color)
      fill(g, deep, fade(k.trough, 0.42))
      fill(g, marks, mix(color, k.foam, 0.42))
      fill(g, foam, mix(color, k.foam, 0.8))
      line(g, edge, mix(color, k.foam, 0.62), thin)
      this.rows.push({ strip, period, y: Math.round(y - top), speed: (tone % 2 ? -1 : 1) * (0.1 + tone * 0.05) * s, bob: crest * 0.24, phase: tone * 1.9, front })
    }
    // Derrière la pirogue, puis devant, jusqu'au bas de l'écran
    add(deck - 0.62 * s, 0, false, 0.9 * s)
    if (amount > 0.6) add(deck - 0.28 * s, 1, false, 0.7 * s)
    // En portrait l'eau occupe la moitié de l'écran : les rangs s'espacent et grandissent jusqu'au bord
    let y = deck + 1.06 * s
    const room = Math.max(h - y, 0) / s, rows = Math.min(Math.max(Math.round(room / (amount < 0.6 ? 0.95 : 0.58)), 1), amount < 0.6 ? 4 : 7)
    const grow = 1.24, unit = (room * (grow - 1)) / (grow ** rows - 1)
    for (let i = 0; i < rows; i++) {
      const step = unit * grow ** i * s, last = i === rows - 1
      add(y, 2 + i, true, last ? h - y + s : step + 0.4 * s * Math.max(step / s, 1), Math.min(Math.max(step / s / 0.62, 0.9), 2.6))
      y += step
    }
  }

  update(dt: number, calm: boolean) {
    this.t += dt * (calm ? 0.35 : 1)
  }

  /** `dy` : décalage vertical du cadrage, en pixels entiers. */
  draw(g: G, front: boolean, dy: number, w: number, h: number) {
    for (const row of this.rows) {
      if (row.front !== front) continue
      const o = Math.round((((this.t * row.speed) % row.period) + row.period) % row.period)
      const y = Math.round(row.y + dy + Math.sin(this.t * 0.9 + row.phase) * row.bob)
      const sh = Math.min(row.strip.height, h - y)
      if (sh > 0) g.drawImage(row.strip, o, 0, w, sh, 0, y, w, sh)
    }
  }

  dispose() {
    for (const r of this.rows) toss(r.strip)
    this.rows = []
  }
}
