import type { GameEvent, GameState } from '@/contracts'
import { CORE_Y } from '@/render/layout'
import { clamp, damp, Spring } from '@/render/util'
import { eye, type Hide } from './champion'
import { fade, fill, Frame, gouges, KAOLIN, LIGHT, line, NIGHT, ribbon, within, type G } from './paint'
import type { Shot } from './view'

/** Hors du jeu, devant la pirogue ou derrière elle, comme en 3D. */
type Place = 'away' | 'front' | 'back'
/** Du disque aux oreilles, en centimètres. */
const TALL = 230

const twin = (d: string) => {
  const p = new Path2D(d), both = new Path2D()
  both.addPath(p)
  both.addPath(p, { a: -1, d: 1 } as DOMMatrix2DInit)
  return both
}
const dabs = (l: readonly (readonly [x: number, y: number, rx: number, ry: number, a: number])[]) => {
  const p = new Path2D()
  for (const [x, y, rx, ry, a] of l) {
    p.moveTo(x + Math.cos(a) * rx, y + Math.sin(a) * rx)
    p.ellipse(x, y, rx, ry, a, 0, Math.PI * 2)
  }
  return p
}
/** Assise de face sur son disque : elle ne penche pour aucun camp tant qu'elle n'a pas désigné de vainqueur. */
const shapes = () => ({
  top: new Path2D('M-94 0C-94-8-52-15 0-15C52-15 94-8 94 0C94 8 52 15 0 15C-52 15-94 8-94 0Z'),
  topLight: new Path2D('M-70 2C-60 8-30 12 0 12C38 12 70 8 86 1C80 7 48 13 0 13C-36 13-62 9-70 2Z'),
  under: new Path2D('M-94 0C-82 20-48 32-26 34L26 34C48 32 82 20 94 0C80 10 46 15 0 15C-46 15-80 10-94 0Z'),
  jet: new Path2D('M-24 34L24 34L17 43L-17 43Z'),
  breath: gouges([[-30, 53, 30, 53, 2.4], [-17, 63, 17, 63, 1.8], [-8, 72, 8, 72, 1.4]]),
  tail: new Path2D('M46-20C74-24 90-44 91-68C92-82 87-92 80-97C84-84 80-72 74-61C66-46 56-39 42-38Z'),
  tuft: new Path2D('M93-58C103-78 99-102 85-114C85-103 78-97 72-90C76-77 74-66 69-57C77-50 87-50 93-58Z'),
  body: new Path2D('M-28-134C-46-124-52-104-48-82C-70-74-80-44-70-14C-67-4-58 0-46 0L46 0C58 0 67-4 70-14C80-44 70-74 48-82C52-104 46-124 28-134C12-142-12-142-28-134Z'),
  bodyShade: new Path2D('M-28-134C-46-124-52-104-48-82C-70-74-80-44-70-14C-67-4-58 0-46 0L-24 0C-48-8-58-34-46-62C-36-84-38-112-28-134Z'),
  bodyLight: new Path2D('M49-81C68-73 77-46 71-22C67-44 59-60 45-70ZM28-134C44-125 51-106 48-86C45-104 37-120 20-131Z'),
  chest: new Path2D('M-19-130C-30-104-28-70-17-38C-9-24 9-24 17-38C28-70 30-104 19-130C8-137-8-137-19-130Z'),
  fur: gouges([[-10, -92, -6, -80, 2.2], [9, -88, 5, -77, 2.2], [-2, -76, 0, -64, 2.2], [-9, -66, -6, -56, 1.8], [8, -62, 5, -52, 1.8]]),
  spots: dabs([
    [-57, -60, 6.5, 4.6, 0.5], [-66, -42, 5.4, 4, -0.4], [-51, -38, 5.6, 4.4, 0.2], [-61, -23, 5, 3.6, 0.6], [-43, -97, 4.4, 6, 0.3], [-39, -114, 3.4, 4.6, 0],
    [56, -64, 5.4, 4.2, -0.4], [67, -47, 5.4, 4, 0.5], [52, -43, 5.2, 4.4, 0], [62, -27, 5.2, 3.6, -0.5], [43, -94, 4.6, 5.6, -0.3], [40, -112, 3.6, 4.4, 0.2],
  ]),
  paws: twin('M-78-2C-82-17-69-26-54-24C-40-22-33-12-34-2C-35 2-76 2-78-2Z'),
  toes: twin('M-66-3C-66-9-65-13-62-15M-54-3C-54-10-53-14-51-16'),
  neck: new Path2D('M-23-162L-28-120C-14-110 14-110 28-120L23-162Z'),
  tufts: twin('M-22-146L-43-142L-33-133L-48-122L-32-118L-20-108Z'),
  collar: new Path2D('M-30-133C-14-121 14-121 30-133L34-119C16-105-16-105-34-119ZM-26-146C-12-137 12-137 26-146L29-137C13-127-13-127-29-137Z'),
  collarLine: new Path2D('M-29-126C-14-115 14-115 29-126M-25-141C-12-133 12-133 25-141'),
  /** Le même signe que le noyau : elle en est la gardienne. */
  medal: new Path2D('M-14-99C-12-108-6-112 0-112C6-112 12-108 14-99C12-90 6-86 0-86C-6-86-12-90-14-99Z'),
  medalWave: new Path2D('M-12-95C-6-106 5-92 12-103L9-107C3-100-6-110-13-101Z'),
  ear: new Path2D('M-19-204C-24-224-43-233-54-224C-65-213-59-193-43-186C-34-183-23-191-19-204Z'),
  earIn: new Path2D('M-27-204C-31-217-43-223-50-216C-56-208-52-197-43-193C-37-191-30-196-27-204Z'),
  crest: new Path2D('M-18-199L-22-219L-10-211L-5-232L3-212L14-226L13-209L23-213L18-198C8-204-8-204-18-199Z'),
  skull: new Path2D('M0-209C-21-210-39-200-42-181C-44-168-41-158-34-150L-39-141L-27-141C-16-131 16-131 27-141L39-141L34-150C41-158 44-168 42-181C39-200 21-210 0-209Z'),
  skullShade: new Path2D('M0-209C-21-210-39-200-42-181C-44-168-41-158-34-150L-39-141L-27-141C-22-136-16-134-10-133C-30-146-36-166-30-186C-26-198-14-206 0-209Z'),
  blaze: new Path2D('M-8-207C-5-192-5-180-8-166L8-166C5-180 5-192 8-207C3-209-3-209-8-207Z'),
  mask: twin('M-36-186C-31-197-16-198-8-187C-6-176-12-166-22-165C-33-166-38-176-36-186Z'),
  brows: twin('M-31-198C-25-204-17-203-12-198C-18-200-25-200-31-195Z'),
  snout: new Path2D('M-21-162C-28-151-27-139-18-133C-8-127 8-127 18-133C27-139 28-151 21-162C13-172-13-172-21-162Z'),
  snoutLight: new Path2D('M-13-166C-8-170 8-170 13-166C10-162 5-161 0-161C-5-161-10-162-13-166Z'),
  nose: new Path2D('M-10-163C-10-171 10-171 10-163C9-155 4-152 0-152C-4-152-9-155-10-163Z'),
  glint: new Path2D('M-6-166C-4-169 1-169 3-167C0-165-3-164-6-166Z'),
  grin: new Path2D('M-18-147C-13-138-3-138 0-147C3-138 13-138 18-147M0-152L0-146'),
  fangs: twin('M-13-135L-9-123L-5-133Z'),
})
type Shapes = ReturnType<typeof shapes>

/**
 * L'arbitre : une hyène tachetée sur son disque volant. Elle bat le compte à rebours devant la pirogue, s'en va au départ,
 * puis revient lever la patte du côté du vainqueur. Jamais à l'image pendant le jeu.
 */
export class Referee {
  private s: Shapes = shapes()
  private head = new Frame()
  private x = new Spring(0, 46, 11)
  /** 0 : en place. Au-delà de 1 : sortie du cadre. */
  private gone = new Spring(1.2, 46, 11)
  private paws = [new Spring(0, 130, 13), new Spring(0, 130, 13)] as const
  private nod = new Spring(0, 120, 11)
  private ears = new Spring(0, 160, 12)
  private turn = new Spring(0, 60, 11)
  private jaw = new Spring(0, 200, 16)
  private place: Place = 'away'
  private side: -1 | 0 | 1 = 0
  private front = false
  private shown = false
  private calm = false
  private time = 0
  private beat = 0
  private blink = 2
  private lid = 0.2

  /** Elle bat la mesure du compte à rebours. */
  onEvent(e: GameEvent) {
    if (e.type !== 'countdown') return
    for (const p of this.paws) if (p.x > 0.3) p.kick(-5)
    this.nod.kick(4)
    this.jaw.kick(9)
    this.beat = 1
  }

  /** `film` : présence imposée par la mise en scène de l'introduction. */
  /** Elle n'est plus là : la partie suivante la fera revenir. */
  reset() {
    this.place = 'away'
    this.side = 0
    this.front = this.shown = false
    this.gone.set(1.2)
    for (const s of [...this.paws, this.x, this.nod, this.ears, this.turn, this.jaw]) s.set(0)
    this.beat = 0
  }
  update(state: GameState, menu: boolean, film: boolean | null, dt: number, calm: boolean) {
    const { phase } = state
    this.calm = calm
    const place: Place = film !== null ? (film ? 'back' : 'away') : menu ? 'away' : phase === 'countdown' || phase === 'round-over' ? 'front' : phase === 'match-over' ? 'back' : 'away'
    const winner = film !== null ? null : phase === 'round-over' ? state.lastRoundWinner : phase === 'match-over' ? state.matchWinner : null
    const s = winner === null ? 0 : winner ? 1 : -1
    if (place !== this.place || s !== this.side) {
      // Le départ : la patte tombe, puis elle file
      if (place === 'away') for (const p of this.paws) p.kick(p.x > 0.3 ? -9 : 0)
      else this.ears.kick(5)
      this.place = place
      this.side = s
    }
    let leaving = place === 'away' || (place === 'front') !== this.front
    if (leaving && (calm || !this.shown || this.gone.x > 1)) {
      this.shown = false
      this.gone.set(1.2)
      if (place === 'away') return
      this.front = place === 'front'
      this.x.set(s * (this.front ? 1.75 : 3.15))
      leaving = false
    }
    this.shown = true
    this.time += dt
    const t = this.time, far = s * (this.front ? 1.75 : 3.15)
    this.gone.step(leaving ? 1.6 : 0, dt)
    this.x.step(far, dt)
    if (calm) {
      // Mouvement réduit : elle est là ou n'y est pas, sans vol
      this.gone.set(0)
      this.x.set(far)
    }
    const right = s > 0 || (this.front && !s)
    this.paws[0].step(!leaving && !right ? 1 : 0, dt)
    this.paws[1].step(!leaving && right ? 1 : 0, dt)
    this.nod.step(0, dt)
    this.ears.step(s ? 0.5 : 0, dt)
    this.turn.step(s, dt)
    this.jaw.step(s ? 0.75 : 0, dt)
    this.beat = damp(this.beat, 0, 5, dt)
    this.blink -= dt
    if (this.blink < -0.11) this.blink = 2 + ((t * 7.31) % 1) * 3
    this.lid = damp(this.lid, this.blink < 0 ? 1 : s ? 0.04 : 0.26, 26, dt)
    this.head.pivot(null, 0, -138, this.turn.x * 0.07 + (calm ? 0 : Math.sin(t * 0.9) * 0.03), this.turn.x * 5, this.nod.x * 7 + (calm ? 0 : Math.sin(t * 1.8) * 0.8))
  }

  /** Une patte avant : épaule, coude, poignet, coussinet. Dressée pour donner le départ, tendue pour désigner. */
  private arm(i: 0 | 1) {
    const side = i ? 1 : -1, p = clamp(this.paws[i].x, -0.2, 1.3), point = this.side !== 0
    const wave = this.calm || !point ? 0 : Math.sin(this.time * 7) * 0.12 * p
    const a = p * (point ? 1.6 : 2) + wave, b = p * (point ? 1.88 : 2.78) + wave * 1.6
    const xs = [side * 23], ys = [-114], round = new Path2D()
    round.arc(xs[0]!, ys[0]!, 14.5, 0, Math.PI * 2)
    const add = (angle: number, l: number, inward = 0) => {
      xs.push(xs.at(-1)! + side * (Math.sin(angle) * l - inward * (1 - p)))
      ys.push(ys.at(-1)! + Math.cos(angle) * l)
    }
    add(a, 48, -4)
    add(b, 41, 5)
    add(b, 15)
    const from = (k: number) => [xs[1]! + (xs[2]! - xs[1]!) * k, ys[1]! + (ys[2]! - ys[1]!) * k] as const
    const [x0, y0] = from(0.42), [x1, y1] = from(0.72), w = [15, 11.5, 10, 14.5]
    return { round, path: ribbon(xs, ys, (n) => w[n]!), band: ribbon([x0, x1], [y0, y1], () => 12.5), spot: dabs([[xs[1]! - side * 3, ys[1]! + 2, 4.4, 3.6, 0.4], [(xs[0]! + xs[1]!) / 2 + side * 4, (ys[0]! + ys[1]!) / 2, 4, 4.6, 0]]) }
  }

  private trace(g: G, arms: readonly ReturnType<Referee['arm']>[], paint: (p: Path2D) => void) {
    const { s } = this
    paint(s.top)
    paint(s.under)
    paint(s.body)
    for (const a of arms) paint(a.path)
    within(g, this.head, () => {
      paint(s.skull)
      paint(s.crest)
      this.bothEars(g, () => paint(s.ear))
    })
  }
  private bothEars(g: G, draw: () => void) {
    for (const side of [1, -1]) {
      g.save()
      g.scale(side, 1)
      g.translate(-this.turn.x * side * 4, 0)
      g.translate(-30, -194)
      g.rotate(-this.ears.x * 0.22 * (side * this.turn.x > 0.3 ? 0.4 : 1))
      g.translate(30, 194)
      draw()
      g.restore()
    }
  }

  /** Où et à quelle taille, en pixels. Devant : sous la piste, au-dessus de l'eau. Derrière : au-dessus du noyau. */
  private seat(shot: Shot, w: number, h: number) {
    const cm = shot.s / 100
    if (!this.front) {
      const feet = shot.deck - (CORE_Y * 100 + 82) * cm, k = cm * 0.76
      return { x: shot.cx, feet, k, flight: -(feet + 50 * k) }
    }
    const top = shot.deck + 48 * cm, low = h * 0.93, tall = Math.max(Math.min(low - top, 250 * cm), 0.2 * Math.min(w, h)), feet = Math.min(low, top + tall)
    return { x: shot.cx, feet, k: tall / TALL, flight: h - feet + tall * 1.1 }
  }

  get inFront() {
    return this.front
  }

  draw(g: G, c: Hide, shot: Shot, w: number, h: number, fine: boolean, rim: string | undefined) {
    if (!this.shown) return
    const { s } = this, seat = this.seat(shot, w, h), t = this.time, turn = this.turn.x
    const x = seat.x + this.x.x * shot.s, bob = this.calm ? 0 : Math.sin(t * 1.9) * 4
    const out = (p: Path2D) => line(g, p, c.ink, 6)
    g.save()
    g.translate(x, seat.feet)
    g.scale(seat.k, seat.k)
    if (this.front && this.gone.x < 0.3) {
      // Le souffle du disque ride l'eau
      const rings = new Path2D()
      for (const [rx, y] of [[78, 34], [112, 40]] as const) {
        rings.moveTo(rx * 0.94, y - 4)
        rings.ellipse(0, y - 10, rx, rx * 0.17, 0, 0.36, Math.PI - 0.36)
      }
      line(g, rings, fade(KAOLIN, 0.6 * (1 - this.gone.x / 0.3)), 3.4)
    }
    g.translate(0, (this.gone.x * seat.flight) / seat.k + bob)
    g.rotate(clamp(this.x.v * 0.05, -0.3, 0.3))
    const arms = [this.arm(0), this.arm(1)] as const
    if (this.beat > 0.08 && !this.calm) {
      // À chaque temps, un contour doré en retard d'un pas : le signe de l'écho
      g.save()
      g.translate(-7, -4)
      this.trace(g, arms, (p) => line(g, p, fade(LIGHT, Math.min(this.beat * 1.6, 1)), 20))
      g.restore()
    }
    if (rim) this.trace(g, arms, (p) => line(g, p, rim, 12))

    // Disque
    out(s.under)
    out(s.top)
    fill(g, s.jet, LIGHT)
    fill(g, s.breath, fade(LIGHT, 0.8))
    fill(g, s.under, NIGHT)
    fill(g, s.top, '#1f403d')
    if (fine) fill(g, s.topLight, '#3b6660')
    line(g, s.top, LIGHT, 4.6)

    // Queue
    g.save()
    g.translate(46, -28)
    g.rotate(this.calm ? 0 : Math.sin(t * (this.side ? 8 : 2.4)) * (this.side ? 0.16 : 0.07))
    g.translate(-46, 28)
    out(s.tail)
    out(s.tuft)
    fill(g, s.tail, c.shade)
    fill(g, s.tuft, c.deep)
    g.restore()

    // Corps
    out(s.tufts)
    fill(g, s.tufts, c.deep)
    out(s.body)
    fill(g, s.body, c.base)
    fill(g, s.bodyShade, c.shade)
    fill(g, s.bodyLight, c.light)
    fill(g, s.chest, c.soft)
    if (fine) fill(g, s.fur, c.softShade)
    fill(g, s.spots, c.deep)
    out(s.paws)
    fill(g, s.paws, c.base)
    if (fine) line(g, s.toes, c.deep, 2.6)
    for (const a of arms) {
      const tone = a === arms[0] ? c.base : c.light
      out(a.round)
      out(a.path)
      fill(g, a.round, tone)
      fill(g, a.path, tone)
      if (fine) fill(g, a.spot, c.deep)
      fill(g, a.band, c.metal)
    }
    fill(g, s.neck, c.shade)
    fill(g, s.collar, c.metal)
    line(g, s.collarLine, c.glow, 3)
    out(s.medal)
    fill(g, s.medal, LIGHT)
    fill(g, s.medalWave, NIGHT)

    // Tête : les traits glissent plus ou moins selon leur relief, elle se tourne sans changer de dessin
    const at = (dx: number, draw: () => void) => {
      g.save()
      g.translate(turn * dx, 0)
      draw()
      g.restore()
    }
    within(g, this.head, () => {
      this.bothEars(g, () => {
        out(s.ear)
        fill(g, s.ear, c.base)
        fill(g, s.earIn, c.deep)
      })
      at(-3, () => {
        out(s.crest)
        fill(g, s.crest, c.deep)
      })
      const open = clamp(this.jaw.x, 0, 1.2)
      out(s.skull)
      fill(g, s.skull, c.base)
      fill(g, s.skullShade, c.shade)
      at(4, () => fill(g, s.blaze, c.light))
      at(6, () => {
        fill(g, s.mask, c.deep)
        if (fine) fill(g, s.brows, c.soft)
        const look = { lid: this.lid, gx: turn * 0.8, gy: 0.15, daze: 0, joy: 0, time: t }
        eye(g, -20.5, -181, 10, c, { ...look, brow: this.side ? -0.3 : 0.55 })
        eye(g, 20.5, -181, 10, c, { ...look, brow: this.side ? 0.3 : -0.55 })
      })
      at(10, () => {
        const jaw = new Path2D(), low = -131 + open * 15
        jaw.moveTo(-15, -140)
        jaw.bezierCurveTo(-15, low + 6, 15, low + 6, 15, -140)
        jaw.closePath()
        out(jaw)
        fill(g, jaw, open > 0.12 ? c.ink : c.shade)
        if (open > 0.12) {
          const tongue = new Path2D()
          tongue.ellipse(0, low - 3, 8, 4 + open * 2, 0, 0, Math.PI * 2)
          fill(g, tongue, c.copper)
        }
        out(s.snout)
        if (open > 0.12) fill(g, s.fangs, c.ivory)
        fill(g, s.snout, c.deep)
        fill(g, s.snoutLight, c.shade)
        line(g, s.grin, c.softShade, 3)
      })
      at(13, () => {
        fill(g, s.nose, c.ink)
        if (fine) fill(g, s.glint, c.softShade)
      })
    })
    g.restore()
  }
}
