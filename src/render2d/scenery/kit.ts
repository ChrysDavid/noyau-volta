import { dice, fill, gouge, line, type Dice, type G } from '../paint'

// ───────────── Feuilles hors écran ─────────────
const live = new Set<HTMLCanvasElement>()
export function sheet(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = Math.max(Math.ceil(w), 1)
  c.height = Math.max(Math.ceil(h), 1)
  live.add(c)
  return c
}
/** Une taille nulle rend la mémoire tout de suite, sans attendre le ramasse-miettes. */
export function toss(c: HTMLCanvasElement) {
  c.width = c.height = 0
  live.delete(c)
}
export const sheets = () => live.size

// ───────────── Outils du graveur ─────────────
/** Dessine en unités de décor : origine au centre de l'horizon, y vers le bas. */
export class Pen {
  readonly r: Dice
  constructor(readonly g: G, seed: number, readonly shadow = '#12302e') {
    this.r = dice(seed)
  }
  /** Une feuille découpée : son ombre douce sur la feuille du dessous, puis l'aplat. */
  paper(p: Path2D, color: string, lift = 1) {
    const { g } = this
    if (lift > 0) {
      g.save()
      g.translate(0, 0.35 * lift)
      g.globalAlpha = 0.07
      g.lineJoin = 'round'
      for (const w of [2.6, 1.7, 1, 0.5]) line(g, p, this.shadow, w * lift)
      g.restore()
    }
    fill(g, p, color)
  }
  fill(p: Path2D, color: string, alpha = 1) {
    this.g.globalAlpha = alpha
    fill(this.g, p, color)
    this.g.globalAlpha = 1
  }
  line(p: Path2D, color: string, w: number, alpha = 1) {
    this.g.globalAlpha = alpha
    line(this.g, p, color, w)
    this.g.globalAlpha = 1
  }
}

/** Crête : somme de sinus, lisse et reproductible. */
export type Curve = (x: number) => number
export function crest(r: Dice, base: number, amp: number, wave: number, rough = 0.4): Curve {
  const w = [1, 2.3, 5.1].map((k, i) => ({ k: (k * Math.PI * 2) / wave, a: amp * [1, 0.42, 0.18 * rough * 2.5][i]!, p: r.in(0, 7) }))
  return (x) => base + w.reduce((s, o) => s + Math.sin(x * o.k + o.p) * o.a, 0)
}
export function land(f: Curve, x0: number, x1: number, bottom: number, step = 1.2) {
  const p = new Path2D()
  p.moveTo(x0, bottom)
  for (let x = x0; x < x1; x += step) p.lineTo(x, f(x))
  p.lineTo(x1, f(x1))
  p.lineTo(x1, bottom)
  p.closePath()
  return p
}
/** Coups de gouge parallèles à une crête, en rangs serrés près du bord puis plus espacés. */
export function furrows(r: Dice, f: Curve, x0: number, x1: number, ranks: readonly number[], len: number, gap: number, w: number) {
  const p = new Path2D()
  ranks.forEach((d, k) => {
    for (let x = x0 + r.in(0, gap); x < x1; ) {
      const l = len * r.in(0.5, 1.3) * (1 + k * 0.12), e = x + l
      gouge(p, x, f(x) + d, e, f(e) + d + r.in(-0.1, 0.1), w * r.in(0.6, 1.2), f((x + e) / 2) - (f(x) + f(e)) / 2)
      x = e + gap * r.in(0.5, 1.6)
    }
  })
  return p
}
/** Rayons gravés autour d'un astre. */
export function rays(r: Dice, x: number, y: number, r0: number, r1: number, n: number, w: number) {
  const p = new Path2D()
  for (let i = 0; i < n; i++) {
    const a = ((i + r.in(-0.25, 0.25)) / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a)
    let d = r0 + r.in(0, 3)
    while (d < r1) {
      const l = r.in(4, 11) * (0.6 + d / r1), e = Math.min(d + l, r1)
      gouge(p, x + c * d, y + s * d, x + c * e, y + s * e, w * (0.5 + d / r1))
      d = e + r.in(1, 4)
    }
  }
  return p
}
export function disc(x: number, y: number, r: number, squash = 1) {
  const p = new Path2D()
  p.ellipse(x, y, r, r * squash, 0, 0, Math.PI * 2)
  return p
}
export function poly(...pts: readonly (readonly [number, number])[]) {
  const p = new Path2D()
  pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)))
  p.closePath()
  return p
}
/** Nuage découpé : dessous plat, dessus en bosses. */
export function cloud(r: Dice, x: number, y: number, w: number, h: number) {
  const p = new Path2D(), n = 5
  p.moveTo(x - w / 2, y)
  let px = x - w / 2
  for (let i = 0; i < n; i++) {
    const nx = x - w / 2 + (w * (i + 1)) / n, k = Math.sin(((i + 0.5) / n) * Math.PI), top = y - h * k * r.in(0.75, 1.15)
    p.bezierCurveTo(px - w * 0.03, top - h * 0.16, nx + w * 0.03, top - h * 0.16, nx, i === n - 1 ? y : y - h * k * 0.42)
    px = nx
  }
  p.closePath()
  return p
}
/** Masse de feuillage : bosses irrégulières autour d'un ovale. */
export function foliage(r: Dice, x: number, y: number, rx: number, ry: number, n = 11, rough = 0.16) {
  const p = new Path2D()
  const at = (i: number, k: number) => {
    const a = (i / n) * Math.PI * 2
    return [x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * k] as const
  }
  const ks = Array.from({ length: n }, () => r.in(0.84, 1))
  p.moveTo(...at(0, ks[0]!))
  for (let i = 0; i < n; i++) {
    const [cx, cy] = at(i + 0.5, 1.16 + r.in(-rough, rough)), [ex, ey] = at(i + 1, ks[(i + 1) % n]!)
    p.quadraticCurveTo(cx, cy, ex, ey)
  }
  p.closePath()
  return p
}
/** Feuilles gravées dans une masse, tournées vers la lumière. */
export function leaves(r: Dice, x: number, y: number, rx: number, ry: number, n: number, len: number, w: number) {
  const p = new Path2D()
  for (let i = 0; i < n; i++) {
    const a = r.in(0, Math.PI * 2), k = Math.sqrt(r()) * 0.86, px = x + Math.cos(a) * rx * k, py = y + Math.sin(a) * ry * k
    const d = r.in(-0.5, 0.3), l = len * r.in(0.7, 1.3)
    gouge(p, px, py, px + Math.cos(d) * l, py + Math.sin(d) * l, w, -w * 0.7)
  }
  return p
}
/** Touffe d'herbe : lames effilées qui s'ouvrent en éventail. */
export function tuft(p: Path2D, r: Dice, x: number, y: number, h: number, n: number, spread = 0.55, w = 0.26) {
  for (let i = 0; i < n; i++) {
    const a = ((i + r.in(0.1, 0.9)) / n - 0.5) * 2 * spread, l = h * r.in(0.62, 1.05) * (1 - Math.abs(a) * 0.35)
    const bx = x + (i / n - 0.5) * h * 0.34, tx = bx + Math.sin(a) * l, ty = y - Math.cos(a) * l, bend = a * l * 0.22
    const mx = (bx + tx) / 2 - Math.cos(a) * bend, my = (y + ty) / 2 - Math.sin(a) * bend
    p.moveTo(bx - w, y)
    p.quadraticCurveTo(mx - w * 0.8, my, tx, ty)
    p.quadraticCurveTo(mx + w * 0.8, my, bx + w, y)
    p.closePath()
  }
}
/** Grain du papier : fibres et points, en tons clairs et sombres. */
export function grain(g: G, w: number, h: number, seed: number, light: string, dark: string, amount = 1) {
  const r = dice(seed), n = Math.round(((w * h) / 520) * amount)
  for (const [color, alpha] of [[light, 0.09], [dark, 0.07]] as const) {
    g.fillStyle = color
    g.globalAlpha = alpha
    g.beginPath()
    for (let i = 0; i < n; i++) {
      const s = r() < 0.12 ? 2 : 1
      g.rect(Math.floor(r() * w), Math.floor(r() * h), s + Math.floor(r() * 2), s)
    }
    g.fill()
  }
  g.globalAlpha = 1
}
