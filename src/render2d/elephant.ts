import { lerp } from '@/render/util'
import { Champion, eye, leg, REST, type Hide, type LegShape, type PoseName, type Poses } from './champion'
import { fill, Frame, gouges, line, ribbon, within, type G } from './paint'

/** Terre. Dessiné tourné vers +x ; x et y en centimètres, y vers le bas, pieds à 0. */
const POSES: Poses = {
  charge: { x: -12, y: 15, tilt: -0.05, squash: 0.07, nod: 0.2, hx: -5, hy: 10, ear: 1.02, jaw: 0, lid: 0.3, brow: 0.95 },
  over: { x: -14, y: 22, tilt: -0.09, squash: 0.11, nod: 0.1, hx: -6, hy: 8, ear: 1.1, jaw: 0.25, lid: 0.12, brow: 1 },
  push: { x: 46, y: 8, tilt: 0.12, squash: -0.05, nod: -0.16, hx: 20, hy: 6, ear: -0.1, jaw: 0.75, lid: 0.25, brow: 1 },
  feint: { x: 24, y: 6, tilt: 0.05, squash: 0.02, nod: 0.26, hx: 8, hy: 4, ear: 0.9, jaw: 0, lid: 0.45, brow: 0.5 },
  parry: { x: 8, y: 22, tilt: 0.05, squash: 0.1, nod: 0.36, hx: -8, hy: 18, ear: 1.15, jaw: 0, lid: 0.62, brow: 1 },
  stun: { x: -18, y: 14, tilt: -0.03, squash: 0.05, nod: 0.12, hx: -4, hy: 10, ear: -0.15, jaw: 0.5, lid: 0, brow: -0.4 },
  win: { x: 26, y: -6, tilt: -0.2, squash: -0.03, nod: -0.3, hx: 0, hy: -8, ear: 1.1, jaw: 0.9, lid: 0, brow: -0.2, rear: 1 },
  lose: { x: -10, y: 34, tilt: 0.06, squash: 0.1, nod: 0.34, hx: 2, hy: 22, ear: -0.25, jaw: 0, lid: 0.5, brow: -1.7 },
}
/** Trompe : angle de chaque segment en degrés, 90 = vers le bas, 0 = vers l'adversaire. */
const TRUNK: Record<PoseName | 'rest', readonly number[]> = {
  rest: [74, 80, 84, 84, 78, 64, 40, 8],
  charge: [66, 48, 22, -14, -60, -112, -165, -215],
  over: [58, 34, 2, -40, -92, -150, -208, -262],
  push: [36, 16, 4, -4, -8, -8, -4, 4],
  feint: [58, 50, 44, 40, 30, 10, -20, -50],
  parry: [86, 98, 116, 140, 168, 196, 222, 246],
  stun: [84, 92, 98, 96, 82, 56, 22, -4],
  win: [18, -24, -58, -82, -96, -94, -78, -56],
  lose: [80, 84, 82, 66, 40, 14, -2, -12],
}
const SEG = 8
const STEP = 24
const RAD = Math.PI / 180

const shapes = () => ({
  torso: new Path2D('M-22-233C-62-247-106-234-124-198C-140-166-140-112-122-78C-106-50-60-44-20-48C32-44 72-58 86-92C98-130 86-182 58-214C38-236 6-238-22-233Z'),
  belly: new Path2D('M-134-150C-138-116-132-92-122-78C-106-50-60-44-20-48C32-44 72-58 86-92C89-102 91-112 91-122C70-92 18-82-30-86C-84-90-120-112-134-150Z'),
  flank: gouges([[-126, -170, -96, -128, 2.4, 6], [-116, -186, -84, -140, 2.2, 7], [-104, -200, -78, -158, 1.8, 6], [-70, -98, -24, -92, 2, 3], [-88, -108, -58, -100, 1.8, 3], [40, -88, 74, -104, 1.8, 3]]),
  tail: new Path2D('M-122-176C-142-168-152-142-149-112L-143-112C-144-138-136-156-118-164Z'),
  tuft: new Path2D('M-150-116C-160-104-158-88-148-76C-139-86-137-102-142-116Z'),
  collar: new Path2D('M-46-172C-40-134-10-106 36-104L60-108L58-94C22-88-24-98-46-130C-54-146-54-160-46-172Z'),
  collar2: new Path2D('M-52-146C-42-110-6-84 40-84L60-88L59-76C18-70-30-80-50-116C-55-126-55-136-52-146Z'),
  seam: new Path2D('M-47-156C-38-122-8-98 34-94L58-98'),
  // Tête
  skull: new Path2D('M-30-236C-12-264 28-276 60-268C88-260 101-240 105-214C109-196 124-192 126-174C122-152 94-140 70-146C58-118 22-102-10-112C-40-124-52-158-50-190C-49-212-42-226-30-236Z'),
  cheek: new Path2D('M-50-186C-52-158-40-124-10-112C22-102 58-118 70-146C52-134 14-130-12-144C-34-154-46-168-50-186Z'),
  dome: new Path2D('M-28-236C-10-262 28-273 58-266C76-261 88-250 95-238C78-250 50-256 24-252C2-248-16-242-28-236Z'),
  cracks: new Path2D('M-6-250L4-236L22-240M4-236L-2-220L-20-216M22-240L34-228M-2-220L10-208M-26-196L-10-190L-4-176M34-154L48-160'),
  plate: new Path2D('M42-268C62-272 86-258 98-234L108-196L96-190L78-202L58-222L48-246Z'),
  gem: new Path2D('M66-250L82-244L90-226L84-212L70-220L62-238Z'),
  jaw: new Path2D('M36-126C50-112 74-112 92-126C90-106 74-92 58-94C44-96 36-108 36-126Z'),
  mouth: new Path2D('M40-134C56-124 78-126 94-138C90-118 74-108 60-110C48-112 42-120 40-134Z'),
  tusk: new Path2D('M24-152C24-120 46-96 76-98C106-100 124-126 130-164C116-140 98-124 82-125C66-126 58-140 56-158C46-166 28-164 24-152Z'),
  tuskShade: new Path2D('M24-148C26-118 48-96 76-98C106-100 124-126 130-164C118-130 100-110 76-110C54-110 34-124 24-148Z'),
  tuskTip: new Path2D('M110-138C118-146 125-155 130-164C128-147 122-131 112-118Z'),
  tuskRing: new Path2D('M29-128C37-137 48-141 59-140L62-131C53-132 44-128 35-117Z'),
  sleeve: new Path2D('M14-160C16-178 48-184 66-168C68-156 60-148 52-150C42-153 34-151 27-144C18-146 13-152 14-160Z'),
  sleeveInk: new Path2D('M14-158C16-150 21-145 27-144C34-151 42-153 52-150C58-149 63-153 65-159'),
  farTusk: new Path2D('M120-160C126-136 146-122 166-128C182-133 192-148 194-170C182-154 170-148 158-150C146-152 138-160 132-172Z'),
  farTip: new Path2D('M183-155C188-160 192-165 194-170C194-157 190-146 182-138Z'),
  brow: new Path2D('M2-222C14-234 36-236 52-226L49-218C36-225 18-224 6-215Z'),
  // Oreilles
  ear: new Path2D('M-20-240C-40-272-66-288-96-282C-134-274-158-242-156-202C-154-174-142-158-122-144C-104-132-94-114-84-98C-76-86-64-84-57-95C-50-112-46-132-44-152C-42-168-40-178-34-188Z'),
  earIn: new Path2D('M-32-236C-48-262-70-276-95-271C-126-264-147-236-145-203C-143-180-132-166-114-154C-97-142-86-124-76-109C-71-101-66-101-63-108C-57-124-54-140-52-156C-50-172-46-184-40-194Z'),
  veins: new Path2D('M-42-206C-60-226-70-244-76-262M-44-204C-74-218-98-232-118-246M-46-200C-82-204-112-204-138-200M-46-194C-76-190-98-180-120-166M-46-188C-66-174-80-158-90-138M-46-180C-56-162-62-144-66-122M-64-232C-76-236-84-246-88-256M-84-222C-98-218-114-222-128-230M-88-203C-100-194-116-188-134-186M-78-184C-86-172-98-164-110-160M-66-170C-68-158-72-148-78-140'),
  farEar: new Path2D('M60-262C74-292 98-304 122-296C146-286 154-258 149-228C145-202 134-184 120-172L92-198Z'),
  farIn: new Path2D('M70-262C82-284 100-293 119-286C137-278 143-256 139-230C136-210 128-196 118-186L98-206Z'),
  farVeins: new Path2D('M92-222C100-240 106-258 108-276M94-218C110-230 122-244 132-256M96-212C112-214 126-214 136-216'),
})
type Shapes = ReturnType<typeof shapes>

export class Elephant extends Champion {
  private s: Shapes = shapes()
  private angle = TRUNK.rest.map((a) => a * RAD)
  private spin = new Array<number>(SEG).fill(0)
  private tx = new Float32Array(SEG + 1)
  private ty = new Float32Array(SEG + 1)
  private trunk!: Path2D
  private bands: Path2D[] = []
  private creases!: Path2D
  private trunkShade!: Path2D
  private legs!: { farRear: LegShape; farFront: LegShape; rear: LegShape; front: LegShape }
  private earL = new Frame()
  private earR = new Frame()
  private mouthF = new Frame()
  private flap = 0
  private last = 0

  constructor() {
    super(0, POSES, REST)
    this.place()
  }

  override reset() {
    this.angle = TRUNK.rest.map((a) => a * RAD)
    this.spin.fill(0)
    super.reset()
  }

  protected place() {
    const c = this.ch, t = this.time, live = this.calm ? 0.3 : 1
    const sq = c.squash.x
    this.body.pivot(null, -20, -40, c.tilt.x, c.x.x + this.shiver, c.y.x, 1 + sq * 0.55, 1 - sq)
    this.head.pivot(this.body, 0, -176, c.nod.x, c.hx.x + this.shiver * 0.6, c.hy.x + Math.sin(t * 1.9 - 0.6) * 1.2 * live)
    // Oreilles : s'ouvrir, c'est s'élargir et pivoter autour de l'attache
    this.flap = Math.sin(t * 2.3) * 0.05 * live + (this.charge > 0.05 ? Math.sin(t * 34) * 0.012 * this.charge * live : 0)
    const open = c.ear.x + this.flap
    this.earL.pivot(this.head, -34, -210, lerp(-0.3, 0.12, open), 0, 0, lerp(0.62, 1.08, open), lerp(1.02, 1.03, open))
    this.earR.pivot(this.head, 92, -214, lerp(0.34, -0.08, open), lerp(-20, 4, open), lerp(8, 0, open), lerp(0.55, 1.1, open), 1)
    this.mouthF.pivot(this.head, 34, -128, Math.max(c.jaw.x, 0) * 0.5)
    this.curl()

    const b = this.body, up = Math.max(c.rear.x, 0)
    const hip = (x: number, y: number) => [b.x(x, y), b.y(x, y)] as const
    const [rx, ry] = hip(-88, -112), [fx, fy] = hip(-20, -106), [qx, qy] = hip(52, -108), [kx, ky] = hip(-30, -112)
    const kickN = up * 62, kickF = up * 88, step = Math.max(c.x.x, 0) * 0.35
    this.legs = {
      farRear: leg(kx, ky, -26, -30, 26, 22, 26, 0),
      farFront: leg(qx, qy, 60 + step + up * 34, -14 - kickF, 34, 29, 36),
      rear: leg(rx, ry, -90, -18, 32, 27, 32),
      front: leg(fx, fy, -22 + step + up * 30, 2 - kickN, 40, 33, 41),
    }
  }

  /** Trompe : chaque segment poursuit son angle, de plus en plus tard vers le bout. C'est ce retard qui fait le fouet. */
  private curl() {
    const w = this.weight, t = this.time, live = this.calm ? 0.25 : 1, dt = Math.min(Math.max(t - this.last, 0), 0.05)
    this.last = t
    let x = 98, y = -188
    this.tx[0] = x
    this.ty[0] = y
    const nod = this.ch.nod.x
    for (let i = 0; i < SEG; i++) {
      let goal = TRUNK.rest[i]!
      for (const n in w) {
        const k = w[n as PoseName]
        if (k) goal += (TRUNK[n as PoseName][i]! - TRUNK.rest[i]!) * k
      }
      goal += Math.sin(t * 1.6 - i * 0.62) * (2 + i * 1.5) * live + w.stun * Math.sin(t * 6 - i * 0.7) * (4 + i * 2) * live + w.win * Math.sin(t * 9 - i * 0.8) * i * 1.6 * live
      const target = goal * RAD - nod * 0.6, k = 330 - i * 27, h = dt / 2
      for (let s = 0; s < 2; s++) {
        this.spin[i]! += ((target - this.angle[i]!) * k - this.spin[i]! * (17 - i * 0.9)) * h
        this.angle[i]! += this.spin[i]! * h
      }
      x += Math.cos(this.angle[i]!) * STEP
      y += Math.sin(this.angle[i]!) * STEP
      this.tx[i + 1] = x
      this.ty[i + 1] = y
    }
    const width = (i: number) => (i === SEG ? 12 : lerp(29, 11.5, Math.pow(i / SEG, 0.8)))
    this.trunk = ribbon(this.tx, this.ty, width)
    // Côté à l'ombre, bagues et plis suivent la courbe
    const at = (f: number) => {
      const i = Math.min(Math.floor(f), SEG - 1), k = f - i
      const px = lerp(this.tx[i]!, this.tx[i + 1]!, k), py = lerp(this.ty[i]!, this.ty[i + 1]!, k)
      const a0 = this.angle[Math.max(i - 1, 0)]!, a1 = this.angle[i]!, a = lerp(a0, a1, 0.5 + k * 0.5)
      return { x: px, y: py, nx: Math.sin(a), ny: -Math.cos(a), w: lerp(width(i), width(i + 1), k) }
    }
    const shade = new Path2D()
    for (let i = 0; i <= SEG; i++) {
      const q = at(i)
      if (i) shade.lineTo(q.x - q.nx * q.w, q.y - q.ny * q.w)
      else shade.moveTo(q.x - q.nx * q.w, q.y - q.ny * q.w)
    }
    for (let i = SEG; i >= 0; i--) {
      const q = at(i)
      shade.lineTo(q.x - q.nx * q.w * 0.35, q.y - q.ny * q.w * 0.35)
    }
    shade.closePath()
    this.trunkShade = shade
    this.bands = [0.15, 0.72, 1.3, 1.86].map((f, i) => {
      const a = at(f), b = at(f + 0.4), p = new Path2D(), l = -0.55 + i * 0.05
      p.moveTo(a.x + a.nx * a.w * l, a.y + a.ny * a.w * l)
      p.lineTo(a.x + a.nx * a.w * 1.06, a.y + a.ny * a.w * 1.06)
      p.lineTo(b.x + b.nx * b.w * 1.06, b.y + b.ny * b.w * 1.06)
      p.lineTo(b.x + b.nx * b.w * (l + 0.12), b.y + b.ny * b.w * (l + 0.12))
      p.closePath()
      return p
    })
    const creases = new Path2D()
    for (let f = 2.9; f < SEG - 0.3; f += 0.55) {
      const q = at(f)
      creases.moveTo(q.x - q.nx * q.w * 0.75, q.y - q.ny * q.w * 0.75)
      creases.quadraticCurveTo(q.x + q.ny * -3, q.y + q.nx * 3, q.x + q.nx * q.w * 0.5, q.y + q.ny * q.w * 0.5)
    }
    this.creases = creases
  }

  trace(g: G, paint: (p: Path2D) => void) {
    const { s, legs } = this
    within(g, this.earR, () => paint(s.farEar))
    within(g, this.head, () => paint(s.farTusk))
    paint(legs.farFront.path)
    within(g, this.body, () => paint(s.torso))
    paint(legs.rear.path)
    paint(legs.front.path)
    within(g, this.head, () => {
      paint(s.skull)
      paint(this.trunk)
      paint(s.tusk)
    })
    within(g, this.earL, () => paint(s.ear))
  }

  draw(g: G, c: Hide, fine: boolean) {
    const { s, legs } = this, hot = Math.max(this.charge, this.weight.win), ink = 6.5
    const out = (p: Path2D) => line(g, p, c.ink, ink)
    // Arrière-plan : queue, pattes, oreille et défense du côté caché
    const wag = Math.sin(this.time * (2.2 + this.weight.win * 7)) * (0.1 + this.weight.win * 0.2)
    within(g, this.body, () => {
      g.translate(-120, -170)
      g.rotate(wag)
      g.translate(120, 170)
      out(s.tail)
      fill(g, s.tail, c.shade)
      out(s.tuft)
      fill(g, s.tuft, c.deep)
    })
    for (const l of [legs.farRear, legs.farFront]) {
      out(l.path)
      fill(g, l.path, c.shade)
      fill(g, l.band, c.metal)
      if (fine) fill(g, l.nails, c.ivoryShade)
    }
    within(g, this.earR, () => {
      out(s.farEar)
      fill(g, s.farEar, c.base)
      fill(g, s.farIn, c.deep)
      if (fine) line(g, s.farVeins, c.shade, 3)
    })
    within(g, this.head, () => {
      out(s.farTusk)
      fill(g, s.farTusk, c.ivoryShade)
      fill(g, s.farTip, c.copper)
    })
    // Corps et pattes proches, d'une seule pièce
    within(g, this.body, () => out(s.torso))
    out(legs.rear.path)
    out(legs.front.path)
    within(g, this.body, () => {
      fill(g, s.torso, c.base)
      fill(g, s.belly, c.shade)
      if (fine) fill(g, s.flank, c.deep)
    })
    for (const l of [legs.rear, legs.front]) {
      fill(g, l.path, c.base)
      fill(g, l.shade, c.shade)
      fill(g, l.band, c.metal)
      fill(g, l.nails, c.ivory)
    }
    // Tête
    within(g, this.body, () => {
      fill(g, s.collar2, c.metal)
      fill(g, s.collar, c.metal)
      line(g, s.seam, hot > 0.12 ? c.hot : c.copper, 3.5 + hot * 2.5)
    })
    within(g, this.mouthF, () => {
      out(s.jaw)
      fill(g, s.jaw, c.shade)
    })
    within(g, this.head, () => {
      out(s.skull)
      out(this.trunk)
      if (this.ch.jaw.x > 0.08) fill(g, s.mouth, c.deep)
      fill(g, s.skull, c.base)
      fill(g, s.cheek, c.shade)
      fill(g, s.dome, c.light)
      if (fine) line(g, s.cracks, c.shade, 2.2)
      fill(g, this.trunk, c.base)
      fill(g, this.trunkShade, c.shade)
      if (fine) line(g, this.creases, c.deep, 2.4)
      for (const b of this.bands) fill(g, b, c.metal)
      fill(g, s.plate, c.metal)
      fill(g, s.gem, hot > 0.02 ? c.hot : c.copper)
      out(s.tusk)
      fill(g, s.tusk, c.ivory)
      fill(g, s.tuskShade, c.ivoryShade)
      fill(g, s.tuskTip, c.copper)
      fill(g, s.tuskRing, c.copper)
      fill(g, s.sleeve, c.base)
      line(g, s.sleeveInk, c.ink, 4)
      eye(g, 27, -200, 15, c, { lid: this.lid, brow: this.brow, gx: this.gazeX, gy: this.gazeY, daze: this.weight.stun, joy: this.weight.win, time: this.time })
      g.save()
      g.translate(27, -218 - (this.weight.win ? 5 : 0))
      g.rotate(this.brow * 0.3)
      g.translate(-27, 218 + this.brow * 4)
      fill(g, s.brow, c.deep)
      g.restore()
    })
    // Oreille proche : éventail nervuré, la charge gagne les nervures depuis l'attache
    within(g, this.earL, () => {
      out(s.ear)
      fill(g, s.ear, c.base)
      fill(g, s.earIn, c.deep)
      if (fine || hot > 0.03) line(g, s.veins, c.shade, 3.4)
      if (hot > 0.03) {
        g.setLineDash([Math.max(hot, 0.05) * 104, 400])
        line(g, s.veins, c.glow, 4.6)
        line(g, s.veins, c.hot, 2.2)
        g.setLineDash([])
      }
    })
  }

  muzzle() {
    const i = SEG
    return [this.head.x(this.tx[i]!, this.ty[i]!), this.head.y(this.tx[i]!, this.ty[i]!)] as const
  }
}
