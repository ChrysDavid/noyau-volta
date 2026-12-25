import { lerp } from '@/render/util'
import { Champion, eye, leg, REST, type Hide, type LegShape, type Poses } from './champion'
import { fill, Frame, gouges, line, within, type G } from './paint'

/** Eau. Dessiné tourné vers +x, comme l'éléphant ; la scène le retourne. */
const POSES: Poses = {
  charge: { x: -30, y: 14, tilt: -0.05, squash: 0.08, nod: -0.1, hx: -10, hy: 6, ear: -0.5, jaw: 0.62, lid: 0.3, brow: 0.95 },
  over: { x: -40, y: 20, tilt: -0.08, squash: 0.13, nod: -0.16, hx: -14, hy: 6, ear: -0.9, jaw: 0.95, lid: 0.08, brow: 1 },
  push: { x: 50, y: 6, tilt: 0.1, squash: -0.07, nod: -0.06, hx: 24, hy: 0, ear: -1, jaw: 0.85, lid: 0.3, brow: 1 },
  feint: { x: 24, y: 6, tilt: 0.05, squash: 0.02, nod: 0.12, hx: 8, hy: 6, ear: -0.3, jaw: 0.1, lid: 0.5, brow: 0.5 },
  parry: { x: 6, y: 20, tilt: 0.04, squash: 0.1, nod: 0.2, hx: -12, hy: 22, ear: -1, jaw: 0, lid: 0.62, brow: 1 },
  stun: { x: -16, y: 12, tilt: -0.03, squash: 0.05, nod: 0.08, hx: -4, hy: 12, ear: -0.8, jaw: 0.4, lid: 0, brow: -0.4 },
  win: { x: 14, y: -6, tilt: -0.2, squash: -0.04, nod: -0.24, hx: 0, hy: -8, ear: 1, jaw: 0.9, lid: 0, brow: -0.2, rear: 1 },
  lose: { x: -8, y: 34, tilt: 0.05, squash: 0.12, nod: 0.14, hx: 4, hy: 40, ear: -1, jaw: 0, lid: 0.5, brow: -1.7 },
}
const HINGE = [34, -134] as const

const shapes = () => ({
  body: new Path2D('M24-230C-20-248-78-242-114-208C-150-174-158-112-136-72C-120-46-70-40-20-42C36-42 80-52 92-86C102-126 92-190 62-216C50-226 38-228 24-230Z'),
  belly: new Path2D('M-146-122C-128-104-108-112-90-100C-70-88-52-104-30-98C0-90 40-104 95-100C95-94 94-90 92-86C80-52 36-42-20-42C-70-40-120-46-136-72C-144-86-147-104-146-122Z'),
  bellyShade: new Path2D('M-140-82C-110-62-70-66-30-62C14-58 60-64 92-86C80-52 36-42-20-42C-70-40-120-46-136-72C-138-76-139-79-140-82Z'),
  back: new Path2D('M24-230C-20-248-78-242-114-208C-136-187-147-158-149-130C-138-166-114-196-82-210C-46-226-12-224 24-230Z'),
  seams: new Path2D('M-30-226C-56-196-62-150-50-104M-54-228C-84-196-90-150-78-106M-8-222C-28-196-34-160-26-120'),
  spine: new Path2D('M-14-244C-44-252-82-244-108-218L-114-208L-104-206C-84-230-50-238-18-232Z'),
  fins: new Path2D('M-66-170C-52-140-52-104-70-74C-78-68-80-74-77-80C-68-108-68-136-76-160C-78-172-72-178-66-170ZM-86-162C-74-136-74-104-90-80C-98-74-100-80-96-86C-88-110-88-132-95-152C-97-164-92-170-86-162ZM-105-150C-95-130-96-106-108-88C-115-83-117-88-114-94C-108-112-108-128-113-142C-115-152-110-157-105-150Z'),
  finLine: new Path2D('M-70-168C-58-140-58-106-73-78M-90-160C-80-136-80-106-93-84M-108-148C-100-130-101-108-111-92'),
  specks: gouges([[-40, -206, -34, -204, 2.4], [-88, -196, -80, -194, 2.6], [-120, -170, -113, -166, 2.4], [-128, -136, -122, -132, 2.2], [-60, -186, -54, -184, 2], [-20, -160, -13, -157, 2.4], [-42, -140, -36, -138, 2]]),
  tail: new Path2D('M-138-160C-158-156-166-138-162-118L-155-118C-157-134-150-146-134-146Z'),
  tuft: new Path2D('M-164-122C-172-110-168-98-159-90C-152-98-150-110-154-120Z'),
  // Tête
  skull: new Path2D('M-36-184C-40-214-16-240 20-243C50-245 76-236 94-221C114-226 138-225 156-220C190-218 209-192 208-163C207-142 196-131 178-129C160-127 148-120 132-112C112-103 84-103 66-117C54-124 40-126 22-128C-10-132-33-154-36-184Z'),
  soft: new Path2D('M50-150C62-172 80-160 98-166C116-172 124-160 142-168C160-178 184-182 207-174C209-148 196-131 178-129C160-127 148-120 132-112C112-103 84-103 66-117C54-124 48-136 50-150Z'),
  softCheek: new Path2D('M-30-160C-14-148 4-152 22-144C34-140 44-142 50-146C50-134 56-124 64-118C52-124 38-126 22-128C-6-131-24-144-30-160Z'),
  lobe: new Path2D('M96-219C66-212 44-184 50-150C51-134 58-122 68-116C60-128 57-142 59-156C60-182 74-204 96-219Z'),
  crown: new Path2D('M-28-206C-16-230 4-241 28-242C54-243 76-235 92-222C72-228 48-232 26-230C4-228-16-218-28-206Z'),
  bridge: new Path2D('M18-243C48-248 80-236 106-212L122-208L112-199C96-200 86-208 74-216C56-228 38-233 16-232Z'),
  bridge2: new Path2D('M52-246C76-246 100-234 124-216L148-212L140-204C122-204 110-212 98-220C82-232 68-238 50-238Z'),
  nostrils: new Path2D('M118-200C118-210 130-213 137-206C143-199 138-188 130-187C123-186 118-192 118-200ZM168-206C169-215 180-217 186-210C191-203 187-193 180-192C173-192 167-198 168-206Z'),
  rims: new Path2D('M114-196C112-210 126-219 139-211M164-203C163-216 177-223 189-214'),
  freckles: gouges([[82, -146, 87, -145, 2.6], [96, -130, 101, -129, 2.4], [112, -146, 117, -145, 2.6], [78, -166, 83, -165, 2.4], [126, -132, 131, -131, 2.2], [150, -150, 155, -149, 2.6], [172, -148, 177, -147, 2.4], [186, -164, 191, -163, 2.4], [160, -168, 165, -167, 2.2], [102, -164, 107, -163, 2.2]]),
  shine: new Path2D('M88-206C100-214 110-216 114-215C102-208 94-200 86-190C80-192 82-201 88-206Z'),
  upperLip: new Path2D('M66-117C84-103 112-103 132-112C148-120 160-127 178-129C190-130 198-135 203-143C204-130 194-121 180-119C164-117 150-110 134-102C112-93 82-93 62-110Z'),
  upperTeeth: new Path2D('M100-108C100-92 104-84 109-84C114-84 117-92 116-107ZM150-122C151-108 155-101 160-102C165-103 167-111 165-124Z'),
  jaw: new Path2D('M28-138C44-116 84-106 118-108C150-110 178-122 198-128C208-116 204-94 186-82C162-68 108-64 78-76C46-88 26-110 28-138Z'),
  jawShade: new Path2D('M34-112C54-92 92-86 126-88C160-90 188-98 203-106C201-96 195-88 186-82C162-68 108-64 78-76C56-84 42-96 34-112Z'),
  jawLip: new Path2D('M60-122C82-108 110-106 134-110C160-114 180-123 198-128C202-122 203-116 202-111C182-104 160-97 134-95C104-93 74-100 54-116Z'),
  jawBand: new Path2D('M74-104C104-92 164-94 200-112L199-96C164-76 106-74 76-88Z'),
  jawBandLine: new Path2D('M80-96C108-86 160-88 195-103'),
  tusks: new Path2D('M116-106C112-126 118-146 128-150C134-140 136-122 134-106ZM168-116C168-134 174-150 184-153C189-144 189-130 186-119Z'),
  tuskShade: new Path2D('M116-106C113-120 116-134 121-143C120-130 122-117 125-106ZM168-116C168-130 171-140 176-147C175-136 176-126 178-117Z'),
  brow: new Path2D('M8-236C22-248 46-248 60-238L56-231C42-239 26-239 12-229Z'),
  socket: new Path2D('M4-206C2-226 18-238 36-237C54-236 66-222 64-206C62-192 50-185 34-186C18-187 6-194 4-206Z'),
  farSocket: new Path2D('M92-218C90-236 102-247 116-246C130-245 139-233 137-220C136-212 128-210 116-210C104-210 94-210 92-218Z'),
  ear: new Path2D('M-20-224C-34-246-28-272-10-274C8-275 16-250 6-226Z'),
  earIn: new Path2D('M-14-230C-24-247-20-264-10-265C0-266 5-248-1-232Z'),
  farEar: new Path2D('M66-234C58-254 64-274 78-275C92-276 98-256 90-234Z'),
  farEarIn: new Path2D('M71-238C66-254 70-266 78-267C86-268 90-254 85-238Z'),
})
type Shapes = ReturnType<typeof shapes>

export class Hippo extends Champion {
  private s: Shapes = shapes()
  private jawF = new Frame()
  private earF = new Frame()
  private farEarF = new Frame()
  private throat!: Path2D
  private legs!: { farRear: LegShape; farFront: LegShape; rear: LegShape; front: LegShape }

  constructor() {
    super(1, POSES, REST)
    this.place()
  }

  protected place() {
    const c = this.ch, t = this.time, live = this.calm ? 0.3 : 1, sq = c.squash.x
    const open = Math.max(c.jaw.x, 0)
    this.body.pivot(null, -30, -40, c.tilt.x, c.x.x + this.shiver, c.y.x, 1 + sq * 0.6, 1 - sq)
    // La gueule s'ouvre des deux côtés : la tête bascule en arrière, la mâchoire tombe
    this.head.pivot(this.body, -4, -166, c.nod.x - open * 0.36, c.hx.x + this.shiver * 0.6, c.hy.x + Math.sin(t * 1.9 - 0.6) * 1.3 * live)
    this.jawF.pivot(this.head, HINGE[0], HINGE[1], open * 0.86, 0, open * 3)
    const flick = Math.max(0, Math.sin(t * 1.3 + 1)) ** 18 * Math.sin(t * 40) * 0.3 * live
    this.earF.pivot(this.head, -6, -226, -0.12 + (c.ear.x - 0.4) * 0.42 * -1 + flick)
    this.farEarF.pivot(this.head, 78, -236, 0.12 - (c.ear.x - 0.4) * 0.3 - flick)
    const h = this.head, j = this.jawF, p = new Path2D()
    p.moveTo(h.x(28, -140), h.y(28, -140))
    p.lineTo(h.x(66, -124), h.y(66, -124))
    p.lineTo(h.x(132, -118), h.y(132, -118))
    p.lineTo(h.x(196, -140), h.y(196, -140))
    p.lineTo(j.x(196, -122), j.y(196, -122))
    p.lineTo(j.x(130, -100), j.y(130, -100))
    p.lineTo(j.x(58, -112), j.y(58, -112))
    p.closePath()
    this.throat = p

    const b = this.body, up = Math.max(c.rear.x, 0)
    const hip = (x: number, y: number) => [b.x(x, y), b.y(x, y)] as const
    const [rx, ry] = hip(-98, -100), [fx, fy] = hip(-22, -92), [qx, qy] = hip(56, -94), [kx, ky] = hip(-36, -96)
    const kickN = up * 54, kickF = up * 78, step = Math.max(c.x.x, 0) * 0.35
    this.legs = {
      farRear: leg(kx, ky, -34, -28, 28, 25, 29, 0),
      farFront: leg(qx, qy, 66 + step + up * 32, -14 - kickF, 36, 32, 39),
      rear: leg(rx, ry, -100, -16, 36, 31, 36),
      front: leg(fx, fy, -22 + step + up * 28, 2 - kickN, 43, 37, 45),
    }
  }

  trace(g: G, paint: (p: Path2D) => void) {
    const { s, legs } = this
    within(g, this.farEarF, () => paint(s.farEar))
    within(g, this.body, () => paint(s.body))
    paint(legs.farFront.path)
    paint(legs.rear.path)
    paint(legs.front.path)
    within(g, this.jawF, () => paint(s.jaw))
    within(g, this.head, () => {
      paint(s.farSocket)
      paint(s.skull)
    })
    within(g, this.earF, () => paint(s.ear))
  }

  draw(g: G, c: Hide, fine: boolean) {
    const { s, legs } = this, hot = Math.max(this.charge, this.weight.win), ink = 6.5, open = this.ch.jaw.x
    const out = (p: Path2D) => line(g, p, c.ink, ink)
    const wag = Math.sin(this.time * (2.4 + this.weight.win * 9)) * (0.12 + this.weight.win * 0.3)
    within(g, this.body, () => {
      g.translate(-138, -154)
      g.rotate(wag)
      g.translate(138, 154)
      out(s.tail)
      fill(g, s.tail, c.shade)
      out(s.tuft)
      fill(g, s.tuft, c.deep)
    })
    for (const l of [legs.farRear, legs.farFront]) {
      out(l.path)
      fill(g, l.path, c.softShade)
      fill(g, l.shade, c.shade)
      fill(g, l.band, c.metal)
      if (fine) fill(g, l.nails, c.ivoryShade)
    }
    within(g, this.farEarF, () => {
      out(s.farEar)
      fill(g, s.farEar, c.shade)
      fill(g, s.farEarIn, c.softShade)
    })
    // Corps et pattes proches
    within(g, this.body, () => out(s.body))
    out(legs.rear.path)
    out(legs.front.path)
    within(g, this.body, () => {
      fill(g, s.body, c.base)
      fill(g, s.back, c.light)
      fill(g, s.belly, c.soft)
      fill(g, s.bellyShade, c.softShade)
      if (fine) {
        fill(g, s.specks, c.deep)
        g.setLineDash([1, 9])
        line(g, s.seams, c.deep, 3)
        g.setLineDash([])
      }
      fill(g, s.spine, c.metal)
      fill(g, s.fins, c.metal)
      if (fine) line(g, s.finLine, c.metalLight, 2.4)
      if (hot > 0.03) {
        // La charge remonte les branchies de bas en haut
        g.setLineDash([Math.max(hot, 0.05) * 106, 400])
        line(g, s.finLine, c.glow, 6)
        line(g, s.finLine, c.hot, 2.8)
        g.setLineDash([])
      }
    })
    for (const l of [legs.rear, legs.front]) {
      fill(g, l.path, c.soft)
      fill(g, l.shade, c.softShade)
      fill(g, l.band, c.metal)
      fill(g, l.nails, c.ivory)
    }
    // Gueule
    within(g, this.head, () => {
      out(s.farSocket)
      fill(g, s.farSocket, c.softShade)
      eye(g, 117, -228, 11.5, c, { lid: this.lid, brow: this.brow, gx: this.gazeX, gy: this.gazeY, daze: this.weight.stun, joy: this.weight.win, time: this.time + 1 })
    })
    within(g, this.jawF, () => out(s.jaw))
    if (open > 0.03) fill(g, this.throat, c.ink)
    within(g, this.jawF, () => {
      fill(g, s.jaw, c.soft)
      fill(g, s.jawShade, c.softShade)
      fill(g, s.jawLip, c.copper)
      fill(g, s.jawBand, c.metal)
      line(g, s.jawBandLine, hot > 0.12 ? c.hot : c.metalLight, 2.4 + hot * 2.6)
      out(s.tusks)
      fill(g, s.tusks, c.ivory)
      fill(g, s.tuskShade, c.ivoryShade)
    })
    within(g, this.head, () => {
      if (open > 0.1) fill(g, s.upperTeeth, c.ivory)
      out(s.skull)
      fill(g, s.skull, c.base)
      fill(g, s.crown, c.light)
      fill(g, s.softCheek, c.soft)
      fill(g, s.soft, c.soft)
      fill(g, s.upperLip, c.softShade)
      fill(g, s.lobe, c.shade)
      if (fine) {
        fill(g, s.freckles, c.softShade)
        fill(g, s.shine, c.light)
      }
      fill(g, s.nostrils, c.ink)
      if (fine) line(g, s.rims, c.light, 3)
      fill(g, s.bridge2, c.metal)
      fill(g, s.bridge, c.metal)
      fill(g, s.socket, c.softShade)
      eye(g, 35, -210, 18, c, { lid: this.lid, brow: this.brow, gx: this.gazeX, gy: this.gazeY, daze: this.weight.stun, joy: this.weight.win, time: this.time })
      g.save()
      g.translate(34, -232 - (this.weight.win ? 4 : 0))
      g.rotate(this.brow * 0.24)
      g.translate(-34, 232 + this.brow * 4)
      fill(g, s.brow, c.deep)
      g.restore()
    })
    within(g, this.earF, () => {
      out(s.ear)
      fill(g, s.ear, c.base)
      fill(g, s.earIn, c.soft)
    })
  }

  muzzle() {
    const o = lerp(0, 1, Math.min(this.ch.jaw.x, 1))
    return [(this.head.x(196, -132) + this.jawF.x(198, -120)) / 2, (this.head.y(196, -132) + this.jawF.y(198, -120)) / 2 - o] as const
  }
}
