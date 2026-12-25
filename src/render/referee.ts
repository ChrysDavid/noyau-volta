import { Bone, Color, CylinderGeometry, Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, Quaternion, ShaderMaterial, SkinnedMesh, TorusGeometry, Vector2, Vector3, type Object3D, type PerspectiveCamera } from 'three'
import type { GameEvent, GameState } from '@/contracts'
import { loadColor, loadModel, loadTexture } from './assets'
import { bodyMaterial, bodyUniforms, makeEyes, type EyeSpec } from './champion'
import { CORE_LIGHT, CORE_Y, WATER_Y } from './layout'
import type { Shared } from './shared'
import { clamp, damp, Spring } from './util'
import hyenaUrl from '@/art/models/hyena.glb?url'
import hyenaColor from '@/art/models/hyena_color.webp'
import hyenaGlow from '@/art/models/hyena_glow.webp'
import hyenaNormal from '@/art/models/hyena_normal.jpg'
import hyenaOrm from '@/art/models/hyena_orm.webp'

const X = new Vector3(1, 0, 0)
const Y = new Vector3(0, 1, 0)
const Z = new Vector3(0, 0, 1)
const q0 = new Quaternion()

/** Où se tient l'arbitre : hors du jeu, devant la pirogue ou derrière elle ; au centre ou du côté d'un champion. */
type Place = 'away' | 'front' | 'back'
/** Hauteur du modèle, oreilles comprises, et hauteur de vol devant la pirogue. */
const TALL = 2.18
const HOVER_Y = WATER_Y + 0.36
/** Au plus près de la coque sans la traverser. */
const FRONT_Z = 3.75
const ray = new Vector3()
/** Pente du regard qui passe par l'ordonnée `ndc` de l'écran. */
const slope = (cam: PerspectiveCamera, ndc: number) => {
  ray.set(0, ndc, 0.5).unproject(cam).sub(cam.position)
  return ray.y / ray.z
}

/**
 * L'arbitre, sur son disque volant. Au compte à rebours elle se tient devant la pirogue, entre les deux champions, et file
 * au départ ; elle revient désigner le vainqueur. Jamais à l'image pendant le jeu.
 */
export class Referee {
  readonly root = new Group()
  private rider = new Group()
  private disc = new Group()
  private ringMat = new MeshBasicMaterial({ color: new Color(CORE_LIGHT).multiplyScalar(2.4), toneMapped: false })
  private bones: Record<string, Bone> = {}
  private mesh: SkinnedMesh | null = null
  private mat: MeshStandardMaterial | null = null
  private eyes: Mesh[] = []
  private readonly u = bodyUniforms()
  private x = new Spring(0, 46, 11)
  private y = new Spring(8, 46, 11)
  private z = new Spring(-7, 46, 11)
  private face = new Spring(0, 60, 11)
  private paw = new Spring(0, 130, 13)
  private nod = new Spring(0, 120, 11)
  private ears = new Spring(0, 160, 12)
  private place: Place = 'away'
  private side = 0
  private time = 0
  private blink = 2
  private lid = 0.2
  /** Devant ou derrière la pirogue : elle sort du cadre pour passer de l'un à l'autre. */
  private front = false

  constructor(private shared: Shared) {
    this.root.visible = false
    this.u.uTeam.value.set(CORE_LIGHT)
    this.root.add(this.disc, this.rider)
  }

  async load() {
    const [gltf, color, normal, orm, glow] = await Promise.all([loadModel(hyenaUrl), loadColor(hyenaColor), loadTexture(hyenaNormal, undefined, 4), loadTexture(hyenaOrm), loadTexture(hyenaGlow)])
    for (const t of [color, normal, orm, glow]) t.flipY = false
    let src!: SkinnedMesh
    gltf.scene.traverse((o: Object3D) => {
      if ((o as SkinnedMesh).isSkinnedMesh) src = o as SkinnedMesh
      if ((o as Bone).isBone) this.bones[o.name] = o as Bone
    })
    this.mat = src.material = bodyMaterial(this.u, color, normal, orm, glow)
    // Pelage plus profond : elle se détache de l'herbe claire comme du ciel
    this.mat.color.set('#dcb98c')
    // Son ombre est celle du disque : elle vole au-dessus de tout le reste
    src.receiveShadow = true
    src.frustumCulled = false
    this.mesh = src
    const head = this.bones.head!
    const rest = head.position.clone()
    for (let b = head.parent; b && (b as Bone).isBone; b = b.parent) rest.add(b.position)
    const { eye, eyeR } = src.userData as EyeSpec
    this.eyes = makeEyes(this.shared, head, rest, eye, eyeR * 1.12, '#F6D27A', '#5B4630')
    this.rider.add(gltf.scene)
    this.rider.position.set(0.12, 0, 0)
    this.disc.add(...this.buildDisc())
    return this
  }

  private buildDisc() {
    const p = [[0, 0], [0.86, 0], [0.94, -0.03], [0.95, -0.085], [0.80, -0.13], [0.42, -0.2], [0.3, -0.3], [0, -0.3]].map(([x, y]) => new Vector2(x, y)).reverse()
    const shell = new Mesh(new LatheGeometry(p, 40), new MeshStandardMaterial({ color: '#16302f', roughness: 0.42, metalness: 0.75, flatShading: false }))
    shell.castShadow = shell.receiveShadow = true
    const ring = new Mesh(new TorusGeometry(0.945, 0.026, 6, 48), this.ringMat)
    ring.rotation.x = Math.PI / 2
    ring.position.y = -0.055
    const jet = new Mesh(new CylinderGeometry(0.24, 0.2, 0.05, 24), this.ringMat)
    jet.position.y = -0.31
    return [shell, ring, jet]
  }

  setLight(rim: Color, k: number) {
    this.u.uRim.value.copy(rim)
    this.u.uRimK.value = k
  }

  /** Elle bat la mesure du compte à rebours. */
  onEvent(e: GameEvent) {
    if (e.type !== 'countdown') return
    this.paw.kick(-5)
    this.nod.kick(-2.2)
  }

  /** `film` : présence imposée par la mise en scène. `half` : demi-hauteur visible, pour garder la même place à l'écran sur un téléphone. */
  update(state: GameState, menu: boolean, film: boolean | null, half: number, cam: PerspectiveCamera, dt: number, calm: boolean) {
    if (!this.mesh) return
    const { phase } = state
    const place: Place = film !== null ? (film ? 'back' : 'away') : menu ? 'away' : phase === 'countdown' || phase === 'round-over' ? 'front' : phase === 'match-over' ? 'back' : 'away'
    const winner = film !== null ? null : phase === 'round-over' ? state.lastRoundWinner : phase === 'match-over' ? state.matchWinner : null
    const s = winner === null ? 0 : winner === 0 ? -1 : 1
    if (place !== this.place || s !== this.side) {
      // Le départ : la patte tombe, puis elle s'envole
      if (place === 'away') { this.paw.kick(-9); this.nod.kick(-2.5) }
      else { this.nod.kick(2); this.ears.kick(5) }
      this.place = place
      this.side = s
    }
    const away = place === 'away'
    const k = clamp(half / 4.82, 0.74, 1)
    // Devant : juste au-dessus de l'eau, pieds au bas de l'écran et tête sous la piste, quel que soit le format
    const low = slope(cam, -0.84)
    const near = Math.max(cam.position.z - (cam.position.y - HOVER_Y) / low, FRONT_Z)
    const feet = cam.position.y - low * (cam.position.z - near)
    // En fenêtre haute et étroite, elle ne dépasse pas la taille des champions
    const size = this.front ? Math.min((cam.position.y - slope(cam, -0.4) * (cam.position.z - near) - feet) / TALL, 0.92) : 0.92 * k
    const leaving = away || (place === 'front') !== this.front
    // Mouvement réduit : elle est là ou elle n'y est pas, sans vol
    if (leaving && (calm || (this.front ? this.z.x > near + 4.2 : this.y.x > 7))) {
      this.root.visible = false
      if (away) return
      this.front = place === 'front'
      this.x.set(s * (this.front ? 1.75 : 3.15))
      this.y.set(this.front ? feet : 8.4)
      this.z.set(this.front ? near + 4.4 : -6)
      return
    }
    this.root.visible = true
    this.time += dt
    const t = this.time
    const bob = calm ? 0 : Math.sin(t * 1.9) * 0.05
    // Devant, elle file sous la caméra ; derrière, elle s'envole
    const tx = s * (this.front ? 1.75 : 3.15)
    const ty = this.front ? feet : leaving ? 8.4 : CORE_Y + 0.84 * k + (s ? 0.1 : 0)
    const tz = this.front ? near + (leaving ? 5 : 0) : leaving ? -6 : -1.9
    if (calm) {
      this.x.set(tx)
      this.y.set(ty)
      this.z.set(tz)
    } else {
      this.x.step(tx, dt)
      this.y.step(ty, dt)
      this.z.step(tz, dt)
    }
    this.root.position.set(this.x.x, this.y.x + bob, this.z.x)
    this.root.scale.setScalar(size)
    // Le disque penche dans le virage
    this.disc.rotation.set(clamp(this.z.v * 0.03, -0.25, 0.25), 0, clamp(-this.x.v * 0.045, -0.35, 0.35))
    this.face.step(s ? s * 0.5 : 0.42, dt)
    this.rider.rotation.set(this.disc.rotation.x * 0.6, -Math.PI / 2 + this.face.x, this.disc.rotation.z * 0.6)

    // Patte levée : du côté du vainqueur, ou prête à donner le départ
    const lift = leaving ? 0 : 1
    this.paw.step(lift, dt)
    this.nod.step(s ? 0.12 : 0, dt)
    this.ears.step(s ? 0.35 : 0, dt)
    const B = this.bones
    const right = s > 0 || (this.front && !s)
    const arm = right ? 'R' : 'L', other = right ? 'L' : 'R'
    const up = clamp(this.paw.x, -0.4, 1.25)
    const wave = calm || !s ? 0 : Math.sin(t * 7) * 0.14 * up
    B['F1' + arm]!.quaternion.setFromAxisAngle(Z, up * (s ? 1.42 : 1.9) + wave).multiply(q0.setFromAxisAngle(X, (arm === 'L' ? -1 : 1) * up * (s ? 1.05 : 1.4)))
    B['F2' + arm]!.quaternion.setFromAxisAngle(Z, up * (s ? 0.12 : 0.3))
    B['F3' + arm]!.quaternion.setFromAxisAngle(Z, -up * 0.5)
    for (const b of ['F1', 'F2', 'F3']) B[b + other]!.quaternion.identity()
    const breath = calm ? 0 : Math.sin(t * 1.8)
    B.chest!.quaternion.setFromAxisAngle(Z, 0.05 * up + breath * 0.008)
    B.neck!.quaternion.setFromAxisAngle(Z, this.nod.x * 0.5 + breath * 0.014).multiply(q0.setFromAxisAngle(Y, -this.face.x * 0.45))
    B.head!.quaternion.setFromAxisAngle(Z, this.nod.x * 0.5 - 0.1).multiply(q0.setFromAxisAngle(Y, -this.face.x * 0.45 + (calm ? 0 : Math.sin(t * 0.7) * 0.06)))
    for (const [e, sg] of [['ear1L', 1], ['ear1R', -1]] as const) B[e]!.quaternion.setFromAxisAngle(X, sg * (this.ears.x * 0.5 - 0.05))
    const wag = calm ? 0 : Math.sin(t * (s ? 8 : 2.6)) * (s ? 0.4 : 0.16)
    B.tail1!.quaternion.setFromAxisAngle(X, wag).multiply(q0.setFromAxisAngle(Z, s ? -0.7 : -0.1))
    B.tail2!.quaternion.setFromAxisAngle(X, wag * 1.3)

    this.blink -= dt
    if (this.blink < 0) this.blink = 2 + Math.random() * 3
    this.lid = damp(this.lid, this.blink < 0.12 ? 1 : s ? 0.12 : 0.24, 26, dt)
    const e = (this.eyes[0]!.material as ShaderMaterial).uniforms
    e.uLid!.value = this.lid
    e.uGlow!.value = 0.5
  }

  /** Déjà chargée ou non, on peut la faire partir d'un coup (changement d'arène, retour au menu). */
  hide() {
    this.front = false
    this.side = 0
    for (const s of [this.paw, this.nod, this.ears]) s.set(0)
    this.y.set(8.4)
    this.z.set(-6)
    this.x.set(0)
    this.root.visible = false
    this.place = 'away'
  }

  dispose() {
    this.root.traverse((o) => (o as Mesh).geometry?.dispose())
    this.mesh?.skeleton.dispose()
    for (const t of [this.mat?.map, this.mat?.normalMap, this.mat?.roughnessMap, this.mat?.emissiveMap]) t?.dispose()
    this.mat?.dispose()
    this.ringMat.dispose()
    ;(this.eyes[0]?.material as ShaderMaterial | undefined)?.dispose()
    this.disc.traverse((o) => ((o as Mesh).material as MeshStandardMaterial | undefined)?.dispose?.())
    this.root.removeFromParent()
  }
}
