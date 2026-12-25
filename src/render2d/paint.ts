/**
 * Boîte à outils de la gravure : aplats, coups de gouge, contours d'encre.
 * Sans carte graphique, un aplat ou une copie d'image à l'échelle 1 coûtent peu ; un dégradé, une image tournée
 * ou étirée coûtent dix fois plus. Tout ce qui bouge est donc fait d'aplats.
 */
export type G = CanvasRenderingContext2D
export type RGB = readonly [number, number, number]

export const NIGHT = '#0b2423'
export const KAOLIN = '#f6efe2'
export const LIGHT = '#ffe7a6'

// ───────────── Couleurs ─────────────
export const rgb = (hex: string): RGB => {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
const part = (v: number) => Math.max(0, Math.min(255, Math.round(v)))
export const hex = (c: RGB) => '#' + c.map((v) => part(v).toString(16).padStart(2, '0')).join('')
export const css = ([r, g, b]: RGB, a = 1) => (a >= 1 ? `rgb(${part(r)} ${part(g)} ${part(b)})` : `rgb(${part(r)} ${part(g)} ${part(b)} / ${a.toFixed(3)})`)
export const mix = (a: string, b: string, t: number, alpha = 1) => {
  const p = rgb(a), q = rgb(b)
  return css([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t], alpha)
}
export const fade = (hex: string, alpha: number) => css(rgb(hex), alpha)

// ───────────── Hasard reproductible ─────────────
export function dice(seed: number) {
  let s = seed >>> 0
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return Object.assign(next, { in: (a: number, b: number) => a + (b - a) * next(), pick: <T>(l: readonly T[]) => l[Math.floor(next() * l.length)]! })
}
export type Dice = ReturnType<typeof dice>

// ───────────── Formes ─────────────
type Pen = Pick<Path2D, 'moveTo' | 'lineTo' | 'quadraticCurveTo' | 'bezierCurveTo' | 'closePath'>

/** Un coup de gouge : effilé aux deux bouts, `bend` le cintre. */
export function gouge(p: Pen, x0: number, y0: number, x1: number, y1: number, w: number, bend = 0) {
  const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1
  const nx = -dy / l, ny = dx / l, mx = (x0 + x1) / 2, my = (y0 + y1) / 2
  p.moveTo(x0, y0)
  p.quadraticCurveTo(mx + nx * (bend + w), my + ny * (bend + w), x1, y1)
  p.quadraticCurveTo(mx + nx * (bend - w), my + ny * (bend - w), x0, y0)
}
export type Cut = readonly [x0: number, y0: number, x1: number, y1: number, w: number, bend?: number]
export const gouges = (cuts: readonly Cut[]) => {
  const p = new Path2D()
  for (const c of cuts) gouge(p, ...c)
  return p
}

/** Ruban effilé le long d'une ligne brisée, lissé. `w` : demi-largeur en chaque point. */
export function ribbon(xs: ArrayLike<number>, ys: ArrayLike<number>, w: (i: number) => number, n = xs.length): Path2D {
  const p = new Path2D()
  const lx: number[] = [], ly: number[] = [], rx: number[] = [], ry: number[] = []
  for (let i = 0; i < n; i++) {
    const a = Math.max(i - 1, 0), b = Math.min(i + 1, n - 1)
    const dx = xs[b]! - xs[a]!, dy = ys[b]! - ys[a]!, l = Math.hypot(dx, dy) || 1, k = w(i)
    lx.push(xs[i]! + (dy / l) * k); ly.push(ys[i]! - (dx / l) * k)
    rx.push(xs[i]! - (dy / l) * k); ry.push(ys[i]! + (dx / l) * k)
  }
  p.moveTo(lx[0]!, ly[0]!)
  for (let i = 1; i < n - 1; i++) p.quadraticCurveTo(lx[i]!, ly[i]!, (lx[i]! + lx[i + 1]!) / 2, (ly[i]! + ly[i + 1]!) / 2)
  p.lineTo(lx[n - 1]!, ly[n - 1]!)
  // Bout arrondi
  const e = n - 1, tx = xs[e]! - xs[e - 1]!, ty = ys[e]! - ys[e - 1]!, tl = Math.hypot(tx, ty) || 1, k = w(e) * 1.2
  p.bezierCurveTo(lx[e]! + (tx / tl) * k, ly[e]! + (ty / tl) * k, rx[e]! + (tx / tl) * k, ry[e]! + (ty / tl) * k, rx[e]!, ry[e]!)
  for (let i = n - 2; i > 0; i--) p.quadraticCurveTo(rx[i]!, ry[i]!, (rx[i]! + rx[i - 1]!) / 2, (ry[i]! + ry[i - 1]!) / 2)
  p.lineTo(rx[0]!, ry[0]!)
  p.closePath()
  return p
}

export const fill = (g: G, p: Path2D, color: string) => {
  g.fillStyle = color
  g.fill(p)
}
export const line = (g: G, p: Path2D, color: string, w: number) => {
  g.strokeStyle = color
  g.lineWidth = w
  g.stroke(p)
}

// ───────────── Repères emboîtés ─────────────
/** Transformation affine 2D, pour suivre un point d'une pièce articulée sans interroger le canvas. */
export class Frame {
  a = 1; b = 0; c = 0; d = 1; e = 0; f = 0
  set(parent: Frame | null, x: number, y: number, angle = 0, sx = 1, sy = 1) {
    const cos = Math.cos(angle), sin = Math.sin(angle)
    const a = cos * sx, b = sin * sx, c = -sin * sy, d = cos * sy
    if (!parent) {
      this.a = a; this.b = b; this.c = c; this.d = d; this.e = x; this.f = y
    } else {
      const p = parent
      this.a = p.a * a + p.c * b; this.b = p.b * a + p.d * b
      this.c = p.a * c + p.c * d; this.d = p.b * c + p.d * d
      this.e = p.a * x + p.c * y + p.e; this.f = p.b * x + p.d * y + p.f
    }
    return this
  }
  /** Pose une pièce dont le pivot est (px, py) dans son dessin, décalée de (dx, dy). */
  pivot(parent: Frame | null, px: number, py: number, angle: number, dx = 0, dy = 0, sx = 1, sy = 1) {
    this.set(parent, px + dx, py + dy, angle, sx, sy)
    this.e -= this.a * px + this.c * py
    this.f -= this.b * px + this.d * py
    return this
  }
  x(px: number, py: number) {
    return this.a * px + this.c * py + this.e
  }
  y(px: number, py: number) {
    return this.b * px + this.d * py + this.f
  }
}
/** Dessine dans le repère `m`, puis revient au repère précédent. */
export function within(g: G, m: Frame, draw: () => void) {
  g.save()
  g.transform(m.a, m.b, m.c, m.d, m.e, m.f)
  draw()
  g.restore()
}
