import { MathUtils, PerspectiveCamera, Vector3 } from 'three'
import { FAR, NEAR, VIEW_HALF } from './layout'
import { damp, lerp, Spring } from './util'

export interface Insets {
  top: number
  bottom: number
  left: number
  right: number
}

/** Cadrages. `lift` : hauteur visée ; `tall` : hauteur de scène à montrer ; `half` : demi-largeur à montrer. */
interface Shot {
  pitch: number
  yaw: number
  lift: number
  tall: number
  half: number
}
const MATCH: Shot = { pitch: 10.5, yaw: 0, lift: 1.42, tall: 5.6, half: VIEW_HALF }
const MENU: Shot = { pitch: 5, yaw: 0, lift: 2.35, tall: 6.2, half: 7.4 }
const FOV = 37

/** Caméra : cadrage stable qui garde toujours les deux champions, le noyau et les deux bords. */
export class Director {
  readonly camera = new PerspectiveCamera(FOV, 16 / 9, NEAR, FAR)
  shake = 1
  calm = false
  private w = 16
  private h = 9
  private ins: Insets = { top: 0, bottom: 0, left: 0, right: 0 }
  private mix = 0
  private want = 0
  private kx = new Spring(0, 320, 17)
  private ky = new Spring(0, 320, 17)
  private zoom = new Spring(0, 90, 13)
  private follow = 0
  private at = new Vector3()

  view(v: 'menu' | 'match', now = false) {
    this.want = v === 'match' ? 1 : 0
    if (now) this.mix = this.want
  }

  size(w: number, h: number) {
    this.w = w
    this.h = h
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  /** Marges occupées par l'interface (0..1 de l'écran) : le cadrage se fait dans l'espace libre. */
  insets(i: Insets) {
    this.ins = i
  }

  /** Impulsion courte, dans le sens de la poussée. */
  punch(x: number, y: number, z = 0) {
    if (this.calm) return
    this.kx.kick(x * this.shake)
    this.ky.kick(y * this.shake)
    this.zoom.kick(z * this.shake)
  }

  update(dt: number, time: number, coreX: number) {
    this.mix = damp(this.mix, this.want, 3.2, dt)
    if (Math.abs(this.mix - this.want) < 0.0005) this.mix = this.want
    const m = this.mix, a = MENU, b = MATCH
    const k = m * m * (3 - 2 * m)
    const drift = this.calm ? 0 : 1
    const pitch = MathUtils.degToRad(lerp(a.pitch, b.pitch, k))
    const yaw = MathUtils.degToRad(Math.sin(time * 0.11) * lerp(5, 0.5, k) * drift)
    const tan = Math.tan(MathUtils.degToRad(FOV / 2))
    const freeW = 1 - this.ins.left - this.ins.right, freeH = 1 - this.ins.top - this.ins.bottom
    const dW = lerp(a.half, b.half, k) / (tan * (this.w / this.h) * freeW)
    const dH = lerp(a.tall, b.tall, k) / (2 * tan * freeH)
    this.zoom.step(0, dt)
    const d = Math.max(dW, dH) * (1 - this.zoom.x * 0.02) + 0.9
    this.follow = damp(this.follow, this.calm ? 0 : coreX * 0.05 * k, 3, dt)
    this.kx.step(0, dt)
    this.ky.step(0, dt)
    const c = this.camera
    this.at.set(this.follow, lerp(a.lift, b.lift, k), 0)
    c.position.set(this.at.x + Math.sin(yaw) * Math.cos(pitch) * d + this.kx.x * 0.16, this.at.y + Math.sin(pitch) * d + this.ky.x * 0.16, Math.cos(yaw) * Math.cos(pitch) * d)
    c.lookAt(this.at.x + this.kx.x * 0.05, this.at.y + this.ky.x * 0.05, 0)
    // Objectif décentré : place le sujet au milieu de l'espace libre sans changer la perspective
    const sx = (this.ins.left - this.ins.right) / 2, sy = (this.ins.top - this.ins.bottom) / 2
    c.setViewOffset(this.w, this.h, -sx * this.w, -sy * this.h, this.w, this.h)
    c.updateMatrixWorld()
  }
}
