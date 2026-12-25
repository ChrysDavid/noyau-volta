import { gouge, type Dice } from '../paint'
import { cloud, crest, disc, foliage, furrows, land, leaves, poly, rays, tuft, type Pen } from './kit'
import type { Field, Scenery, Step } from './types'

/** Grand-Bassam, bord de lagune : façades à arcades, lambrequins blancs, cocotiers couchés par le vent, soleil au ras de l'eau. */
const SKY = ['#7a4a86', '#a95c89', '#d9767c', '#f0946b', '#f9b566', '#ffd98a']
const SAND = '#eab98a', DUNE = '#c98a68', FOAM = '#ffeec6'
const ROOF = '#bb402f', TILE = '#e2694a', EAVE = '#7e2530'
const PALM = '#2f5b4a', FROND = '#6f9650', TRUNK = '#6d4238', TRUNKLIT = '#b57e5a'
const DARK = '#54283c'

const sun = (f: Field) => ({ x: Math.min(f.half * 0.42, 37), y: -7.5, r: Math.min(9.5, f.half * 0.26) })

const sky: Step = (p, f) => {
  const { g, r } = p, s = sun(f), W = f.wide
  g.fillStyle = SKY[0]!
  g.fillRect(-W, -f.up - 4, W * 2, f.up + 8)
  const at = [0.78, 0.58, 0.4, 0.24]
  at.forEach((k, i) => {
    const e = crest(r, -f.up * k, 1.5, 74)
    p.paper(land(e, -W, W, 2), SKY[i + 1]!, 1.2)
    p.fill(furrows(r, e, -W, W, [1.2, 2.4, 3.8], 11, 6, 0.18), SKY[i + 2]!, 0.75)
  })
  p.fill(rays(r, s.x, s.y, s.r * 2.6, Math.max(W, 60) * 1.4, 40, 0.5), '#ffe3a4', 0.3)
  ;[[2.5, '#fbb963'], [1.75, '#ffcb74'], [1.28, '#ffe19a']].forEach(([k, c]) => p.paper(disc(s.x, s.y, s.r * Number(k)), String(c), 1))
  p.paper(disc(s.x, s.y, s.r), '#fff3c8', 0.9)
}
const clouds: Step = (p, f) => {
  const { r } = p
  for (const [x, y, w, h, c, d] of [[-0.08, 0.62, 30, 3.6, '#f6a98a', '#d9767c'], [0.6, 0.74, 24, 3.2, '#e58c8c', '#b9628a'], [0.86, 0.42, 20, 2.6, '#ffc98c', '#f0946b']] as const) {
    const cx = f.half * x, cy = -f.up * y, cut = new Path2D()
    p.paper(cloud(r, cx, cy, w, h), c, 0.9)
    for (let i = 0; i < 4; i++) gouge(cut, cx - w * (0.38 - i * 0.06), cy - 0.6 - i * 0.6, cx + w * (0.34 - i * 0.08), cy - 0.6 - i * 0.6, 0.15)
    p.fill(cut, d)
  }
}
const shore: Step = (p, f) => {
  const { g, r } = p, W = f.wide, s = sun(f)
  // Rive d'en face : rideau de cocotiers et pont bas sur ses piles
  const far = crest(r, -1.6, 0.5, 46)
  p.paper(land(far, -W, W, 3), '#a85f78', 0.6)
  const palms = new Path2D()
  for (let x = -W; x < W; x += r.in(3, 8)) {
    const h = r.in(3.4, 6), y = far(x), l = r.in(-1.2, 1.2)
    palms.moveTo(x - 0.16, y); palms.quadraticCurveTo(x + l * 0.3, y - h * 0.5, x + l - 0.08, y - h)
    palms.lineTo(x + l + 0.1, y - h); palms.quadraticCurveTo(x + l * 0.3 + 0.3, y - h * 0.5, x + 0.2, y)
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI * (0.02 + i * 0.16) + 0.02
      gouge(palms, x + l, y - h, x + l + Math.cos(a) * 1.9, y - h - Math.sin(-a) * 1.2 + 0.7, 0.22, i < 3.5 ? -0.3 : 0.3)
    }
  }
  p.fill(palms, '#8b4a6d')
  g.fillStyle = '#e8916a'
  g.fillRect(-W, 0, W * 2, f.down + 4)
  p.fill(land(() => 1.1, -W, W, f.down + 4), '#dd7f69')
  p.fill(land(() => 5.2, -W, W, f.down + 4), '#c66a6b')
  const bridge = new Path2D(), b0 = f.half * 0.02, b1 = W
  bridge.rect(b0, -2.5, b1 - b0, 0.8)
  for (let x = b0 + 2; x < b1; x += 7.4) {
    bridge.rect(x - 0.55, -2, 1.1, 2.6)
    bridge.moveTo(x + 0.5, -1.8); bridge.quadraticCurveTo(x + 3.7, -0.6, x + 6.9, -1.8); bridge.lineTo(x + 6.9, -2); bridge.lineTo(x + 0.5, -2); bridge.closePath()
  }
  p.paper(bridge, '#7c4468', 0.5)
  // Reflets : colonne brisée sous le soleil, traits clairs ailleurs
  const gold = new Path2D(), hot = new Path2D(), marks = new Path2D(), dark = new Path2D()
  for (let y = 0.7; y < 26; y *= 1.17) {
    const spread = s.r * 0.75 + y * 0.42
    for (let i = 0; i < 6; i++) {
      const x = s.x + r.in(-1, 1) * spread, l = r.in(1.4, 4) * (0.7 + y * 0.05)
      gouge(Math.abs(x - s.x) < spread * 0.5 ? hot : gold, x - l, y + r.in(-0.3, 0.3), x + l, y + r.in(-0.3, 0.3), 0.14 + y * 0.022)
    }
    for (let x = -W; x < W; ) {
      const l = r.in(3, 8) * (0.6 + y / 14)
      gouge(r() < 0.55 ? marks : dark, x, y + r.in(-0.3, 0.3), x + l, y + r.in(-0.3, 0.3), 0.1 + y * 0.012)
      x += l + r.in(5, 13)
    }
  }
  p.fill(marks, '#f7b486', 0.8)
  p.fill(dark, '#a0506a', 0.7)
  p.fill(gold, '#ffce7c')
  p.fill(hot, '#fff2c0')
  // Pirogue à voile qui rentre
  const x = f.half * -0.1, y = 3.6, hull = new Path2D(), sail = new Path2D()
  hull.moveTo(x - 6.6, y - 1.5); hull.quadraticCurveTo(x, y + 1.6, x + 6.4, y - 1.6); hull.quadraticCurveTo(x, y + 0.2, x - 6.6, y - 1.5)
  sail.moveTo(x - 0.6, y - 8.6); sail.quadraticCurveTo(x + 4.6, y - 5.4, x + 4.4, y - 0.9); sail.lineTo(x - 0.7, y - 0.7); sail.closePath()
  p.paper(sail, '#f7dfb4', 0.5)
  p.fill(poly([x - 0.6, y - 5.2], [x + 3.3, y - 4.6], [x + 4, y - 3.2], [x - 0.6, y - 3.6]), '#3f8f8a')
  p.fill(poly([x - 0.9, y - 9], [x - 0.55, y - 9], [x - 0.55, y - 0.4], [x - 0.9, y - 0.4]), DARK)
  p.paper(hull, DARK, 0.4)
}

// ───────────── Éléments du plan proche ─────────────
/** Cocotier : fût courbe, palmes retombantes en plumes gravées. */
function coconut(p: Pen, x: number, y: number, h: number, lean: number) {
  const { r } = p, k = h / 30, tx = x + lean * k, ty = y - 26 * k, t = new Path2D(), lit = new Path2D()
  t.moveTo(x - 1.2 * k, y)
  t.bezierCurveTo(x - 0.4 * k + lean * 0.05 * k, y - 11 * k, x + lean * 0.55 * k, y - 19 * k, tx - 0.42 * k, ty)
  t.lineTo(tx + 0.5 * k, ty)
  t.bezierCurveTo(x + lean * 0.6 * k + 1 * k, y - 18 * k, x + 0.9 * k + lean * 0.1 * k, y - 10 * k, x + 1.3 * k, y)
  t.closePath()
  p.paper(t, TRUNK, 0.7)
  for (let i = 1; i < 11; i++) {
    const u = i / 11, cx = x + lean * k * u * u * 0.9 + 0.2 * k, cy = y - 26 * k * u
    gouge(lit, cx - 0.7 * k, cy, cx + 0.7 * k, cy - 0.35 * k, 0.17 * k, -0.2 * k)
  }
  p.fill(lit, TRUNKLIT)
  const back = new Path2D(), front = new Path2D(), veins = new Path2D()
  const frond = (q: Path2D, a: number, l: number, drop: number) => {
    const ex = tx + Math.cos(a) * l, ey = ty + Math.sin(a) * l * 0.8 + drop, cx = tx + Math.cos(a) * l * 0.55, cy = ty + Math.sin(a) * l * 0.95 - l * 0.16
    // La palme est une lame dentelée : chaque foliole retombe
    const n = 9, at = (u: number) => [(1 - u) ** 2 * tx + 2 * (1 - u) * u * cx + u * u * ex, (1 - u) ** 2 * ty + 2 * (1 - u) * u * cy + u * u * ey] as const
    q.moveTo(tx, ty)
    q.quadraticCurveTo(cx, cy, ex, ey)
    for (let i = n; i > 0; i--) {
      const [px, py] = at(i / n), [qx, qy] = at((i - 0.55) / n), w = l * 0.3 * Math.sin((i / n) * 2.6 + 0.35)
      q.lineTo(px + Math.cos(a) * l * 0.05, py + w)
      q.lineTo(qx, qy + w * 0.34)
    }
    q.closePath()
    gouge(veins, tx, ty, ex, ey, 0.2 * k, (Math.cos(a) > 0 ? -1 : 1) * l * 0.13)
  }
  const list = [[-0.35, 11, 3.4], [-2.8, 11, 3.6], [-1.15, 9, 0], [-2.05, 9, 0], [0.12, 11, 6], [3.02, 11, 6.4], [-1.6, 7.6, -0.6], [0.62, 7, 7], [2.5, 7, 7]] as const
  list.forEach(([a, l, d], i) => frond(i % 2 ? back : front, a + r.in(-0.12, 0.12), l * k * r.in(0.92, 1.1), d * k))
  p.paper(back, PALM, 0.8)
  p.paper(front, FROND, 0.7)
  p.fill(veins, '#c5c873', 0.9)
  const nuts = new Path2D()
  for (const [dx, dy] of [[-1, 0.7], [0.6, 1], [0, -0.1]] as const) nuts.addPath(disc(tx + dx * k, ty + dy * k, 0.85 * k))
  p.paper(nuts, '#8f4a2f', 0.3)
}
interface Paint {
  wall: string
  shade: string
  trim: string
  shutter: string
}
/** Maison du quartier France : arcades au rez-de-chaussée, galerie à balustres, toit de tôle à lambrequin. */
function house(p: Pen, x: number, y: number, w: number, h: number, bays: number, c: Paint) {
  const { r } = p, low = h * 0.44, high = h * 0.34, roof = h * 0.25, floor = y - low, top = floor - high, b = w / bays
  p.paper(poly([x, y], [x, top], [x + w, top], [x + w, y]), c.wall, 1)
  const arches = new Path2D(), rims = new Path2D(), slats = new Path2D(), doors = new Path2D(), posts = new Path2D(), rail = new Path2D(), glow = new Path2D()
  for (let i = 0; i < bays; i++) {
    const cx = x + b * (i + 0.5), a = b * 0.31, s = y - low * 0.48
    for (const [q, m] of [[rims, 1.24], [arches, 1]] as const) {
      q.moveTo(cx - a * m, y); q.lineTo(cx - a * m, s); q.bezierCurveTo(cx - a * m, s - a * 1.35 * m, cx + a * m, s - a * 1.35 * m, cx + a * m, s); q.lineTo(cx + a * m, y); q.closePath()
    }
    // Volets à persiennes derrière la galerie
    const dw = b * 0.23, d0 = floor - high * 0.8
    doors.rect(cx - dw, d0, dw * 2, high * 0.8)
    for (let j = 0; j < 5; j++) for (const o of [-1, 1]) gouge(slats, cx + o * dw * 0.14, d0 + high * (0.12 + j * 0.13), cx + o * dw * 0.86, d0 + high * (0.12 + j * 0.13), high * 0.024)
    if (i % 2) glow.rect(cx - a * 0.78, s + low * 0.02, a * 1.56, low * 0.46)
  }
  p.fill(rims, c.trim)
  p.fill(arches, DARK)
  p.fill(glow, '#f7a04e', 0.75)
  p.fill(doors, c.shutter)
  p.fill(slats, '#f3dcae', 0.6)
  // Ombre de la galerie et de l'avant-toit
  p.fill(poly([x, top], [x + w, top], [x + w, top + high * 0.2], [x, top + high * 0.34]), c.shade)
  p.fill(poly([x + w * 0.9, y], [x + w * 0.93, floor], [x + w, floor], [x + w, y]), c.shade, 0.85)
  for (let i = 0; i <= bays; i++) posts.rect(x + b * i - (i === bays ? 0.55 : i ? 0.28 : 0), top, 0.56, high)
  rail.rect(x - 0.7, floor - 0.5, w + 1.4, 0.95)
  rail.rect(x - 0.3, floor - high * 0.36, w + 0.6, 0.42)
  for (let q = x + 0.5; q < x + w - 0.2; q += 0.92) rail.rect(q, floor - high * 0.34, 0.36, high * 0.34)
  p.fill(posts, c.trim)
  p.paper(rail, c.trim, 0.25)
  const o = w * 0.055, ridge = top - roof
  p.paper(poly([x - o, top + 0.3], [x + w * 0.13, ridge], [x + w * 0.87, ridge], [x + w + o, top + 0.3]), ROOF, 0.9)
  const tiles = new Path2D(), deep = new Path2D()
  for (let i = 0; i < bays * 5; i++) {
    const u = (i + 0.5) / (bays * 5), x0 = x + w * (0.13 + 0.74 * u), x1 = x - o + (w + o * 2) * u
    gouge(i % 2 ? deep : tiles, x0 + r.in(-0.1, 0.1), ridge + roof * r.in(0.05, 0.3), x1, top - roof * r.in(0.02, 0.2), 0.2)
  }
  p.fill(tiles, TILE)
  p.fill(deep, EAVE, 0.8)
  const lace = new Path2D(), n = Math.round(w / 1.15), e = (w + o * 2) / n
  lace.rect(x - o, top + 0.1, w + o * 2, 0.5)
  for (let i = 0; i < n; i++) { const a = x - o + i * e; lace.moveTo(a, top + 0.5); lace.lineTo(a + e, top + 0.5); lace.lineTo(a + e / 2, top + 1.55); lace.closePath() }
  p.fill(lace, '#fff1d6')
}
function lighthouse(p: Pen, x: number, y: number, h: number) {
  const w = h * 0.105, body = poly([x - w, y], [x - w * 0.62, y - h * 0.76], [x + w * 0.62, y - h * 0.76], [x + w, y])
  p.paper(body, '#f8e6c8', 0.9)
  for (const [a, b] of [[0.1, 0.24], [0.38, 0.52], [0.64, 0.76]] as const) {
    const wa = w * (1 - 0.5 * a), wb = w * (1 - 0.5 * b)
    p.fill(poly([x - wa, y - h * a], [x - wb, y - h * b], [x + wb, y - h * b], [x + wa, y - h * a]), '#cf4436')
  }
  p.fill(poly([x - w, y], [x - w * 0.62, y - h * 0.76], [x - w * 0.2, y - h * 0.76], [x - w * 0.34, y]), '#7a3350', 0.34)
  p.fill(poly([x - w * 1.05, y - h * 0.76], [x + w * 1.05, y - h * 0.76], [x + w * 0.92, y - h * 0.8], [x - w * 0.92, y - h * 0.8]), DARK)
  p.fill(poly([x - w * 0.5, y - h * 0.8], [x + w * 0.5, y - h * 0.8], [x + w * 0.5, y - h * 0.91], [x - w * 0.5, y - h * 0.91]), '#fff0b0')
  p.fill(poly([x - w * 0.09, y - h * 0.8], [x + w * 0.09, y - h * 0.8], [x + w * 0.09, y - h * 0.91], [x - w * 0.09, y - h * 0.91]), DARK)
  p.paper(poly([x - w * 0.72, y - h * 0.905], [x + w * 0.72, y - h * 0.905], [x + w * 0.1, y - h], [x - w * 0.1, y - h]), '#cf4436', 0.4)
}
/** Pirogue de pêche peinte, tirée au sec. */
function canoe(p: Pen, x: number, y: number, l: number, body: string, band: string, side: 1 | -1) {
  const q = new Path2D(), s = new Path2D(), z = new Path2D(), k = l / 20, X = (v: number) => x + v * k * side, Y = (v: number) => y + v * k
  q.moveTo(X(-11), Y(-4.2)); q.bezierCurveTo(X(-5), Y(-0.6), X(5), Y(-0.8), X(11.5), Y(-5.6)); q.bezierCurveTo(X(9), Y(0.6), X(5), Y(1.2), X(0), Y(1.2)); q.bezierCurveTo(X(-6), Y(1.2), X(-9.4), Y(0.2), X(-11), Y(-4.2)); q.closePath()
  s.moveTo(X(-10.4), Y(-3)); s.bezierCurveTo(X(-5), Y(0.2), X(5), Y(0.2), X(10.9), Y(-4.2)); s.lineTo(X(10), Y(-2.5)); s.bezierCurveTo(X(5), Y(1), X(-5), Y(1), X(-9.7), Y(-1.7)); s.closePath()
  p.paper(q, body, 0.7)
  p.fill(s, band)
  for (let i = -3; i <= 3; i++) { z.moveTo(X(i * 2.3 - 0.8), Y(0.1 - Math.abs(i) * 0.06)); z.lineTo(X(i * 2.3), Y(-0.85 - Math.abs(i) * 0.1)); z.lineTo(X(i * 2.3 + 0.8), Y(0.1 - Math.abs(i) * 0.06)); z.closePath() }
  p.fill(z, body)
}
const beach = (r: Dice, f: Field) => {
  const e = crest(r, 0, 0.5, 40)
  // Plage large à gauche sous les maisons, langue de sable à droite
  return (x: number) => {
    const u = x / Math.min(f.half, 95)
    return 13.6 - (u < 0 ? 6.4 * Math.min(-u, 1.1) ** 1.3 : 4.6 * Math.min(u, 1.1) ** 2.6) + e(x)
  }
}
const strand: Step = (p, f) => {
  const { r } = p, W = f.wide, e = beach(r, f)
  p.fill(land((x) => e(x) - 0.75, -W, W, f.deck + 8, 1.6), FOAM, 0.75)
  p.paper(land(e, -W, W, f.deck + 8), SAND, 0.8)
  p.fill(furrows(r, e, -W, W, [1.1, 2.4, 4, 5.8, 7.8, 10.2], 7, 3.4, 0.24), '#f9dcae')
  p.fill(furrows(r, e, -W, W, [3.2, 6.8, 9], 5, 6, 0.24), DUNE, 0.8)
}
const quarter: Step = (p, f) => {
  const h = f.half, L = -h, k = Math.min(1, h / 62)
  // Les maisons s'éloignent vers le centre, chacune un peu plus petite
  coconut(p, L + 58 * k, 7.6, 24, 6)
  house(p, L + 47 * k, 9.4, 15 * k, 18, 3, { wall: '#e9a07a', shade: '#b8606a', trim: '#fbe6c4', shutter: '#3e7f80' })
  coconut(p, L + 49 * k, 10.4, 33, -5)
  house(p, L + 27.5 * k, 10.6, 21.5 * k, 25, 4, { wall: '#e07f73', shade: '#a94f66', trim: '#ffeccb', shutter: '#2f6b75' })
  house(p, L - 6 * k, 12.2, 35 * k, 36, 5, { wall: '#f6dba6', shade: '#cf9a7d', trim: '#fff6e0', shutter: '#3a8483' })
}
const village: Step = (p, f) => {
  const { r } = p, h = f.half, k = Math.min(1, h / 62)
  lighthouse(p, h - 31 * k, 10.8, Math.min(40, f.up + 8))
  coconut(p, h - 41 * k, 12, 23, -5)
  coconut(p, h - 5 * k, 11.8, 37, -7)
  coconut(p, h - 19 * k, 12.6, 30, 5)
  coconut(p, h + 4 * k, 14, 27, -3)
  // Guirlandes de lampes entre les façades et les cocotiers
  const wire = new Path2D(), bulbs = new Path2D()
  for (const [x0, y0, x1, y1] of [[-h, -9, -h + 29 * k, -6], [-h + 29 * k, -6, -h + 48 * k, -4], [-h + 48 * k, -4, -h + 63 * k, 1]] as const) {
    const sag = 4.6
    wire.moveTo(x0, y0)
    wire.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 + sag, x1, y1)
    for (let i = 1; i < 7; i++) {
      const t = i / 7
      bulbs.addPath(disc((1 - t) ** 2 * x0 + 2 * (1 - t) * t * ((x0 + x1) / 2) + t * t * x1, (1 - t) ** 2 * y0 + 2 * (1 - t) * t * ((y0 + y1) / 2 + sag) + t * t * y1 + 0.55, 0.62))
    }
  }
  p.line(wire, DARK, 0.22)
  p.paper(bulbs, '#fff0b4', 0.35)
  canoe(p, -h * 0.5, 15.2, 17, '#2f7f86', '#fbe3b0', 1)
  canoe(p, h * 0.36, 15.6, 15, '#d5533c', '#fbe3b0', -1)
  const scrub = new Path2D(), lit = new Path2D()
  for (let i = 0; i < 22; i++) {
    const x = (i % 2 ? 1 : -1) * (h - r.in(-4, 34))
    tuft(i % 3 ? scrub : lit, r, x, r.in(13.4, 17.4), r.in(2, 3.8), 6, 0.8, 0.2)
  }
  p.paper(scrub, PALM, 0.4)
  p.fill(lit, FROND)
}
const frame: Step = (p, f) => {
  const { r } = p, b = f.down + 1, h = f.half
  // Raisiniers de bord de mer : feuilles rondes au premier plan
  for (const s of [-1, 1]) {
    const x = s * (h + 1)
    p.fill(foliage(r, x, b + 1, 17, 11, 12), '#2b2342')
    p.fill(foliage(r, x + s * 1, b + 2, 13, 9, 11), '#3d2c50')
    p.fill(leaves(r, x - s * 3, b - 4, 10, 5, 18, 2.4, 0.42), '#7d4a6c')
  }
}

export const bassam: Scenery = {
  seed: 23,
  shadow: '#4a1f3a',
  light: '#fff0cf', dark: '#4a1f3a', sky: SKY[2]!,
  waves: ['#c9696a', '#a5546c', '#86456b', '#693863', '#4d2c56', '#352145'],
  foam: '#ffd9a0', trough: '#2c1a3c',
  hull: { side: '#8a4a34', shade: '#5a2b2c', deck: '#c08254', plank: '#985a3c', rim: '#6a3329', rimLight: '#f0b272', band: '#fbe6c0', motif: '#3a1a24' },
  motes: { color: '#ffe9b0', rise: 0.5, count: 14 },
  back: [sky, clouds, shore],
  near: [strand, quarter, village],
  fore: [frame],
}
