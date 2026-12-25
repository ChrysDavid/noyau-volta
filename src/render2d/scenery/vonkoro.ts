import { gouge, type Dice } from '../paint'
import { cloud, crest, disc, foliage, furrows, land, leaves, poly, rays, tuft, type Pen } from './kit'
import type { Field, Scenery, Step } from './types'

/** Vonkoro, bord de la Volta Noire : savane dorée, collines boisées, grandes termitières rouges, midi qui descend. */
const SKY = ['#2f8cab', '#4d9fb6', '#79b8bd', '#abcfb9', '#d9dfb4', '#f6e5b2']
const GOLD = '#e3ab43', STRAW = '#f5d37c', HAY = '#bd7f28'
const RED = '#b5522a', EMBER = '#dd7a43', RUST = '#873617'
const LEAF = '#67853a', LIME = '#96ad4e', MOSS = '#41602c', BARK = '#5d3f28', PALE = '#8f6a45'

const sun = (f: Field) => ({ x: -Math.min(f.half * 0.4, 40), y: -Math.min(f.up * 0.62, 29), r: Math.min(7.5, f.half * 0.2) })

const sky: Step = (p, f) => {
  const { g, r } = p, s = sun(f), W = f.wide
  g.fillStyle = SKY[0]!
  g.fillRect(-W, -f.up - 4, W * 2, f.up + 8)
  // Halos découpés autour du soleil, de plus en plus clairs
  ;[4.9, 3.5, 2.3].forEach((k, i) => p.paper(disc(s.x, s.y, s.r * k), SKY[i + 1]!, 1.2))
  p.fill(rays(r, s.x, s.y, s.r * 1.9, Math.max(W, 60) * 1.5, 46, 0.55), '#f6e5b2', 0.34)
  const tops = [0.4, 0.25, 0.12]
  tops.forEach((k, i) => {
    const e = crest(r, -f.up * k, 1.1, 64)
    p.paper(land(e, -W, W, 2), SKY[i + 3]!, 1.1)
    p.fill(furrows(r, e, -W, W, [1.1, 2.1], 9, 5, 0.16), '#fff3cd', 0.55)
  })
  p.paper(disc(s.x, s.y, s.r * 1.42), '#f9dc8f', 0.8)
  p.paper(disc(s.x, s.y, s.r), '#fff2c4', 0.8)
}
const clouds: Step = (p, f) => {
  const { r } = p
  const one = (x: number, y: number, w: number, h: number) => {
    p.paper(cloud(r, x, y, w, h), '#fbf1d6', 1)
    const cut = new Path2D()
    for (let i = 0; i < 5; i++) gouge(cut, x - w * (0.36 - i * 0.05), y - 0.9 - i * 0.75, x + w * (0.3 - i * 0.07), y - 0.9 - i * 0.75, 0.16)
    p.fill(cut, '#c9d3b4')
  }
  one(f.half * 0.34, -f.up * 0.66, 27, 5.4)
  one(f.half * 0.78, -f.up * 0.45, 19, 3.8)
  one(-f.half * 0.86, -f.up * 0.4, 17, 3.4)
}
const hills: Step = (p, f) => {
  const { r } = p, W = f.wide
  const a = crest(r, -8.6, 2.6, 88), b = crest(r, -5.4, 1.9, 61), c = crest(r, -2.6, 0.9, 40)
  p.paper(land(a, -W, W, 3), '#8db49a', 0.9)
  p.fill(furrows(r, a, -W, W, [0.8, 1.7, 2.8, 4], 6, 3, 0.18), '#b4cfae', 0.8)
  p.paper(land(b, -W, W, 3), '#9fae62', 0.9)
  p.fill(furrows(r, b, -W, W, [0.8, 1.6, 2.6, 3.6], 4.6, 2.6, 0.2), '#c3c981', 0.9)
  p.fill(furrows(r, b, -W, W, [2.2, 3.2], 3, 5, 0.16), '#7c8f48', 0.8)
  // Galerie forestière le long du fleuve
  const wood = new Path2D(), lit = new Path2D()
  for (let x = -W; x < W; x += r.in(2.2, 3.8)) {
    const h = r.in(2, 3.9), y = c(x)
    wood.addPath(foliage(r, x, y + 0.6, r.in(2, 3), h, 9))
    lit.addPath(leaves(r, x - 0.4, y - h * 0.35, 1.5, h * 0.4, 4, 0.9, 0.16))
  }
  p.paper(wood, '#6d8442', 0.8)
  p.fill(land((x) => c(x) + 0.6, -W, W, 3), '#6d8442')
  p.fill(lit, '#a3b45c')
}
const river: Step = (p, f) => {
  const { g, r } = p, W = f.wide, s = sun(f)
  g.fillStyle = '#7fbfb9'
  g.fillRect(-W, 0, W * 2, f.down + 4)
  // Bande de sable de l'autre rive
  const bank = crest(r, 0.5, 0.28, 30)
  p.fill(land(bank, -W, W, 1.5), '#e8cb8c')
  p.fill(land((x) => bank(x) + 0.75, -W, W, 3), '#5da6a6')
  p.fill(land((x) => bank(x) + 1.9, -W, W, f.down + 4), '#7fbfb9')
  const marks = new Path2D(), dark = new Path2D(), gold = new Path2D()
  for (let y = 2.6; y < 24; y *= 1.16) {
    for (let x = -W; x < W; ) {
      const l = r.in(3, 9) * (0.6 + y / 14), e = x + l
      gouge(r() < 0.5 ? marks : dark, x, y + r.in(-0.3, 0.3), e, y + r.in(-0.3, 0.3), 0.1 + y * 0.014)
      x = e + r.in(4, 12)
    }
    // Colonne de lumière sous le soleil
    for (let i = 0; i < 4; i++) {
      const x = s.x + r.in(-1, 1) * (3 + y * 0.35), l = r.in(1.6, 4.4)
      gouge(gold, x - l, y + r.in(-0.4, 0.4), x + l, y + r.in(-0.4, 0.4), 0.16 + y * 0.018)
    }
  }
  p.fill(marks, '#c6e4d2', 0.9)
  p.fill(dark, '#4d989c', 0.75)
  p.fill(gold, '#fff0bd')
  // Bancs de sable et rochers clairs au milieu du courant
  for (const [x, y, w] of [[0.18, 4.4, 9], [0.62, 6.2, 12], [-0.2, 7.6, 8]] as const) {
    const px = f.half * x, q = new Path2D()
    q.ellipse(px, y, w, 0.75, 0, Math.PI, 0)
    q.closePath()
    p.fill(q, '#edd095')
    p.fill(furrows(r, () => y, px - w * 0.7, px + w * 0.7, [-0.32], 3, 1.4, 0.1), '#c99a55')
  }
}

// ───────────── Éléments du plan proche ─────────────
/** Termitière-cathédrale : flèches soudées, cannelures verticales, un flanc au soleil. */
function mound(p: Pen, x: number, y: number, h: number) {
  const { r } = p, w = h * 0.36
  const spires = [[-0.62, 0.52, 0.34], [0.58, 0.62, 0.36], [0, 1, 0.5], [-0.26, 0.74, 0.34], [0.3, 0.44, 0.34]] as const
  const body = new Path2D(), lit = new Path2D(), cut = new Path2D()
  const foot = new Path2D()
  foot.moveTo(x - w * 1.35, y)
  foot.bezierCurveTo(x - w * 1.1, y - h * 0.24, x - w * 0.5, y - h * 0.3, x, y - h * 0.32)
  foot.bezierCurveTo(x + w * 0.6, y - h * 0.3, x + w * 1.1, y - h * 0.2, x + w * 1.4, y)
  foot.closePath()
  body.addPath(foot)
  for (const [k, t, b] of spires) {
    const cx = x + k * w, top = y - h * t * r.in(0.95, 1.05), bw = b * w * 1.25, lean = r.in(-0.05, 0.07) * h
    const s = new Path2D()
    s.moveTo(cx - bw, y)
    s.bezierCurveTo(cx - bw * 0.95, y - h * t * 0.4, cx - bw * 0.52 + lean, y - h * t * 0.72, cx - bw * 0.2 + lean, top + h * 0.03)
    s.quadraticCurveTo(cx + lean, top - h * 0.02, cx + bw * 0.2 + lean, top + h * 0.03)
    s.bezierCurveTo(cx + bw * 0.55 + lean, y - h * t * 0.7, cx + bw * 0.9, y - h * t * 0.4, cx + bw, y)
    s.closePath()
    body.addPath(s)
    const l = new Path2D()
    l.moveTo(cx - bw * 0.86, y - h * 0.06)
    l.bezierCurveTo(cx - bw * 0.85, y - h * t * 0.42, cx - bw * 0.46 + lean, y - h * t * 0.72, cx - bw * 0.16 + lean, top + h * 0.05)
    l.bezierCurveTo(cx - bw * 0.2 + lean, y - h * t * 0.6, cx - bw * 0.34, y - h * t * 0.3, cx - bw * 0.36, y - h * 0.08)
    l.closePath()
    lit.addPath(l)
    for (let i = 0; i < 4; i++) {
      const o = r.in(-0.1, 0.72) * bw, a = r.in(0.12, 0.3), e = a + r.in(0.2, 0.42) * t
      gouge(cut, cx + o, y - h * a, cx + o * 0.55 + lean * e, y - h * Math.min(e, t * 0.9), h * 0.012, -h * 0.012)
    }
  }
  p.paper(body, RED, 1.1)
  p.fill(lit, EMBER)
  p.fill(cut, RUST)
}
/** Karité : tronc noueux, houppier en trois masses. */
function shea(p: Pen, x: number, y: number, h: number, side: 1 | -1) {
  const { r } = p, t = new Path2D(), k = h / 30
  t.moveTo(x - 1.7 * k, y)
  t.bezierCurveTo(x - 0.8 * k, y - 8 * k, x - 1.9 * k, y - 13 * k, x - 6 * k * side, y - 21 * k)
  t.lineTo(x - 4.4 * k * side, y - 22 * k)
  t.bezierCurveTo(x - 0.6 * k, y - 16 * k, x + 0.2 * k, y - 15 * k, x + 1.6 * k * side, y - 23 * k)
  t.lineTo(x + 3.4 * k * side, y - 22.6 * k)
  t.bezierCurveTo(x + 2 * k * side, y - 16 * k, x + 3 * k * side, y - 15 * k, x + 8 * k * side, y - 20 * k)
  t.lineTo(x + 7.4 * k * side, y - 21.4 * k)
  t.bezierCurveTo(x + 3 * k, y - 13 * k, x + 1.4 * k, y - 8 * k, x + 2.1 * k, y)
  t.closePath()
  p.paper(t, BARK, 0.9)
  const bark = new Path2D()
  for (let i = 0; i < 5; i++) gouge(bark, x - 0.7 * k + i * 0.35 * k, y - (1 + i) * k, x - 0.6 * k + i * 0.2 * k, y - (7 + i * 1.4) * k, 0.22 * k)
  p.fill(bark, PALE)
  const masses = [[-7.5 * side, -23, 9, 6.4], [7.5 * side, -22, 8.4, 5.6], [0, -28, 10.5, 7.6]] as const
  masses.forEach(([dx, dy, rx, ry], i) => {
    p.paper(foliage(r, x + dx * k, y + dy * k, rx * k, ry * k, 13), i === 1 ? MOSS : LEAF, 1)
    p.fill(leaves(r, x + dx * k - 1.6 * k, y + dy * k - 1.7 * k, rx * 0.74 * k, ry * 0.6 * k, 22, 2 * k, 0.3 * k), i === 1 ? LEAF : LIME)
    p.fill(leaves(r, x + dx * k + 2 * k, y + dy * k + 2.2 * k, rx * 0.6 * k, ry * 0.4 * k, 9, 1.8 * k, 0.3 * k), MOSS)
  })
}
/** Rônier : fût renflé, couronne de palmes en éventail. */
function borassus(p: Pen, x: number, y: number, h: number, lean: number) {
  const { r } = p, t = new Path2D(), k = h / 30, tx = x + lean * k, ty = y - 25 * k
  t.moveTo(x - 1.1 * k, y)
  t.bezierCurveTo(x - 0.8 * k, y - 9 * k, x - 1.5 * k + lean * 0.5 * k, y - 15 * k, tx - 0.6 * k, ty)
  t.lineTo(tx + 0.6 * k, ty)
  t.bezierCurveTo(x + 1.6 * k + lean * 0.5 * k, y - 15 * k, x + 0.9 * k, y - 9 * k, x + 1.1 * k, y)
  t.closePath()
  p.paper(t, PALE, 0.7)
  const rings = new Path2D()
  for (let i = 1; i < 9; i++) gouge(rings, x - 0.8 * k + (lean * k * i * i) / 90, y - i * 2.7 * k, x + 1 * k + (lean * k * i * i) / 90, y - i * 2.7 * k + 0.3 * k, 0.14 * k, 0.2 * k)
  p.fill(rings, BARK)
  const fan = (a: number, l: number) => {
    const q = new Path2D(), cx = tx + Math.cos(a) * l * 0.42, cy = ty + Math.sin(a) * l * 0.42
    q.moveTo(tx, ty)
    for (let i = 0; i <= 8; i++) {
      const b = a + (i / 8 - 0.5) * 2.3, e = l * 0.62
      if (i) q.lineTo(cx + Math.cos(b - 0.14) * e * 0.66, cy + Math.sin(b - 0.14) * e * 0.66)
      q.lineTo(cx + Math.cos(b) * e, cy + Math.sin(b) * e)
    }
    q.closePath()
    return q
  }
  const dark = new Path2D(), light = new Path2D()
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.3
    ;(Math.sin(a) > 0.1 || i % 3 === 0 ? dark : light).addPath(fan(a, r.in(5, 6.4) * k))
  }
  p.paper(dark, MOSS, 0.8)
  p.paper(light, LEAF, 0.6)
  p.fill(leaves(r, tx, ty - 2 * k, 4.4 * k, 3 * k, 12, 1.8 * k, 0.2 * k), LIME)
}
function boulder(p: Pen, x: number, y: number, w: number) {
  const { r } = p, h = w * 0.56
  p.paper(poly([x - w, y], [x - w * 0.86, y - h * 0.6], [x - w * 0.3, y - h], [x + w * 0.34, y - h * 0.9], [x + w * 0.88, y - h * 0.42], [x + w, y]), '#b39a78', 0.8)
  p.fill(poly([x - w * 0.84, y - h * 0.56], [x - w * 0.3, y - h * 0.98], [x + w * 0.3, y - h * 0.88], [x - w * 0.1, y - h * 0.6]), '#dcc7a0')
  const c = new Path2D()
  for (let i = 0; i < 4; i++) gouge(c, x + w * r.in(-0.1, 0.4), y - h * r.in(0.1, 0.3), x + w * r.in(0.4, 0.8), y - h * r.in(0.3, 0.5), w * 0.022)
  p.fill(c, '#7d674c')
}
const meadow = (r: Dice, f: Field) => {
  const e = crest(r, 0, 0.7, 34)
  // La rive monte vers les bords et laisse le fleuve ouvert au centre
  return (x: number) => 13.4 - 6.6 * Math.min(Math.abs(x) / Math.min(f.half, 95), 1.15) ** 1.7 + e(x)
}
const bank: Step = (p, f) => {
  const { r } = p, W = f.wide, e = meadow(r, f), low = f.deck + 8
  const fringe = new Path2D()
  for (let x = -W; x < W; x += r.in(1.1, 2.2)) tuft(fringe, r, x, e(x) + 0.7, r.in(1.7, 3.4), 4, 0.5, 0.2)
  p.paper(fringe, HAY, 0.5)
  p.paper(land(e, -W, W, low), GOLD, 1)
  p.fill(furrows(r, e, -W, W, [1.2, 2.5, 4.1, 6, 8.2, 10.8], 5.4, 2.6, 0.24), STRAW)
  p.fill(furrows(r, e, -W, W, [3.3, 5.2, 7.4, 9.8], 3.6, 5, 0.24), HAY, 0.8)
  const near = new Path2D(), lit = new Path2D()
  for (let i = 0; i < W * 0.9; i++) {
    const x = r.in(-W, W), y = e(x) + r.in(3, 12)
    tuft(r() < 0.5 ? near : lit, r, x, y, r.in(1.8, 3.6), 5, 0.6, 0.2)
  }
  p.fill(near, HAY)
  p.fill(lit, STRAW)
}
const growth: Step = (p, f) => {
  const h = f.half, y = 11
  const edge = (d: number) => Math.max(h - d, h * 0.42)
  borassus(p, -edge(35), y - 2, 27, 3)
  shea(p, -edge(13), y + 1, 37, 1)
  mound(p, -edge(44), y + 1, 15)
  boulder(p, -edge(33), y + 3.4, 3.6)
  borassus(p, edge(8), y - 1, 38, -5)
  borassus(p, edge(17.5), y - 2, 29, 2.5)
  mound(p, edge(41), y + 1.6, 19)
  shea(p, edge(-2), y + 3, 25, -1)
  boulder(p, edge(21), y + 4.4, 4.6)
  boulder(p, edge(14.5), y + 4.9, 2.7)
}
const undergrowth: Step = (p, f) => {
  const { r } = p, dark = new Path2D(), lit = new Path2D(), h = f.half
  for (const s of [-1, 1]) {
    for (let i = 0; i < 26; i++) {
      const x = s * (h - r.in(-6, 44)), y = r.in(13.4, 17)
      tuft(i % 3 ? dark : lit, r, x, y, r.in(2.6, 5), 6, 0.6, 0.24)
    }
  }
  p.paper(dark, HAY, 0.5)
  p.fill(lit, STRAW)
}
const frame: Step = (p, f) => {
  const { r } = p, b = f.down + 1, a = new Path2D(), c = new Path2D()
  for (const s of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      const d = r.in(-3, 21), l = (24 - d) * r.in(0.5, 0.86)
      tuft(i % 2 ? a : c, r, s * (f.half - d), b, l, 6, 0.42, 0.42)
    }
  }
  p.fill(c, '#2f4a26')
  p.fill(a, '#1c3420')
}

export const vonkoro: Scenery = {
  seed: 11,
  shadow: '#3a3418',
  light: '#fff6d8', dark: '#4a3512', sky: SKY[3]!,
  waves: ['#5fb0ae', '#3f979c', '#2f8289', '#226a75', '#185261', '#113f4f'],
  foam: '#d8efdc', trough: '#0f3a49',
  hull: { side: '#7a4426', shade: '#4f2915', deck: '#b0713f', plank: '#8a5029', rim: '#5b3019', rimLight: '#d9975a', band: '#f0dfb6', motif: '#2a1a12' },
  motes: { color: '#fff3c9', rise: 0.25, count: 18 },
  back: [sky, clouds, hills, river],
  near: [bank, growth, undergrowth],
  fore: [frame],
}
