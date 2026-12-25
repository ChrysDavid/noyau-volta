import { gouge } from '../paint'
import { crest, disc, foliage, furrows, land, leaves, poly, type Pen } from './kit'
import type { Scenery, Step } from './types'

/** Lagune Ébrié face au Plateau : tours allumées, pont à haubans, reflets en traits verticaux, dernière lueur du jour. */
const SKY = ['#1f1f4d', '#342a66', '#583479', '#8d4482', '#cc5f74', '#f08d5e']
const WARM = '#ffd277', HOT = '#fff0bd', NEON = '#ff8a4c'
const TOWER = '#2a2a5c', FACE = '#3b3a78', BACKDROP = '#4b3b7c'
const QUAY = '#3a3158', STONE = '#5b4a7a', LEAF = '#22464c', LIT = '#3d7a63'

const sky: Step = (p, f) => {
  const { g, r } = p, W = f.wide
  g.fillStyle = SKY[0]!
  g.fillRect(-W, -f.up - 4, W * 2, f.up + 8)
  const stars = new Path2D()
  for (let i = 0; i < 70; i++) {
    const x = r.in(-W, W), y = -f.up * r.in(0.46, 1), s = r.in(0.1, 0.26)
    stars.moveTo(x, y - s * 2); stars.lineTo(x + s, y); stars.lineTo(x, y + s * 2); stars.lineTo(x - s, y); stars.closePath()
  }
  p.fill(stars, '#f4e6ff', 0.85)
  ;[0.72, 0.52, 0.36, 0.23, 0.12].forEach((k, i) => {
    const e = crest(r, -f.up * k, 1.5, 82)
    p.paper(land(e, -W, W, 2), SKY[i + 1]!, 1.2)
    p.fill(furrows(r, e, -W, W, [1.1, 2.3, 3.6], 12, 6, 0.17), SKY[Math.min(i + 2, 5)]!, 0.7)
  })
  // Croissant couchant
  const x = -f.half * 0.3, y = -f.up * 0.76, m = new Path2D()
  m.arc(x, y, 4.2, 0.5, 4.6)
  m.quadraticCurveTo(x - 2.4, y + 0.6, x + 4.2 * Math.cos(0.5), y + 4.2 * Math.sin(0.5))
  p.paper(m, '#ffeccb', 0.7)
}

/** Fenêtres allumées, tirées au sort sur une grille. */
function windows(p: Pen, x: number, y: number, w: number, h: number, cols: number, rows: number, chance: number) {
  const { r } = p, a = new Path2D(), b = new Path2D(), cw = w / cols, rh = h / rows
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const v = r()
      if (v < chance) (v < chance * 0.3 ? b : a).rect(x + cw * (i + 0.2), y + rh * (j + 0.24), cw * 0.62, rh * 0.5)
    }
  }
  p.fill(a, WARM)
  p.fill(b, HOT)
}
function block(p: Pen, x: number, w: number, h: number, cols: number, chance = 0.5, face = TOWER) {
  p.paper(poly([x, 0.4], [x, -h], [x + w, -h], [x + w, 0.4]), face, 0.7)
  p.fill(poly([x, 0.4], [x, -h], [x + w * 0.24, -h], [x + w * 0.24, 0.4]), FACE)
  windows(p, x + w * 0.08, -h + 1, w * 0.86, h - 1.6, cols, Math.max(Math.round(h / 1.7), 2), chance)
}
const skyline: Step = (p, f) => {
  const { r } = p, W = f.wide, far = new Path2D()
  for (let x = -W; x < W; ) {
    const w = r.in(3, 8), h = r.in(3, 9) * (0.6 + 0.9 * Math.exp(-(((x - 8) / 44) ** 2)))
    far.rect(x, -h, w + 0.1, h + 0.4)
    x += w
  }
  p.paper(far, BACKDROP, 0.7)
  const dots = new Path2D()
  for (let i = 0; i < 90; i++) dots.rect(r.in(-W, W), -r.in(0.6, 6), 0.5, 0.42)
  p.fill(dots, '#ffb86a', 0.8)
}
const plateau: Step = (p, f) => {
  const k = Math.min(1, f.half / 64), X = (v: number) => v * k
  // Écran très large : le ciel est bas, les tours se tassent pour rester entières
  p.g.scale(1, Math.min(1, f.up / 36))
  block(p, X(-41), 7 * k, 15, 4)
  block(p, X(-33), 6 * k, 21, 3, 0.42)
  block(p, X(-26), 8.4 * k, 13, 5)
  // Immeuble en gradins, pointe tronquée
  const s = new Path2D(), base = X(-15.5)
  for (let i = 0; i < 9; i++) s.rect(base + i * 0.92 * k, -2.4 * (i + 1), (18.4 - i * 1.84) * k, 2.5)
  p.paper(s, TOWER, 0.7)
  for (let i = 0; i < 8; i++) windows(p, base + (i * 0.92 + 0.4) * k, -2.4 * (i + 1) + 0.4, (17.6 - i * 1.84) * k, 1.8, Math.max(9 - i, 2), 1, 0.66)
  // Tours administratives cylindriques
  for (const [x, h] of [[7, 24], [14.6, 28]] as const) {
    const w = 6.2 * k, q = new Path2D()
    q.moveTo(X(x), 0.4); q.lineTo(X(x), -h); q.quadraticCurveTo(X(x) + w / 2, -h - 1.5, X(x) + w, -h); q.lineTo(X(x) + w, 0.4); q.closePath()
    p.paper(q, TOWER, 0.7)
    p.fill(poly([X(x), 0.4], [X(x), -h], [X(x) + w * 0.26, -h - 0.5], [X(x) + w * 0.26, 0.4]), FACE)
    windows(p, X(x) + w * 0.1, -h + 1.4, w * 0.82, h - 2, 4, Math.round(h / 1.5), 0.55)
    p.fill(poly([X(x) - 0.3, -h + 0.7], [X(x) + w + 0.3, -h + 0.7], [X(x) + w + 0.3, -h + 0.1], [X(x) - 0.3, -h + 0.1]), NEON)
  }
  // Grande tour facettée
  const t = X(24), a = 9 * k
  p.paper(poly([t, 0.4], [t + a * 0.08, -16], [t + a * 0.4, -30], [t + a * 0.62, -30.6], [t + a * 0.95, -16], [t + a, 0.4]), TOWER, 0.9)
  p.fill(poly([t, 0.4], [t + a * 0.08, -16], [t + a * 0.4, -30], [t + a * 0.46, -16], [t + a * 0.4, 0.4]), FACE)
  const edge = new Path2D()
  gouge(edge, t + a * 0.4, -29.8, t + a * 0.46, -16, 0.16); gouge(edge, t + a * 0.46, -16, t + a * 0.4, 0, 0.16)
  gouge(edge, t + a * 0.09, -16, t + a * 0.4, -29.8, 0.13); gouge(edge, t + a * 0.93, -16, t + a * 0.62, -30.2, 0.13)
  p.fill(edge, HOT)
  windows(p, t + a * 0.5, -25, a * 0.34, 24, 3, 15, 0.5)
  windows(p, t + a * 0.13, -15, a * 0.25, 14, 2, 9, 0.42)
  p.fill(poly([t + a * 0.49, -30.4], [t + a * 0.53, -33.6], [t + a * 0.57, -30.4]), NEON)
  block(p, X(34.5), 7 * k, 18, 4, 0.55)
  block(p, X(42), 9 * k, 12.6, 6, 0.5)
  block(p, X(51.6), 5.6 * k, 16, 3, 0.45)
}
const lagoon: Step = (p, f) => {
  const { g, r } = p, W = f.wide, k = Math.min(1, f.half / 64)
  g.fillStyle = '#4a3c80'
  g.fillRect(-W, 0.3, W * 2, f.down + 4)
  p.fill(land(() => 2.2, -W, W, f.down + 4), '#3d3676')
  p.fill(land(() => 7, -W, W, f.down + 4), '#322f69')
  p.fill(poly([-W, 0.2], [W, 0.2], [W, 0.75], [-W, 0.75]), '#f08d5e', 0.75)
  // Reflets des tours : colonnes de traits horizontaux qui s'espacent
  const warm = new Path2D(), pale = new Path2D(), rose = new Path2D()
  for (const [x, w, n] of [[-37, 6, 11], [-29, 5, 14], [-21, 8, 9], [-6, 12, 13], [10, 5, 16], [17.6, 5, 17], [28.4, 6, 21], [38, 6, 12], [46, 8, 9], [54, 5, 11]] as const) {
    let y = 1.3
    for (let i = 0; i < n; i++) {
      const l = w * k * r.in(0.24, 0.6) * (1 - i / (n * 1.7)), cx = x * k + r.in(-0.8, 0.8)
      gouge(i % 3 ? warm : pale, cx - l, y, cx + l, y + r.in(-0.1, 0.1), 0.17 + i * 0.016)
      y += 0.72 + i * 0.09
    }
  }
  for (let y = 1.6; y < 24; y *= 1.2) for (let x = -W; x < W; ) {
    const l = r.in(3, 9)
    gouge(rose, x, y + r.in(-0.2, 0.2), x + l, y + r.in(-0.2, 0.2), 0.1 + y * 0.01)
    x += l + r.in(6, 15)
  }
  p.fill(rose, '#8a63ae', 0.75)
  p.fill(warm, '#ffb45e', 0.92)
  p.fill(pale, HOT)
  // Bateau-bus tout allumé
  const x = -f.half * 0.16, y = 4.6, hull = new Path2D()
  hull.moveTo(x - 9.5, y - 1.2); hull.lineTo(x + 10.5, y - 1.2); hull.quadraticCurveTo(x + 9.6, y + 0.9, x + 7.6, y + 1); hull.lineTo(x - 8, y + 1); hull.closePath()
  p.paper(poly([x - 7.6, y - 1.2], [x - 6.8, y - 3.9], [x + 6.4, y - 3.9], [x + 8.2, y - 1.2]), '#f3e2c4', 0.6)
  const pane = new Path2D(), sheen = new Path2D()
  for (let i = 0; i < 7; i++) pane.rect(x - 6 + i * 1.86, y - 3.2, 1.36, 1.3)
  p.fill(pane, '#ffb84e')
  p.fill(poly([x - 7.4, y - 4.4], [x + 6.9, y - 4.4], [x + 6.4, y - 3.8], [x - 7, y - 3.8]), '#e2643c')
  p.paper(hull, '#1d7c83', 0.4)
  for (let i = 0; i < 6; i++) gouge(sheen, x - 7 + i * 1.1, y + 1.7 + i * 0.6, x + 7 - i * 1.3, y + 1.7 + i * 0.6, 0.2)
  p.fill(sheen, '#ffc26a', 0.85)
}
/** Pont à haubans : pylône en épingle, câbles, tablier souligné de lampes. */
const bridge: Step = (p, f) => {
  const k = Math.min(1, f.half / 64), x = f.half - 17 * k, W = f.wide, top = -f.up * 0.62, deck = -4.4, tall = Math.max(top, -34)
  const wires = new Path2D()
  for (let i = 1; i < 13; i++) {
    const d = i * 4.1 * k
    for (const s of [-1, 1]) { wires.moveTo(x, tall + 1.6 + i * 0.72); wires.lineTo(x + s * d, deck) }
  }
  p.line(wires, '#c9b2f0', 0.13, 0.9)
  const pylon = new Path2D('M0 0')
  pylon.moveTo(x - 0.75, tall); pylon.lineTo(x + 0.75, tall); pylon.lineTo(x + 1.1, tall + 12); pylon.lineTo(x + 4.4 * k, deck); pylon.lineTo(x + 3.6 * k, 1.6); pylon.lineTo(x + 2 * k, 1.6); pylon.lineTo(x + 2.7 * k, deck); pylon.lineTo(x, tall + 13.6)
  pylon.lineTo(x - 2.7 * k, deck); pylon.lineTo(x - 2 * k, 1.6); pylon.lineTo(x - 3.6 * k, 1.6); pylon.lineTo(x - 4.4 * k, deck); pylon.lineTo(x - 1.1, tall + 12); pylon.closePath()
  p.paper(pylon, '#7d6bb8', 0.7)
  const x0 = x - 52 * k
  p.paper(poly([x0, deck + 0.9], [x0 + 8, deck], [W, deck - 0.4], [W, deck + 1], [x0 + 8, deck + 1.3], [x0, deck + 1.7]), '#5d4f97', 0.6)
  const lamps = new Path2D(), piers = new Path2D()
  for (let q = x0 + 3; q < W; q += 3.3) lamps.addPath(disc(q, deck - 0.5, 0.36))
  for (let q = x0 + 6; q < x - 8 * k; q += 11 * k) piers.rect(q, deck + 1, 1.2, 4.4)
  p.fill(piers, '#5d4f97')
  p.fill(lamps, HOT)
}

const quay: Step = (p, f) => {
  const { r } = p, h = f.half, k = Math.min(1, h / 62), W = f.wide, low = f.deck + 8
  // Gradins de pierre du quai, à gauche ; berge plantée à droite
  const steps = [[-h * 0.3, 14.6], [-h * 0.4, 12.4], [-h * 0.5, 10.2]] as const
  steps.forEach(([x, y], i) => {
    p.paper(poly([-W, y], [x, y], [x + 4 * k, low], [-W, low]), [STONE, '#4d4070', QUAY][i]!, 0.9)
    const l = new Path2D(), j = new Path2D()
    gouge(l, -W, y + 0.45, x - 0.4, y + 0.45, 0.34)
    for (let q = -W + 5; q < x - 3; q += r.in(7, 11)) gouge(j, q, y + 1.1, q + 0.2, y + 2.4, 0.13)
    p.fill(l, i === 1 ? WARM : '#a68fd6', i === 1 ? 0.95 : 0.8)
    p.fill(j, '#241d40')
  })
  const e = crest(r, 0, 0.5, 30), a = h * 0.34, bank = (x: number) => 14 - 4.6 * Math.max((x - a) / (h - a), 0) ** 1.3 + e(x) + 16 * Math.max(1 - (x - a) / 12, 0) ** 2
  p.paper(land(bank, a, W, low, 1), QUAY, 0.9)
  p.fill(furrows(r, bank, a + 9, W, [1, 2.4, 4.2, 6.4], 5, 3, 0.2), '#6a5791')
}
function lamp(p: Pen, x: number, y: number, h: number, side: 1 | -1) {
  const q = new Path2D()
  q.moveTo(x - 0.5, y); q.lineTo(x - 0.24, y - h + 3); q.quadraticCurveTo(x - 0.1 * side, y - h, x + 4 * side, y - h - 0.2); q.lineTo(x + 4 * side, y - h + 0.5); q.quadraticCurveTo(x + 0.7 * side, y - h + 0.6, x + 0.36, y - h + 3.2); q.lineTo(x + 0.55, y); q.closePath()
  p.paper(q, '#1d1838', 0.4)
  // Halo de papier : trois disques, sans flou
  for (const [r, a] of [[4.6, 0.13], [2.9, 0.22], [1.5, 0.5]] as const) p.fill(disc(x + 4 * side, y - h + 0.9, r), WARM, a)
  p.fill(disc(x + 4 * side, y - h + 0.7, 0.8), HOT)
}
/** Arbre de quai, large et bas, éclairé par dessous. */
function rain(p: Pen, x: number, y: number, h: number) {
  const { r } = p, k = h / 26, t = new Path2D()
  t.moveTo(x - 1.3 * k, y); t.bezierCurveTo(x - 0.6 * k, y - 6 * k, x - 1.4 * k, y - 10 * k, x - 7 * k, y - 16 * k); t.lineTo(x - 5.4 * k, y - 16.6 * k)
  t.bezierCurveTo(x - 1 * k, y - 12 * k, x - 0.2 * k, y - 11 * k, x + 0.6 * k, y - 17 * k); t.lineTo(x + 2 * k, y - 17 * k); t.bezierCurveTo(x + 1.4 * k, y - 11 * k, x + 3 * k, y - 11 * k, x + 7.4 * k, y - 15.4 * k)
  t.lineTo(x + 6.6 * k, y - 16.6 * k); t.bezierCurveTo(x + 2 * k, y - 11.6 * k, x + 1.3 * k, y - 6 * k, x + 1.7 * k, y); t.closePath()
  p.paper(t, '#2b1f3e', 0.6)
  for (const [dx, dy, rx, ry, c] of [[-7, -18, 9, 4.6, LEAF], [7.4, -18, 9, 4.4, LEAF], [0, -21.6, 11, 5.4, '#2b5659']] as const) {
    p.paper(foliage(r, x + dx * k, y + dy * k, rx * k, ry * k, 14), c, 0.9)
    p.fill(leaves(r, x + dx * k, y + dy * k + 0.8 * k, rx * 0.76 * k, ry * 0.56 * k, 18, 1.8 * k, 0.26 * k), LIT)
  }
}
/** Palmier royal du boulevard : fût droit et clair, panache court. */
function royal(p: Pen, x: number, y: number, h: number) {
  const { r } = p, k = h / 30, ty = y - 25 * k, a = new Path2D(), b = new Path2D()
  p.paper(poly([x - 0.9 * k, y], [x - 0.55 * k, ty], [x + 0.55 * k, ty], [x + 0.9 * k, y]), '#8d7db4', 0.5)
  p.fill(poly([x + 0.2 * k, y], [x + 0.12 * k, ty], [x + 0.55 * k, ty], [x + 0.9 * k, y]), '#5b4c86')
  for (let i = 0; i < 11; i++) {
    const t = -Math.PI * (i / 10), l = 7.4 * k * r.in(0.86, 1.1), ex = x + Math.cos(t) * l, ey = ty + Math.sin(t) * l * 0.62 + Math.abs(Math.cos(t)) * 2.6 * k
    gouge(i % 2 ? a : b, x, ty, ex, ey, 0.9 * k, (Math.cos(t) > 0 ? -1 : 1) * 1.5 * k)
  }
  p.paper(a, LEAF, 0.6)
  p.paper(b, LIT, 0.4)
}
const promenade: Step = (p, f) => {
  const h = f.half, k = Math.min(1, h / 62)
  royal(p, -h + 47 * k, 11, 27)
  royal(p, -h + 36 * k, 11.4, 32)
  rain(p, -h + 11 * k, 12.6, 34)
  lamp(p, -h + 28 * k, 13, 23, 1)
  lamp(p, -h + 54 * k, 13.6, 16, 1)
  // Guinguette du quai, bouteilles de sirop alignées sous la lampe
  const x = -h - 4 * k, y = 13.4
  p.paper(poly([x, y], [x, y - 13], [x + 15 * k, y - 13], [x + 15 * k, y]), '#e0923f', 0.7)
  p.fill(poly([x, y - 4.6], [x + 15.6 * k, y - 4.6], [x + 15.6 * k, y], [x, y]), '#2c6f78')
  const jars = new Path2D(), jars2 = new Path2D()
  for (let i = 0; i < 9; i++) (i % 2 ? jars : jars2).rect(x + (1 + i * 1.55) * k, y - 7, 0.95 * k, 2.2)
  p.fill(jars, '#c2362f')
  p.fill(jars2, '#fff0b0')
  p.paper(poly([x - 1, y - 12.6], [x + 17 * k, y - 12.6], [x + 14.6 * k, y - 16], [x - 1, y - 16]), '#a3323c', 0.7)
  rain(p, h - 4 * k, 11.8, 27)
  lamp(p, h - 26 * k, 14.2, 18, -1)
  royal(p, h - 34 * k, 13, 21)
}
/** Jacinthes d'eau : feuilles rondes et épis mauves qui dérivent au premier plan. */
const hyacinths: Step = (p, f) => {
  const { r } = p, b = f.down + 0.5, h = f.half
  for (const s of [-1, 1]) {
    const pads = new Path2D(), lit = new Path2D(), petals = new Path2D(), eyes = new Path2D()
    for (let i = 0; i < 15; i++) {
      const x = s * (h - r.in(-2, 23)), y = b - r.in(0, 5) * (1 - Math.abs(Math.abs(x) - h) / 34)
      pads.addPath(foliage(r, x, y, r.in(2, 3.4), r.in(1.4, 2.2), 7, 0.08))
      gouge(lit, x - 1.4, y - 0.4, x + 1.2, y - 0.9, 0.24, -0.4)
    }
    for (let i = 0; i < 5; i++) {
      const x = s * (h - 2 - i * 3.9 + r.in(-0.8, 0.8)), y = b - r.in(6, 9.4) + i * 0.8
      for (let j = 0; j < 7; j++) petals.addPath(foliage(r, x + Math.sin(j * 2.4) * 1.05, y + j * 0.72, 1.1, 0.9, 6, 0.05))
      eyes.addPath(disc(x, y + 1.6, 0.36))
      eyes.addPath(disc(x + 0.7, y + 3.2, 0.32))
    }
    p.fill(pads, '#173f42')
    p.fill(lit, '#3f8c6b')
    p.fill(petals, '#a77be0')
    p.fill(eyes, '#ffe08a')
  }
}

export const ebrie: Scenery = {
  seed: 37,
  shadow: '#120c2c',
  light: '#e6d8ff', dark: '#120c2c', sky: SKY[1]!,
  waves: ['#3e3b80', '#323473', '#292c65', '#212555', '#191d45', '#121534'],
  foam: '#a9b4f5', trough: '#0b0c24',
  hull: { side: '#5a3340', shade: '#371f33', deck: '#8a5a55', plank: '#6a4046', rim: '#41253a', rimLight: '#ffab62', band: '#e9d6c8', motif: '#1c1230' },
  motes: { color: '#ffe08a', rise: 0.35, count: 16 },
  rim: '#9a8ee0',
  back: [sky, skyline, plateau, bridge, lagoon],
  near: [quay, promenade],
  fore: [hyacinths],
}
