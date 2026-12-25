import type { GameEvent, PlayerId, PlayerState } from '@/contracts'
import { defaultConfig } from '@/contracts/config'
import { LAST_BEAT } from '@/render/cue'
import { clamp, damp, lerp, smooth, Spring } from '@/render/util'
import { fill, Frame, line, type G } from './paint'

const { echoMs, overloadMs } = defaultConfig.charge

export type Mood = 'play' | 'victory' | 'defeat'

/** Une attitude. Longueurs en centimètres, angles en radians, positif vers l'adversaire. */
export interface Pose {
  /** Avance et affaissement du corps. */
  x: number
  y: number
  tilt: number
  squash: number
  /** Tête : hochement (positif = baissée) et décalage. */
  nod: number
  hx: number
  hy: number
  /** Oreilles : 0 plaquées, 1 en éventail. */
  ear: number
  /** Gueule : 0 fermée, 1 grande ouverte. */
  jaw: number
  /** Paupière : 0 ouverte, 1 fermée. Sourcil : 1 colère, -1 tristesse. */
  lid: number
  brow: number
  /** Pattes avant levées. */
  rear: number
}
export const REST: Pose = { x: 0, y: 0, tilt: 0, squash: 0, nod: 0, hx: 0, hy: 0, ear: 0.4, jaw: 0, lid: 0.12, brow: 0.1, rear: 0 }
export type PoseName = 'charge' | 'over' | 'push' | 'feint' | 'parry' | 'stun' | 'win' | 'lose'
export type Poses = Record<PoseName, Partial<Pose>>
const NAMES: readonly PoseName[] = ['charge', 'over', 'push', 'feint', 'parry', 'stun', 'win', 'lose']
const CHANNELS = ['x', 'y', 'tilt', 'squash', 'nod', 'hx', 'hy', 'ear', 'jaw', 'rear'] as const
type Channel = (typeof CHANNELS)[number]
/** Raideur et amorti de chaque ressort : le corps répond vite, les oreilles traînent. */
const FEEL: Record<Channel, readonly [number, number]> = {
  x: [270, 19], y: [260, 17], tilt: [210, 15], squash: [340, 15], nod: [210, 14], hx: [240, 17], hy: [240, 17], ear: [170, 10], jaw: [320, 19], rear: [130, 13],
}

/** Couleurs d'un champion, déjà teintées par la lumière de l'arène. */
export interface Hide {
  base: string
  light: string
  shade: string
  deep: string
  /** Ventre et museau. */
  soft: string
  softShade: string
  ink: string
  metal: string
  metalLight: string
  copper: string
  ivory: string
  ivoryShade: string
  glow: string
  hot: string
  iris: string
}

export interface Stance {
  /** Regard : vers le noyau, en repère du champion. */
  lookX: number
  lookY: number
}

/** Animation commune aux deux champions : des attitudes mélangées, puis des ressorts qui les suivent. */
export abstract class Champion {
  mood: Mood = 'play'
  readonly weight: Record<PoseName, number> = { charge: 0, over: 0, push: 0, feint: 0, parry: 0, stun: 0, win: 0, lose: 0 }
  /** Charge affichée 0..1 (1 = écho prêt) et danger de surcharge 0..1. */
  charge = 0
  risk = 0
  armed = false
  /** Éclair d'impact, 0..1. */
  flash = 0
  time = 0
  protected calm = false
  protected lid = 0.1
  protected brow = 0
  protected gazeX = 0
  protected gazeY = 0
  protected blink = 2
  protected shiver = 0
  protected ch = {} as Record<Channel, Spring>
  protected readonly body = new Frame()
  protected readonly head = new Frame()
  private power = 0
  private beat = 0
  private act: 'push' | 'miss' | null = null

  constructor(readonly id: PlayerId, private poses: Poses, private rest: Pose = REST) {
    this.time = id * 3.7
    for (const c of CHANNELS) this.ch[c] = new Spring(rest[c], ...FEEL[c])
  }

  onEvent(e: GameEvent) {
    if (e.type === 'round-over' || e.type === 'match-over') this.mood = e.winner === null ? 'play' : e.winner === this.id ? 'victory' : 'defeat'
    if (e.type === 'countdown' || e.type === 'round-start') this.mood = 'play'
    if (!('player' in e) || e.player !== this.id) return
    const c = this.ch
    switch (e.type) {
      case 'push':
        this.act = 'push'
        this.power = 0.3 + e.power * 0.7
        c.x.kick(560 * this.power)
        c.squash.kick(-1.6 * this.power)
        c.nod.kick(-2 * this.power)
        this.flash = 0.75 * this.power
        break
      case 'charge-start':
        c.squash.kick(1.1)
        break
      case 'echo-armed':
        c.squash.kick(-1.5)
        c.ear.kick(6)
        this.flash = 0.45
        break
      case 'feint':
        c.x.kick(260)
        c.nod.kick(2.4)
        break
      case 'parry-start':
        c.squash.kick(1.5)
        break
      case 'parry-miss':
        this.act = 'miss'
        break
      case 'echo-reversed':
      case 'echo-dissipated':
        this.flash = 1
        c.x.kick(300)
        c.squash.kick(-2.2)
        break
      case 'overload':
        this.flash = 1
        c.x.kick(-520)
        c.y.kick(-260)
        c.ear.kick(-9)
        break
    }
  }

  /** Nouvelle partie : pose de repos, visage neutre, aucune lumière restante. */
  reset() {
    for (const c of CHANNELS) this.ch[c].set(this.rest[c])
    for (const n of NAMES) this.weight[n] = 0
    this.charge = this.risk = this.flash = this.power = this.beat = this.shiver = this.brow = this.gazeX = this.gazeY = 0
    this.lid = 0.1
    this.armed = false
    this.act = null
    this.mood = 'play'
    this.place()
  }

  /** `beat` : temps battus par l'écho qui arrive sur lui, -1 sans écho. */
  update(p: PlayerState, look: Stance, dt: number, calm: boolean, beat = -1) {
    const t = (this.time += dt)
    if (beat > this.beat && beat > 0) {
      const last = beat === LAST_BEAT
      this.flash = Math.max(this.flash, last ? 1 : 0.55)
      if (!calm) {
        this.ch.squash.kick(last ? 1.3 : 0.8)
        this.ch.ear.kick(last ? 7 : 4)
      }
    }
    this.beat = beat
    this.calm = calm
    const w = this.weight
    const charging = p.phase === 'charging'
    const pull = charging ? clamp(p.phaseMs / echoMs) : 0
    w.charge = charging ? 1 - (1 - pull) * (1 - pull) : 0
    w.over = charging ? smooth(echoMs, overloadMs, p.phaseMs) : 0
    this.risk = w.over
    w.charge *= 1 - w.over
    if (p.phase !== 'recovering') this.act = p.phase === 'idle' && this.act === 'push' && w.push > 0.02 ? 'push' : null
    w.push = this.act === 'push' && p.phase === 'recovering' ? this.power : damp(w.push, 0, 16, dt)
    w.feint = p.phase === 'feinting' ? 1 : 0
    w.parry = p.phase === 'parrying' ? 1 : this.act === 'miss' && p.phase === 'recovering' ? 0.35 : 0
    w.stun = p.phase === 'stunned' ? 1 : 0
    w.win = this.mood === 'victory' ? 1 : 0
    w.lose = this.mood === 'defeat' ? 1 : 0
    this.armed = p.echoArmed
    this.charge = charging ? Math.max(pull, 0.02) : damp(this.charge, 0, 9, dt)
    this.flash = damp(this.flash, 0, 9, dt)

    const live = calm ? 0.35 : 1
    const breath = Math.sin(t * 1.9) * live
    const cheer = w.win * Math.abs(Math.sin(t * 4.2)) * live
    const stagger = w.stun * Math.sin(t * 7) * live
    for (const c of CHANNELS) {
      let goal = this.rest[c]
      for (const n of NAMES) if (w[n]) goal += ((this.poses[n][c] ?? this.rest[c]) - this.rest[c]) * w[n]
      if (c === 'squash') goal += breath * 0.012 - cheer * 0.05
      if (c === 'nod') goal += breath * 0.018 + stagger * 0.1
      if (c === 'tilt') goal += stagger * 0.035
      if (c === 'x') goal += stagger * 7
      if (c === 'y') goal -= cheer * 9
      if (c === 'rear') goal *= 0.72 + 0.28 * cheer
      if (c === 'jaw') goal += cheer * 0.18
      this.ch[c].step(goal, dt)
    }
    this.shiver = calm ? 0 : (w.over * w.over * 2.6 + (charging && pull > 0.5 ? 0.35 : 0)) * Math.sin(t * 74) + w.over * 0.9 * Math.sin(t * 117)

    // Regard et paupières
    this.blink -= dt
    if (this.blink < -0.11) this.blink = 1.6 + ((t * 7.31) % 1) * 3.2
    let lid = this.rest.lid, brow = this.rest.brow
    for (const n of NAMES) {
      if (!w[n]) continue
      lid += ((this.poses[n].lid ?? this.rest.lid) - this.rest.lid) * w[n]
      brow += ((this.poses[n].brow ?? this.rest.brow) - this.rest.brow) * w[n]
    }
    this.lid = this.blink < 0 && !w.stun ? 1 : damp(this.lid, lid, 26, dt)
    this.brow = damp(this.brow, brow, 20, dt)
    const l = Math.hypot(look.lookX, look.lookY) || 1
    this.gazeX = damp(this.gazeX, w.lose ? 0.1 : look.lookX / l, 12, dt)
    this.gazeY = damp(this.gazeY, w.lose ? 0.8 : look.lookY / l, 12, dt)
    this.place()
  }

  /** Calcule les repères et les formes souples de l'image. */
  protected abstract place(): void
  /** Dessine le champion, tourné vers +x, pieds à l'origine. `fine` : avec les traits de gravure. */
  abstract draw(g: G, c: Hide, fine: boolean): void
  /** Passe chaque silhouette extérieure à `paint`, dans son repère. Sert au contour en écho et au fantôme. */
  abstract trace(g: G, paint: (p: Path2D) => void): void
  /** Bouche ou trompe : origine des effets, repère du champion. */
  abstract muzzle(): readonly [number, number]
}

// ───────────── Pattes ─────────────
export interface LegShape {
  path: Path2D
  band: Path2D
  nails: Path2D
  shade: Path2D
}
/** Une patte : colonne souple entre la hanche, qui suit le corps, et le pied, posé au sol. */
export function leg(hx: number, hy: number, fx: number, fy: number, top: number, ankle: number, foot: number, nails = 3): LegShape {
  const path = new Path2D(), band = new Path2D(), toe = new Path2D(), shade = new Path2D()
  const ay = fy - 26, my = (hy + ay) / 2
  path.moveTo(hx - top, hy)
  path.bezierCurveTo(hx - top, my, fx - ankle, my + 6, fx - ankle, ay)
  path.bezierCurveTo(fx - ankle - 3, fy - 16, fx - foot, fy - 14, fx - foot, fy - 5)
  path.quadraticCurveTo(fx - foot, fy, fx - foot + 6, fy)
  path.lineTo(fx + foot - 6, fy)
  path.quadraticCurveTo(fx + foot + 1, fy, fx + foot + 1, fy - 6)
  path.bezierCurveTo(fx + foot, fy - 16, fx + ankle + 2, fy - 18, fx + ankle, ay)
  path.bezierCurveTo(fx + ankle, my + 6, hx + top, my, hx + top, hy)
  path.bezierCurveTo(hx + top, hy - top * 0.95, hx - top, hy - top * 0.95, hx - top, hy)
  path.closePath()
  shade.moveTo(hx - top, hy)
  shade.bezierCurveTo(hx - top, my, fx - ankle, my + 6, fx - ankle, ay)
  shade.bezierCurveTo(fx - ankle - 3, fy - 16, fx - foot, fy - 14, fx - foot, fy - 5)
  shade.quadraticCurveTo(fx - foot, fy, fx - foot + 6, fy)
  shade.lineTo(fx - foot * 0.35, fy)
  shade.bezierCurveTo(fx - ankle * 0.55, fy - 22, fx - ankle * 0.5, my + 8, hx - top, hy)
  shade.closePath()
  const bw = ankle + 3.5
  band.moveTo(fx - bw, fy - 47)
  band.quadraticCurveTo(fx, fy - 39, fx + bw, fy - 47)
  band.lineTo(fx + bw + 0.5, fy - 32)
  band.quadraticCurveTo(fx, fy - 23, fx - bw - 0.5, fy - 32)
  band.closePath()
  for (let i = 0; i < nails; i++) {
    const nx = fx + foot * (0.02 + 0.36 * i), r = foot * (0.17 - i * 0.012)
    toe.moveTo(nx - r, fy - 1)
    toe.quadraticCurveTo(nx - r, fy - 11, nx, fy - 11)
    toe.quadraticCurveTo(nx + r, fy - 11, nx + r, fy - 1)
    toe.closePath()
  }
  return { path, band, nails: toe, shade }
}

// ───────────── Œil ─────────────
/** Œil sombre à iris vif. La paupière coupée en biais porte l'expression. */
export function eye(g: G, x: number, y: number, r: number, c: Hide, s: { lid: number; brow: number; gx: number; gy: number; daze: number; joy: number; time: number }) {
  if (s.joy > 0.5) {
    // Œil plissé de joie : un arc d'encre
    const arc = new Path2D()
    arc.moveTo(x - r * 1.1, y + r * 0.5)
    arc.bezierCurveTo(x - r * 0.8, y - r * 0.8, x + r * 0.8, y - r * 0.8, x + r * 1.1, y + r * 0.5)
    line(g, arc, c.ink, r * 0.42)
    return
  }
  const socket = new Path2D()
  socket.ellipse(x, y, r * 1.16, r, 0, 0, Math.PI * 2)
  fill(g, socket, c.ink)
  const ix = x + s.gx * r * 0.3, iy = y + s.gy * r * 0.26
  const iris = new Path2D()
  if (s.daze > 0.5) {
    // Étourdi : une spirale tourne à la place de la pupille
    for (let i = 0; i <= 26; i++) {
      const a = i * 0.52 - s.time * 7, k = (i / 26) * r * 0.86
      iris.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k)
    }
    line(g, iris, c.iris, r * 0.2)
    return
  }
  iris.ellipse(ix, iy, r * 0.68, r * 0.68, 0, 0, Math.PI * 2)
  fill(g, iris, c.iris)
  const pupil = new Path2D()
  pupil.ellipse(ix + s.gx * r * 0.1, iy + s.gy * r * 0.08, r * 0.3, r * 0.34, 0, 0, Math.PI * 2)
  fill(g, pupil, c.ink)
  const glint = new Path2D()
  glint.ellipse(ix - r * 0.26, iy - r * 0.3, r * 0.17, r * 0.17, 0, 0, Math.PI * 2)
  fill(g, glint, '#fff')
  if (s.lid < 0.04) return
  // Paupière : bord incliné par le sourcil
  const edge = lerp(-1.02, 0.98, s.lid) * r, slant = s.brow * r * (s.brow > 0 ? 0.55 : 0.7)
  const lid = new Path2D()
  const L = x - r * 1.24, R = x + r * 1.24
  const yl = clamp(y + edge - slant, y - r * 1.05, y + r * 0.9), yr = clamp(y + edge + slant, y - r * 1.05, y + r * 0.9)
  lid.moveTo(L, y - r * 0.1)
  lid.bezierCurveTo(L, y - r * 1.5, R, y - r * 1.5, R, y - r * 0.1)
  lid.lineTo(R, Math.max(yr, y - r * 0.5))
  lid.quadraticCurveTo(x, (yl + yr) / 2 + r * 0.1, L, Math.max(yl, y - r * 0.5))
  lid.closePath()
  fill(g, lid, c.shade)
  const lash = new Path2D()
  lash.moveTo(L, Math.max(yl, y - r * 0.5))
  lash.quadraticCurveTo(x, (yl + yr) / 2 + r * 0.1, R, Math.max(yr, y - r * 0.5))
  line(g, lash, c.ink, r * 0.22)
}
