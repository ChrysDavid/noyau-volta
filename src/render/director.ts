import { MathUtils, PerspectiveCamera, Vector3 } from 'three'
import { FAR, NEAR, VIEW_HALF } from './layout'
import { Margins } from './margins'
import { damp, lerp, Spring } from './util'

export interface Insets {
  top: number
  bottom: number
  left: number
  right: number
}

/** Cadrages. `x`, `lift` : point visé ; `tall` : hauteur de scène à montrer ; `half` : demi-largeur à montrer. */
interface Shot {
  pitch: number
  yaw: number
  x: number
  lift: number
  tall: number
  half: number
}
const MATCH: Shot = { pitch: 10.5, yaw: 0, x: 0, lift: 1.42, tall: 5.6, half: VIEW_HALF }
const MENU: Shot = { pitch: 5, yaw: 0, x: 0, lift: 2.35, tall: 6.2, half: 7.4 }
/** Plans de mise en scène : introduction et victoire. Jamais pendant une manche. */
const CUES = {
  wide: MATCH,
  earth: { pitch: 4, yaw: 17, x: -5.1, lift: 1.38, tall: 3.5, half: 3.1 },
  water: { pitch: 4, yaw: -17, x: 5.1, lift: 1.22, tall: 3.5, half: 3.1 },
  referee: { pitch: 2, yaw: 0, x: 0, lift: 2.62, tall: 3.1, half: 2.7 },
  winEarth: { pitch: 6, yaw: 7, x: -2.9, lift: 1.7, tall: 4.7, half: 5.4 },
  winWater: { pitch: 6, yaw: -7, x: 2.9, lift: 1.6, tall: 4.7, half: 5.4 },
} satisfies Record<string, Shot>
export type CueName = keyof typeof CUES
const FOV = 37

/** Caméra : cadrage stable qui garde toujours les deux champions, le noyau et les deux bords. */
export class Director {
  readonly camera = new PerspectiveCamera(FOV, 16 / 9, NEAR, FAR)
  shake = 1
  /** Demi-hauteur de scène visible au plan du noyau, en mètres. */
  half = 4.8
  calm = false
  private w = 16
  private h = 9
  private margins = new Margins()
  private mix = 0
  private want = 0
  private kx = new Spring(0, 320, 17)
  private ky = new Spring(0, 320, 17)
  private zoom = new Spring(0, 90, 13)
  private follow = 0
  private at = new Vector3()
  private cueName: CueName | null = null
  private cueMix = 0
  private shot: Shot = { ...MATCH }

  view(v: 'menu' | 'match', now = false) {
    this.want = v === 'match' ? 1 : 0
    if (now) this.mix = this.want
  }

  /** Plan demandé par la mise en scène ; nul : retour au cadrage de jeu. */
  cue(name: CueName | null) {
    if (name === this.cueName) return
    // Depuis le jeu, le premier plan part du cadrage courant
    if (name && this.cueMix < 0.02) Object.assign(this.shot, CUES[name])
    this.cueName = name
  }

  /** Coupe franche : ni secousse ni plan de victoire ne débordent sur la suite. Vrai si l'on quitte un plan de mise en scène. */
  reset(): boolean {
    const cut = this.cueMix > 0.02
    if (cut) this.mix = this.want
    this.cueName = null
    this.cueMix = this.follow = 0
    for (const s of [this.kx, this.ky, this.zoom]) s.set(0)
    this.margins.jump()
    return cut
  }

  size(w: number, h: number) {
    this.w = w
    this.h = h
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.margins.jump()
  }

  /** Marges occupées par l'interface (0..1 de l'écran) : le cadrage se fait dans l'espace libre. */
  insets(i: Insets) {
    this.margins.set(i)
  }

  /** Impulsion courte, dans le sens de la poussée. */
  punch(x: number, y: number, z = 0) {
    if (this.calm) return
    this.kx.kick(x * this.shake)
    this.ky.kick(y * this.shake)
    this.zoom.kick(z * this.shake)
  }

  update(dt: number, time: number, coreX: number) {
    this.margins.step(dt, this.calm)
    const ins = this.margins.now
    this.mix = this.calm ? this.want : damp(this.mix, this.want, 3.2, dt)
    if (Math.abs(this.mix - this.want) < 0.0005) this.mix = this.want
    const m = this.mix, a = MENU, b = MATCH
    const k = m * m * (3 - 2 * m)
    // Plan de mise en scène : vif dans l'introduction, lent pour la victoire
    const name = this.cueName, s = this.shot
    const win = name === 'winEarth' || name === 'winWater'
    this.cueMix = damp(this.cueMix, name ? 1 : 0, win ? 1.5 : 4.5, dt)
    if (this.cueMix < 0.0005) this.cueMix = 0
    if (name) for (const p in s) s[p as keyof Shot] = damp(s[p as keyof Shot], CUES[name][p as keyof Shot], 4.6, dt)
    // Mouvement réduit : on coupe d'un plan à l'autre, sans travelling
    if (this.calm) {
      this.cueMix = name ? 1 : 0
      if (name) Object.assign(s, CUES[name])
    }
    const f = this.cueMix
    const pick = (p: keyof Shot) => lerp(lerp(a[p], b[p], k), s[p], f)
    const drift = this.calm ? 0 : 1
    const pitch = MathUtils.degToRad(pick('pitch'))
    const yaw = MathUtils.degToRad(pick('yaw') + Math.sin(time * 0.11) * lerp(5, 0.5, k) * drift * (1 - f))
    const tan = Math.tan(MathUtils.degToRad(FOV / 2))
    const freeW = 1 - ins.left - ins.right, freeH = 1 - ins.top - ins.bottom
    const dW = pick('half') / (tan * (this.w / this.h) * freeW)
    const dH = pick('tall') / (2 * tan * freeH)
    this.zoom.step(0, dt)
    const d = Math.max(dW, dH) * (1 - this.zoom.x * 0.02) + 0.9
    this.half = tan * d
    this.follow = damp(this.follow, this.calm ? 0 : coreX * 0.05 * k, 3, dt)
    this.kx.step(0, dt)
    this.ky.step(0, dt)
    const c = this.camera
    this.at.set(this.follow * (1 - f) + pick('x'), pick('lift'), 0)
    c.position.set(this.at.x + Math.sin(yaw) * Math.cos(pitch) * d + this.kx.x * 0.16, this.at.y + Math.sin(pitch) * d + this.ky.x * 0.16, Math.cos(yaw) * Math.cos(pitch) * d)
    c.lookAt(this.at.x + this.kx.x * 0.05, this.at.y + this.ky.x * 0.05, 0)
    // Objectif décentré : place le sujet au milieu de l'espace libre sans changer la perspective
    const sx = (ins.left - ins.right) / 2, sy = (ins.top - ins.bottom) / 2
    c.setViewOffset(this.w, this.h, -sx * this.w, -sy * this.h, this.w, this.h)
    c.updateMatrixWorld()
  }
}
