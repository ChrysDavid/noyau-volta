import type { GameEvent, GameState } from '@/contracts'
import { defaultConfig } from '@/contracts/config'
import { CHAMPION_X, LANE, TEAM } from '@/render/layout'
import { clamp, damp } from '@/render/util'
import type { Scenery } from './scenery'
import { dice, fade, fill, gouge, KAOLIN, line, mix, NIGHT, type G } from './paint'

/** Étendue de la coque, en centimètres, pour la garder en image. */
export const HULL = { top: -204, bottom: 180 }
/** Tout est en centimètres : pieds des champions à y = 0, y vers le bas. */
const L = LANE * 100, STAND = CHAMPION_X * 100
/** Bords de la piste, arrière et avant. */
const BACK = -27, FRONT = 24
const COLS = 20
const COL = (L * 2) / COLS

const hullShape = () => {
  const deck = new Path2D('M-1120-176C-1010-60-930-36-820-36L820-36C930-36 1010-60 1120-176C1040-20 940 40 820 40L-820 40C-940 40-1040-20-1120-176Z')
  const side = new Path2D('M-1138-196C-1050-24-950 40-820 40L820 40C950 40 1050-24 1138-196C1120-40 1010 150 880 176L-880 176C-1010 150-1120-40-1138-196Z')
  const shade = new Path2D('M-1010 60C-940 104-880 118-800 118L800 118C880 118 940 104 1010 60C960 140 920 168 880 176L-880 176C-920 168-960 140-1010 60Z')
  const rim = new Path2D('M-1138-196C-1050-24-950 36-820 36L820 36C950 36 1050-24 1138-196L1150-184C1070-8 960 54 820 54L-820 54C-960 54-1070-8-1150-184Z')
  const rimLight = new Path2D('M-1138-196C-1050-24-950 37-820 37L820 37C950 37 1050-24 1138-196')
  const back = new Path2D('M-1120-176C-1010-58-930-34-820-34L820-34C930-34 1010-58 1120-176')
  const band = new Path2D('M-1010 28C-950 62-890 72-820 72L820 72C890 72 950 62 1010 28L1002 56C946 88 890 100 820 100L-820 100C-890 100-946 88-1002 56Z')
  return { deck, side, shade, rim, rimLight, back, band }
}
/** Lames du pont et frise de triangles, comme les pirogues peintes du littoral. */
const carve = () => {
  const r = dice(5), plank = new Path2D(), light = new Path2D(), earth = new Path2D(), water = new Path2D(), kaolin = new Path2D()
  for (const y of [-22, -8, 8, 24]) {
    for (let x = -900; x < 900; ) {
      const l = r.in(90, 210)
      gouge(plank, x, y, x + l, y, 1.5, 0)
      if (r() < 0.6) gouge(light, x + l * 0.2, y + 5, x + l * 0.7, y + 5, 0.9, 0)
      x += l + r.in(5, 16)
    }
  }
  const T = 44
  for (let i = -19; i < 19; i++) {
    const x = i * T + T / 2, side = x < 0 ? earth : water
    side.moveTo(x - T / 2 + 3, 97)
    side.lineTo(x, 75)
    side.lineTo(x + T / 2 - 3, 97)
    side.closePath()
    kaolin.moveTo(x - 5, 95)
    kaolin.lineTo(x, 87)
    kaolin.lineTo(x + 5, 95)
    kaolin.closePath()
  }
  return { plank, light, earth, water, kaolin }
}
const rails = () => {
  const front = new Path2D(), back = new Path2D(), ticks = new Path2D(), mid = new Path2D(), hatch = new Path2D()
  front.moveTo(-L - 16, FRONT); front.lineTo(L + 16, FRONT); front.lineTo(L + 20, FRONT + 17); front.lineTo(-L - 20, FRONT + 17); front.closePath()
  back.moveTo(-L - 8, BACK - 8); back.lineTo(L + 8, BACK - 8); back.lineTo(L + 10, BACK); back.lineTo(-L - 10, BACK); back.closePath()
  for (let i = -10; i <= 10; i++) {
    const x = (i / 10) * L, w = i % 5 ? 1.7 : 3.2
    ticks.rect(x - w, FRONT + (i % 5 ? 5 : 2), w * 2, i % 5 ? 9 : 13)
  }
  mid.moveTo(-9, FRONT + 17); mid.lineTo(0, FRONT + 4); mid.lineTo(9, FRONT + 17); mid.closePath()
  // Zone de perte, hachurée aux deux bouts
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const x = s * (L - 4 - i * 14)
      hatch.moveTo(x, BACK + 2); hatch.lineTo(x - s * 7, BACK + 2); hatch.lineTo(x - s * 19, FRONT - 2); hatch.lineTo(x - s * 12, FRONT - 2); hatch.closePath()
    }
  }
  return { front, back, ticks, mid, hatch }
}
/** Portique : une défense dressée, recourbée vers la piste. Dessiné pour le camp droit. */
const gateShape = () => ({
  body: new Path2D('M-22 34C10-24 38-92 35-148C32-196 6-232-36-243C-64-250-86-238-96-214L-82-184C-78-202-62-212-44-208C-16-202-1-176 1-146C5-94-16-34-46 22Z'),
  strip: new Path2D('M-28 20C4-36 22-96 19-147C16-188-6-218-40-226'),
  foot: new Path2D('M-58 14L-8 14L0 40L-66 40Z'),
  /** Bagues de manche : une par manche gagnée. */
  rings: [
    { x: -4, y: -36, a: 0.5 },
    { x: 11, y: -78, a: 0.24 },
  ],
  ring: new Path2D('M-27-8C-10-2 10-2 27-8L27 7C10 13-10 13-27 7Z'),
})
const pebble = () => {
  // Une dalle de latérite : dessus à cinq côtés, tranche avant
  const top: Path2D[] = [], side: Path2D[] = []
  const r = dice(9)
  for (let i = 0; i < COLS; i++) {
    const x = -L + (i + 0.5) * COL, w = COL * 0.5, j = r.in(-2, 2), m = r.in(-6, 6)
    const t = new Path2D(), s = new Path2D()
    t.moveTo(x - w + 1, BACK + 4); t.lineTo(x + w * 0.2, BACK + 2); t.lineTo(x + w - 1, BACK + 5); t.lineTo(x + w - 2 + j, FRONT - 5); t.lineTo(x + m * 0.3, FRONT - 2); t.lineTo(x - w + 2 + j, FRONT - 5); t.closePath()
    s.moveTo(x - w + 2 + j, FRONT - 6); s.lineTo(x + w - 2 + j, FRONT - 6); s.lineTo(x + w - 2 + j, FRONT + 4); s.lineTo(x - w + 2 + j, FRONT + 4); s.closePath()
    top.push(t)
    side.push(s)
  }
  return { top, side }
}

export class Boat {
  /** Onde de poussée qui parcourt la piste, hauteur par colonne. */
  private rise = new Float32Array(COLS)
  private vel = new Float32Array(COLS)
  private surge: { x: number; dir: 1 | -1; power: number }[] = []
  private danger = [0, 0]
  /** Arrivée des bagues gagnées, 0..1. */
  private hoist = [0, 0, 0, 0]
  private t = 0
  private s = { ...hullShape(), ...carve(), ...rails(), gate: gateShape(), slab: pebble() }

  onEvent(e: GameEvent) {
    if (e.type === 'push') this.surge.push({ x: e.player === 0 ? -L : L, dir: e.player === 0 ? 1 : -1, power: 0.35 + e.power * 0.65 })
    if (e.type === 'echo-fired') this.surge.push({ x: e.dir > 0 ? -L : L, dir: e.dir, power: 0.3 + e.power * 0.5 })
  }

  reset() {
    this.rise.fill(0)
    this.vel.fill(0)
    this.surge = []
    this.danger.fill(0)
    this.hoist.fill(0)
  }
  update(state: GameState, x: number, dt: number, calm: boolean) {
    // Mouvement réduit : flèches, clapotis et tirets restent dessinés, mais immobiles
    if (!calm) this.t += dt
    for (const w of this.surge) {
      const from = w.x
      w.x += w.dir * 1900 * dt
      if (calm) continue
      for (let i = 0; i < COLS; i++) {
        const cx = -L + (i + 0.5) * COL
        // L'onde soulève la piste jusqu'au noyau, pas au-delà
        if ((cx - from) * w.dir >= 0 && (w.x - cx) * w.dir > 0 && (x * 100 - cx) * w.dir > -20) this.vel[i]! += 340 * w.power
      }
    }
    this.surge = this.surge.filter((w) => Math.abs(w.x) <= L + 60)
    for (let i = 0; i < COLS; i++) {
      this.vel[i]! += (-this.rise[i]! * 260 - this.vel[i]! * 15) * dt
      this.rise[i]! = Math.max(-3, this.rise[i]! + this.vel[i]! * dt)
    }
    const p = state.core.position, live = state.phase === 'playing'
    this.danger[0] = damp(this.danger[0]!, live && p < -0.62 ? clamp((-p - 0.62) / 0.3) : 0, 10, dt)
    this.danger[1] = damp(this.danger[1]!, live && p > 0.62 ? clamp((p - 0.62) / 0.3) : 0, 10, dt)
    for (let i = 0; i < 4; i++) this.hoist[i] = damp(this.hoist[i]!, state.players[i < 2 ? 0 : 1].roundsWon > i % 2 ? 1 : 0, 6, dt)
  }

  /** Coque, pont, frise et cercles peints : rien n'y bouge. */
  hull(g: G, k: Scenery, detail: boolean) {
    const { s } = this, h = k.hull
    fill(g, s.deck, h.deck)
    fill(g, s.plank, h.plank)
    if (detail) fill(g, s.light, mix(h.deck, h.rimLight, 0.7))
    line(g, s.back, h.rim, 7)
    fill(g, s.side, h.side)
    fill(g, s.shade, h.shade)
    fill(g, s.band, h.band)
    fill(g, s.earth, mix(TEAM[0], h.motif, 0.12))
    fill(g, s.water, mix(TEAM[1], h.motif, 0.2))
    if (detail) fill(g, s.kaolin, h.band)
    fill(g, s.rim, h.rim)
    line(g, s.rimLight, h.rimLight, 3.5)
    this.mats(g, h.shade)
  }

  /** Cercle peint sous chaque champion, à la couleur du camp, plein ou en tirets selon le camp. */
  private mats(g: G, shade: string) {
    for (const i of [0, 1] as const) {
      const cx = i ? STAND : -STAND, m = new Path2D()
      m.ellipse(cx, 0, 186, 27, 0, 0, Math.PI * 2)
      fill(g, m, fade(shade, 0.5))
      line(g, m, TEAM[i], 4)
      const inner = new Path2D()
      inner.ellipse(cx, 0, 168, 23, 0, 0, Math.PI * 2)
      g.setLineDash(i ? [10, 9] : [])
      line(g, inner, fade(TEAM[i], 0.7), 2)
      g.setLineDash([])
    }
  }

  /** Piste : terre à gauche du noyau, eau à droite. `x` en mètres. */
  lane(g: G, state: GameState, x: number, detail: boolean) {
    const { s, rise } = this, edge = clamp(x * 100, -L, L)
    const bed = new Path2D()
    bed.rect(-L - 10, BACK - 4, L * 2 + 20, FRONT - BACK + 10)
    fill(g, bed, NIGHT)
    fill(g, s.back, '#22302e')
    // Terre à gauche du noyau : dalles soulevées par l'onde
    const n = clamp(Math.ceil((edge + L) / COL), 0, COLS)
    const ground = new Path2D()
    ground.rect(-L, BACK, edge + L, FRONT - BACK)
    fill(g, ground, '#7c2b12')
    if (n) {
      const top = new Path2D(), side = new Path2D(), hot = new Path2D()
      for (let i = 0; i < n; i++) {
        const y = -Math.max(rise[i]!, 0), m = { f: y } as DOMMatrix2DInit
        if (i === n - 1 && edge - (-L + i * COL) < COL * 0.75) break
        if (y < -2) side.addPath(s.slab.side[i]!, { d: 1 - y / 9, f: y - (FRONT - 6) * (-y / 9) } as DOMMatrix2DInit)
        ;(y < -7 ? hot : top).addPath(s.slab.top[i]!, m)
      }
      fill(g, side, '#a03a17')
      fill(g, top, '#d25a2b')
      fill(g, hot, '#ff9a55')
    }
    // Eau à droite : nappe claire, vaguelettes sombres et crête blanche
    const swell = new Path2D(), lit = new Path2D(), curl = new Path2D()
    swell.moveTo(edge, FRONT)
    swell.lineTo(edge, BACK)
    const first = clamp(Math.floor((edge + L) / COL), 0, COLS - 1)
    for (let i = first; i < COLS; i++) {
      const x = Math.max(-L + (i + 0.5) * COL, edge), y = BACK - Math.max(rise[i]!, 0) * 1.25
      swell.quadraticCurveTo(x - COL * 0.25, y, x, y)
    }
    swell.lineTo(L, BACK)
    swell.lineTo(L, FRONT)
    swell.closePath()
    fill(g, swell, '#2d6f95')
    for (let i = first; i < COLS; i++) {
      const x = -L + (i + 0.5) * COL
      if (x - COL * 0.4 < edge) continue
      const up = Math.max(rise[i]!, 0)
      for (let j = 0; j < (detail ? 3 : 2); j++) {
        const y = BACK + 9 + j * 14 - up * 0.8, o = Math.sin(this.t * 2.2 + i * 1.7 + j * 2.4) * 7
        gouge(j % 2 ? lit : curl, x - 15 + o, y, x + 15 + o, y, 2.4, -3)
      }
      if (up > 5) gouge(curl, x - COL * 0.55, BACK - up * 1.2 + 3, x + COL * 0.55, BACK - up * 1.2 + 3, 3.4, -4)
    }
    fill(g, lit, '#7fc4d8')
    fill(g, curl, '#e2f6f4')
    const near = Math.max(...this.danger)
    fill(g, s.hatch, near > 0.02 ? mix(NIGHT, '#ff5b3a', near, 0.9) : fade(NIGHT, 0.55))
    // Ligne de front, bien visible sous le noyau
    const front = new Path2D()
    front.rect(edge - 3.5, BACK - 6, 7, FRONT - BACK + 8)
    fill(g, front, '#fff3cf')
    fill(g, s.front, '#1c2826')
    fill(g, s.ticks, '#efe3c6')
    fill(g, s.mid, '#1c2826')
    if (state.overtime) {
      // Prolongation : deux bornes à ±0,2 ; les franchir suffit pour gagner
      const m = new Path2D(), a = defaultConfig.overtimeLead * L, pulse = 1 + Math.sin(this.t * 7) * 0.12
      for (const q of [-1, 1]) {
        m.moveTo(q * a - 9 * pulse, BACK - 34); m.lineTo(q * a + 9 * pulse, BACK - 34); m.lineTo(q * a, BACK - 12); m.closePath()
        m.rect(q * a - 2.5, BACK - 12, 5, FRONT - BACK + 12)
      }
      line(g, m, NIGHT, 5)
      fill(g, m, '#ffd46b')
    }
    if (state.drift && state.phase === 'playing') {
      // Courant qui pousse contre le joueur passif : filets qui défilent
      const d = new Path2D(), dir = state.drift
      for (let i = 0; i < 9; i++) {
        const x = (((i / 9) * 2 * L + this.t * 150 * dir) % (2 * L) + 2 * L) % (2 * L) - L
        d.moveTo(x - 12 * dir, -9); d.lineTo(x + 6 * dir, -1); d.lineTo(x - 12 * dir, 7); d.lineTo(x - 6 * dir, -1); d.closePath()
      }
      fill(g, d, fade(KAOLIN, 0.85))
    }
    // Curseur gradué
    const c = new Path2D()
    c.moveTo(edge - 9, FRONT + 19); c.lineTo(edge, FRONT + 1); c.lineTo(edge + 9, FRONT + 19); c.closePath()
    fill(g, c, '#ffe7a6')
  }

  /** Un portique par camp, avec une bague par manche gagnée. */
  gates(g: G, state: GameState) {
    const { gate } = this.s
    for (const i of [0, 1] as const) {
      const d = this.danger[i]!, tremble = d * Math.sin(this.t * 46) * 1.6
      g.save()
      if (!i) g.scale(-1, 1)
      g.translate(L + 42 + tremble, 0)
      line(g, gate.body, NIGHT, 5)
      fill(g, gate.body, '#26302f')
      line(g, gate.strip, TEAM[i], 8.5)
      if (d > 0.04) {
        // Danger : la bande passe en tirets qui défilent vers le bas
        g.setLineDash([16, 16])
        g.lineDashOffset = -this.t * 130
        line(g, gate.strip, d > 0.5 ? '#fff' : KAOLIN, 8.5 * d)
        g.setLineDash([])
        g.lineDashOffset = 0
      }
      gate.rings.forEach((r, j) => {
        const up = this.hoist[i * 2 + j]!, won = state.players[i].roundsWon > j
        g.save()
        g.translate(r.x, r.y)
        g.rotate(r.a)
        if (won || up > 0.05) {
          const k = 1 + Math.sin(Math.min(up, 1) * Math.PI) * 0.5
          g.scale(k, k)
          line(g, gate.ring, NIGHT, 7)
          fill(g, gate.ring, '#ffcf5c')
          line(g, gate.ring, '#fff6d8', 2.2)
        } else {
          fill(g, gate.ring, NIGHT)
          line(g, gate.ring, fade(KAOLIN, 0.55), 2)
        }
        g.restore()
      })
      fill(g, gate.foot, '#26302f')
      g.restore()
    }
  }
}
