import {
  Bone, Color, Group, MathUtils, Mesh, MeshStandardMaterial, Quaternion, ShaderMaterial, SkinnedMesh, SphereGeometry,
  Vector3, type Object3D, type Texture,
} from 'three'
import type { GameEvent, PlayerId, PlayerState } from '@/contracts'
import { defaultConfig } from '@/contracts/config'
import { loadColor, loadModel, loadTexture } from './assets'
import { LAST_BEAT } from './cue'
import { CHAMPION_X, TEAM } from './layout'
import type { Shared } from './shared'
import { clamp, damp, lerp, patch, smooth, Spring } from './util'
import elephantUrl from '@/art/models/elephant.glb?url'
import elephantColor from '@/art/models/elephant_color.webp'
import elephantNormal from '@/art/models/elephant_normal.jpg'
import elephantOrm from '@/art/models/elephant_orm.webp'
import elephantGlow from '@/art/models/elephant_glow.webp'
import hippoUrl from '@/art/models/hippo.glb?url'
import hippoColor from '@/art/models/hippo_color.webp'
import hippoNormal from '@/art/models/hippo_normal.jpg'
import hippoOrm from '@/art/models/hippo_orm.webp'
import hippoGlow from '@/art/models/hippo_glow.webp'

const FILES = [
  { url: elephantUrl, color: elephantColor, normal: elephantNormal, orm: elephantOrm, glow: elephantGlow },
  { url: hippoUrl, color: hippoColor, normal: hippoNormal, orm: hippoOrm, glow: hippoGlow },
] as const

const { echoMs, overloadMs } = defaultConfig.charge
/** Angle vers la caméra : on voit la face et le flanc. */
const YAW = [0.66, 0.66] as const
const SCALE = [0.88, 0.94] as const
const SIDES = [['L', 1], ['R', -1]] as const
/** Ouverture de la gueule modélisée au repos (radians). */
const JAW_REST = MathUtils.degToRad(24)

export type Mood = 'play' | 'victory' | 'defeat'

interface Leg {
  up: Bone
  low: Bone
  foot: Bone
  hipIn: Vector3 // hanche dans le repère du parent
  foot0: Vector3 // cheville au repos, repère du modèle
  a: Vector3
  b: Vector3
  la: number
  lb: number
  pole: Vector3
  front: boolean
  lift: Spring
  slide: Spring
}

const X = new Vector3(1, 0, 0)
const Y = new Vector3(0, 1, 0)
const Z = new Vector3(0, 0, 1)
const q0 = new Quaternion()
const q1 = new Quaternion()
const q2 = new Quaternion()
const qBody = new Quaternion()
const qPart = new Quaternion()
const v0 = new Vector3()
const v1 = new Vector3()
const v2 = new Vector3()
const v3 = new Vector3()
const vHip = new Vector3()
const vPart = new Vector3()

const EYE_VS = /* glsl */ `varying vec3 vP; varying vec3 vN; varying vec3 vV;
void main() { vP = position; vec4 w = modelMatrix * vec4(position, 1.); vN = normalize(mat3(modelMatrix) * position); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }`
const EYE_FS = /* glsl */ `varying vec3 vP; varying vec3 vN; varying vec3 vV;
uniform vec3 uGaze, uIris, uSkin, uSunDir; uniform float uLid, uFrown, uDaze, uTime, uGlow, uWide, uSmile;
void main() {
  vec3 p = normalize(vP); vec3 n = normalize(vN);
  vec3 up = normalize(vec3(0., 1., 0.) - uGaze * uGaze.y), side = cross(up, uGaze);
  vec2 q = vec2(dot(p, side), dot(p, up)); float front = dot(p, uGaze);
  float r = front > 0. ? length(q) : 2.;
  vec3 c = vec3(.012, .010, .012);
  float iris = smoothstep(.70 + .08 * uWide, .62 + .08 * uWide, r);
  c = mix(c, uIris * (.55 + .75 * smoothstep(.66, .20, r)) * (1. + uGlow), iris);
  float a = atan(q.y, q.x);
  float spiral = smoothstep(.05, -.05, abs(fract(r * 3.2 - a / 6.2831 + uTime * 1.6) - .5) - .24);
  float ps = .31 - .13 * uWide;
  float pupil = smoothstep(ps, ps - .06, r);
  c = mix(c, vec3(.006), mix(pupil, spiral * iris, uDaze));
  c += vec3(1.) * smoothstep(.13, .08, length(q - vec2(-.20, .30))) * .9;
  c *= .55 + .45 * max(dot(n, uSunDir), 0.) + .25;
  // Paupiere : le regard change avec l'etat
  float lid = q.y + q.x * uFrown;
  float edge = mix(1.05, -1.05, uLid);
  vec3 fold = uSkin * (.35 + .65 * max(dot(n, uSunDir), .15));
  c = mix(c, fold, smoothstep(edge - .05, edge + .05, lid));
  // Joie : la paupiere du bas remonte en arc
  float cheek = mix(-1.1, .18, uSmile) - q.x * q.x * .9 * uSmile;
  c = mix(c, fold, smoothstep(cheek + .05, cheek - .05, q.y) * step(.01, uSmile));
  gl_FragColor = vec4(c, 1.);
}`

export const bodyUniforms = () => ({
  uTeam: { value: new Color() }, uCharge: { value: 0 }, uGlow: { value: 0.35 }, uFlash: { value: 0 }, uRim: { value: new Color(1, 1, 1) }, uRimK: { value: 0.6 },
})
export type BodyUniforms = ReturnType<typeof bodyUniforms>

/** Peau et armure : la lumière du camp monte avec la charge, un liseré détache la silhouette du décor. */
export function bodyMaterial(u: BodyUniforms, map: Texture, normalMap: Texture, orm: Texture, glow: Texture) {
  const m = new MeshStandardMaterial({ map, normalMap, roughnessMap: orm, metalnessMap: orm, aoMap: orm, emissiveMap: glow, metalness: 1, roughness: 1, emissive: 0xffffff, envMapIntensity: 1 })
  patch(m, 'champion', u, (s) => {
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform vec3 uTeam, uRim; uniform float uCharge, uGlow, uFlash, uRimK;`)
      .replace('#include <emissivemap_fragment>', /* glsl */ `
        vec4 gl = texture2D(emissiveMap, vEmissiveMapUv);
        float lit = smoothstep(gl.g - .02, gl.g + .03, uCharge);
        float front = exp(-pow((uCharge - gl.g) * 13., 2.)) * step(.02, uCharge);
        totalEmissiveRadiance = uTeam * gl.r * (uGlow * .5 + lit * uGlow * 3.2 + front * 5.);`)
      .replace('#include <opaque_fragment>', /* glsl */ `
        float nv = saturate(dot(normal, normalize(vViewPosition)));
        vec3 wn = inverseTransformDirection(normal, viewMatrix);
        outgoingLight += uRim * pow(1. - nv, 2.6) * uRimK * (.35 + .65 * saturate(wn.y * .8 + .3)) * (.4 + diffuseColor.rgb);
        outgoingLight = mix(outgoingLight, uTeam * 2.4 + .6, uFlash * (.25 + .75 * pow(1. - nv, 1.5)));
        #include <opaque_fragment>`)
  })
  return m
}

export type EyeSpec = { eye: [number, number, number]; eyeR: number }
/** Deux yeux dessinés dans un seul matériau : regard, paupières, sourcils et spirale d'étourdissement. */
export function makeEyes(shared: Shared, head: Bone, restHead: Vector3, eye: EyeSpec['eye'], eyeR: number, iris: string, skin: string): Mesh[] {
  const mat = new ShaderMaterial({
    vertexShader: EYE_VS, fragmentShader: EYE_FS,
    uniforms: {
      uGaze: { value: new Vector3(1, 0, 0) }, uIris: { value: new Color(iris) }, uSkin: { value: new Color(skin) },
      uSunDir: shared.uSunDir, uLid: { value: 0.1 }, uFrown: { value: 0 }, uDaze: { value: 0 }, uTime: shared.uTime, uGlow: { value: 0.2 }, uWide: { value: 0 }, uSmile: { value: 0 },
    },
  })
  const geo = new SphereGeometry(1, 20, 14)
  return [1, -1].map((s) => {
    const m = new Mesh(geo, mat)
    m.position.set(eye[0] - restHead.x, eye[1] - restHead.y, s * eye[2] - restHead.z)
    m.scale.setScalar(eyeR)
    // Regard propre à chaque œil : chaque sphère est tournée vers l'avant et l'extérieur
    m.rotation.y = -s * 0.62
    m.scale.z *= s
    head.add(m)
    return m
  })
}

/** Un champion : rig procédural piloté par l'état, sans aucune simulation de jeu. */
export class Champion {
  readonly root = new Group()
  /** Point au-dessus de la tête (jauge, étiquettes). */
  readonly anchor = new Vector3()
  /** Front ou gueule : origine des effets. */
  readonly muzzle = new Vector3()
  mood: Mood = 'play'
  private bones: Record<string, Bone> = {}
  private rest: Record<string, Vector3> = {}
  private legs: Leg[] = []
  private mesh!: SkinnedMesh
  private mat!: MeshStandardMaterial
  private eyes: Mesh[] = []
  private eyeMat!: ShaderMaterial
  private readonly u = bodyUniforms()
  // Canaux d'animation
  private lean = new Spring(0, 150, 13)
  private crouch = new Spring(0, 130, 15)
  private pitch = new Spring(0, 120, 13)
  private head = new Spring(0, 140, 12)
  private twist = new Spring(0, 110, 11)
  private ears = new Spring(0.25, 170, 13)
  private curl = new Spring(0, 110, 11)
  private jaw = new Spring(0, 210, 16)
  private yaw = new Spring(0, 60, 11)
  private guard = 0
  private daze = 0
  private fear = 0
  private hope = 0
  private wide = 0
  private smile = 0
  /** Yeux fermés un instant quand il encaisse. */
  private wince = 0
  private beat = 0
  private charge = 0
  private lid = 0.1
  private time = Math.random() * 9
  private blink = 2
  private wasRound: Mood = 'play'

  constructor(
    readonly id: PlayerId,
    private shared: Shared,
  ) {
    this.u.uTeam.value.set(TEAM[id]).multiplyScalar(1)
  }

  get elephant() {
    return this.id === 0
  }

  async load() {
    const f = FILES[this.id]
    const [gltf, color, normal, orm, glow] = await Promise.all([loadModel(f.url), loadColor(f.color), loadTexture(f.normal, undefined, 4), loadTexture(f.orm), loadTexture(f.glow)])
    for (const t of [color, normal, orm, glow]) t.flipY = false
    let src!: SkinnedMesh
    gltf.scene.traverse((o: Object3D) => {
      if ((o as SkinnedMesh).isSkinnedMesh) src = o as SkinnedMesh
      if ((o as Bone).isBone) this.bones[o.name] = o as Bone
    })
    this.mat = bodyMaterial(this.u, color, normal, orm, glow)
    src.material = this.mat
    src.castShadow = true
    src.receiveShadow = true
    src.frustumCulled = false
    this.mesh = src
    this.root.add(gltf.scene)
    for (const [n, b] of Object.entries(this.bones)) {
      const p = b.position.clone()
      for (let q = b.parent; q && (q as Bone).isBone; q = q.parent) p.add(q.position)
      this.rest[n] = p
    }
    for (const s of ['L', 'R']) for (const t of ['F', 'H']) this.legs.push(this.leg(t, s))
    const { eye, eyeR } = src.userData as EyeSpec
    this.eyes = makeEyes(this.shared, this.bones.head!, this.rest.head!, eye, eyeR, this.elephant ? '#FFB23E' : '#59F2E2', this.elephant ? '#8A4227' : '#2C4656')
    this.eyeMat = this.eyes[0]!.material as ShaderMaterial
    const side = this.id === 0 ? -1 : 1
    this.root.position.set(side * CHAMPION_X, 0, 0)
    this.root.rotation.y = this.id === 0 ? -YAW[0] : Math.PI + YAW[1]
    this.root.scale.setScalar(SCALE[this.id])
    return this
  }

  private leg(tag: string, side: string): Leg {
    const n = (i: number) => `${tag}${i}${side}`
    const p = this.rest[n(1)]!, k = this.rest[n(2)]!, f = this.rest[n(3)]!
    const par = this.rest[tag === 'F' ? 'chest' : 'hips']!
    const a = k.clone().sub(p), b = f.clone().sub(k), d = f.clone().sub(p).normalize()
    const pole = a.clone().addScaledVector(d, -a.dot(d))
    if (pole.lengthSq() < 1e-4) pole.set(tag === 'F' ? 1 : -1, 0, 0)
    return {
      up: this.bones[n(1)]!, low: this.bones[n(2)]!, foot: this.bones[n(3)]!, hipIn: p.clone().sub(par), foot0: f, a: a.clone().normalize(), b: b.clone().normalize(),
      la: a.length(), lb: b.length(), pole: pole.normalize(), front: tag === 'F', lift: new Spring(0, 260, 20), slide: new Spring(0, 160, 17),
    }
  }

  /** Nouvelle partie : pose de repos, visage neutre, aucune lumière restante. */
  reset() {
    for (const s of [this.lean, this.crouch, this.pitch, this.head, this.twist, this.curl, this.jaw, this.yaw]) s.set(0)
    this.ears.set(0.25)
    for (const l of this.legs) {
      l.lift.set(0)
      l.slide.set(0)
    }
    this.guard = this.daze = this.fear = this.hope = this.wide = this.smile = this.wince = this.beat = this.charge = 0
    this.lid = 0.1
    this.mood = this.wasRound = 'play'
    this.u.uFlash.value = this.u.uCharge.value = 0
    this.u.uGlow.value = 0.35
    this.eyeMat.uniforms.uFrown!.value = 0
  }

  setLight(rim: Color, k: number, env: number) {
    this.u.uRim.value.copy(rim)
    this.u.uRimK.value = k
    this.mat.envMapIntensity = env
  }

  onEvent(e: GameEvent) {
    if ('player' in e && e.player === this.id) {
      switch (e.type) {
        case 'push': {
          const p = 0.35 + e.power * 0.65
          this.lean.kick(7.5 * p)
          this.pitch.kick(-3.2 * p)
          this.head.kick(this.elephant ? 4.5 * p : -3.5 * p)
          this.crouch.kick(-1.2 * p)
          this.curl.kick(this.elephant ? -11 * p : 0)
          this.u.uFlash.value = 0.55 * p
          for (const l of this.legs) if (l.front) { l.lift.kick(3.4 * p); l.slide.kick(3.6 * p) }
          break
        }
        case 'feint':
          this.lean.kick(3.6)
          this.twist.kick(5)
          break
        case 'parry-start':
          this.lean.kick(1.4)
          this.head.kick(-3)
          break
        case 'echo-reversed':
        case 'echo-dissipated':
          this.u.uFlash.value = 0.9
          this.head.kick(5)
          this.lean.kick(2.4)
          break
        case 'overload':
          this.u.uFlash.value = 1
          this.lean.kick(-5)
          this.head.kick(-6)
          this.ears.kick(-6)
          break
        case 'charge-start':
          this.crouch.kick(1.1)
          break
      }
    }
    // Le coup vient de l'autre : il recule, ferme les yeux, les oreilles claquent
    const hit = e.type === 'push' && e.player !== this.id ? e.power * 0.75 : 0
    const echoHit = e.type === 'echo-fired' && (this.elephant ? e.dir < 0 : e.dir > 0) ? 0.45 + e.power * 0.6 : 0
    const shock = Math.max(hit, echoHit)
    if (shock > 0.12) {
      this.lean.kick(-3.4 * shock)
      this.head.kick(-2.6 * shock)
      this.ears.kick(-5 * shock)
      this.wince = 0.10 + 0.14 * shock
    }
    // Un écho part vers lui : il dresse la tête et écarquille les yeux
    if (e.type === 'echo-scheduled' && e.player !== this.id) {
      this.wide = 1
      this.ears.kick(5)
      this.head.kick(2.2)
    }
    if (e.type === 'parry-miss' && e.player === this.id) this.twist.kick(7)
    if (e.type === 'round-over') this.mood = e.winner === null ? 'play' : e.winner === this.id ? 'victory' : 'defeat'
    if (e.type === 'match-over') this.mood = e.winner === null ? 'play' : e.winner === this.id ? 'victory' : 'defeat'
    if (e.type === 'countdown' || e.type === 'round-start') this.mood = 'play'
  }

  /**
   * `calm` : mouvement réduit, on garde les poses mais pas les oscillations. `tension` : position du noyau pendant la manche, sinon 0.
   * `beat` : temps battus par l'écho qui arrive sur lui, -1 sans écho.
   */
  update(p: PlayerState, coreX: number, dt: number, calm: boolean, tension = 0, beat = -1) {
    const t = (this.time += dt)
    const threat = beat >= 0
    if (beat > this.beat && beat > 0) {
      // Il bat la mesure : un sursaut de lumière à chaque temps, le plus fort à l'instant de parer
      const last = beat === LAST_BEAT
      this.u.uFlash.value = Math.max(this.u.uFlash.value, last ? 0.5 : 0.26)
      if (!calm) {
        this.crouch.kick(last ? 1.3 : 0.8)
        this.ears.kick(last ? 6 : 3)
      }
    }
    this.beat = beat
    const E = this.elephant
    const charging = p.phase === 'charging'
    const over = charging ? smooth(echoMs, overloadMs, p.phaseMs) : 0
    const pw = charging ? clamp(p.phaseMs / echoMs) : 0
    this.charge = charging ? Math.max(pw, 0.03) : damp(this.charge, 0, 9, dt)
    this.guard = damp(this.guard, p.phase === 'parrying' ? 1 : 0, 22, dt)
    this.daze = damp(this.daze, p.phase === 'stunned' ? 1 : 0, 9, dt)
    if (this.mood !== this.wasRound) {
      if (this.mood === 'victory') this.pitch.kick(2.5)
      this.wasRound = this.mood
    }
    const win = this.mood === 'victory' ? 1 : 0
    const lose = this.mood === 'defeat' ? 1 : 0
    const amp = calm ? 0.35 : 1
    // Le noyau arrive sur lui : il a peur. Il touche au but : il y croit.
    const near = (E ? -1 : 1) * tension
    this.fear = damp(this.fear, smooth(0.3, 0.92, near) * (1 - pw * 0.7), 5, dt)
    this.hope = damp(this.hope, smooth(0.3, 0.92, -near), 5, dt)
    const fear = this.fear, hope = this.hope
    this.wide = damp(this.wide, threat ? 0.75 : fear * 0.9, threat ? 14 : 5, dt)
    this.wince = Math.max(0, this.wince - dt)
    const breath = Math.sin(t * 1.7) + fear * Math.sin(t * 7.4) * 0.9
    const cheer = win * Math.max(0, Math.sin(t * 3.1))

    // Cibles de pose
    const lean = -0.34 * pw - 0.05 * over + 0.10 * this.guard - 0.06 * lose - 0.17 * fear + 0.13 * hope * (1 - pw)
    const crouch = 0.13 * pw + 0.16 * this.guard + 0.10 * this.daze + (E ? 0.30 : 0.42) * lose - 0.02 * win + 0.10 * fear
    const pitch = (E ? 0.05 : -0.05) * pw + win * (0.30 + 0.14 * cheer) - 0.06 * this.guard - 0.05 * lose + 0.07 * fear - 0.04 * hope
    const head = E ? 0.24 * pw - 0.52 * this.guard - 0.30 * this.daze - 0.42 * lose + 0.34 * win + 0.16 * fear - 0.10 * hope : 0.40 * pw - 0.22 * this.guard - 0.24 * this.daze - 0.26 * lose + 0.46 * win + 0.10 * fear
    const ears = E ? 0.22 + 0.78 * pw + 0.55 * win - 0.35 * lose - 0.30 * this.daze + 0.6 * this.guard - 0.75 * fear + 0.35 * hope + 0.3 * this.wide * (1 - fear) : 0.2 + 0.4 * pw - 0.7 * lose - 0.5 * this.daze - 0.8 * fear + 0.3 * hope
    const curl = E ? 0.95 * pw + 0.55 * this.guard - 0.18 * lose + 1.25 * win + 0.30 * fear * (1 - pw) : 0
    const jaw = E ? 0 : 0.05 + 1.0 * pw + 0.38 * this.daze + win * (0.75 + 0.35 * cheer) - 0.05 * this.guard + 0.22 * fear * (1 - pw) + 0.16 * this.wide
    this.lean.step(lean, dt)
    this.crouch.step(crouch, dt)
    this.pitch.step(pitch, dt)
    this.head.step(head, dt)
    // Étourdi, il tangue ; battu, il secoue lentement la tête
    this.twist.step((this.daze * Math.sin(t * 5.2) * 0.16 + lose * Math.sin(t * 2.2) * 0.13) * amp, dt)
    this.ears.step(ears, dt)
    this.curl.step(curl, dt)
    this.jaw.step(jaw, dt)
    const tremble = calm ? 0 : (over * over * 0.030 + this.charge * 0.004) * Math.sin(t * 71) + over * 0.012 * Math.sin(t * 113)

    // Corps : décalages dans le repère du modèle (x = vers l'adversaire)
    const B = this.bones
    const body = B.body!
    const restBody = this.rest.body!
    body.position.set(restBody.x + this.lean.x + tremble, restBody.y - this.crouch.x + breath * 0.012 * amp + win * cheer * 0.06, tremble * 0.6)
    qBody.setFromAxisAngle(Z, this.pitch.x * 0.62)
    qBody.multiply(q0.setFromAxisAngle(X, this.twist.x * 0.5 + Math.sin(t * 0.9) * 0.008 * amp))
    body.quaternion.copy(qBody)
    B.chest!.quaternion.setFromAxisAngle(Z, this.pitch.x * 0.38)
    B.hips!.quaternion.setFromAxisAngle(Z, -this.pitch.x * 0.30)

    // Tête : suit le noyau, sans quitter la caméra
    const dx = coreX - this.root.position.x
    this.yaw.step(clamp(Math.abs(dx) * 0.022, 0.04, 0.22) * (E ? 1 : -1) + (calm ? 0 : Math.sin(t * 0.63) * 0.03), dt)
    const nod = this.head.x + breath * 0.018 * amp
    B.neck!.quaternion.setFromAxisAngle(Z, nod * 0.45 - this.pitch.x * 0.35).multiply(q0.setFromAxisAngle(Y, this.yaw.x * 0.4 + this.twist.x))
    B.head!.quaternion.setFromAxisAngle(Z, nod * 0.55 - this.pitch.x * 0.30).multiply(q0.setFromAxisAngle(Y, this.yaw.x * 0.6 + this.twist.x)).multiply(q1.setFromAxisAngle(X, this.twist.x * 1.4))

    if (E) this.animateElephant(t, amp, lose)
    else this.animateHippo(t, amp)

    const wag = Math.sin(t * (2.1 + win * 5)) * (0.22 + win * 0.35) * amp
    B.tail1!.quaternion.setFromAxisAngle(X, wag * 0.6).multiply(q0.setFromAxisAngle(Z, -0.05 - 0.25 * this.charge))
    B.tail2!.quaternion.setFromAxisAngle(X, wag)
    B.tail3?.quaternion.setFromAxisAngle(X, wag * 1.3)

    this.plantFeet(t, dt, win, cheer, amp)

    // Regard et lumière
    this.blink -= dt
    if (this.blink < 0) this.blink = 1.8 + Math.random() * 3.4
    const blinking = this.blink < 0.12 || this.wince > 0 ? 1 : 0
    const eu = this.eyeMat.uniforms
    this.lid = damp(this.lid, Math.max(blinking, 0.20 + 0.10 * pw + 0.30 * lose - 0.12 * win + 0.12 * this.guard + 0.10 * hope - 0.24 * this.wide), blinking ? 40 : 18, dt)
    eu.uLid!.value = this.lid
    eu.uFrown!.value = damp(eu.uFrown!.value, 0.45 * pw + 0.55 * this.guard - 0.35 * lose + 0.40 * hope - 0.45 * fear, 12, dt)
    eu.uWide!.value = this.wide
    eu.uSmile!.value = this.smile = damp(this.smile, win, 6, dt)
    eu.uDaze!.value = this.daze
    eu.uGlow!.value = 0.35 + 1.6 * this.charge
    this.u.uCharge.value = Math.max(this.charge, win * 1.05)
    const pulse = p.echoArmed ? 0.75 + 0.25 * Math.sin(t * 15) : 1
    this.u.uGlow.value = damp(this.u.uGlow.value, (0.42 + this.charge * 0.8 + win * 0.6) * (1 - 0.8 * this.daze) * (1 - 0.6 * lose), 14, dt) * lerp(1, pulse, 0.5)
    this.u.uFlash.value = damp(this.u.uFlash.value, 0, 8, dt)

    this.root.updateMatrixWorld(true)
    this.anchor.setFromMatrixPosition(B.head!.matrixWorld)
    if (E) this.muzzle.setFromMatrixPosition(B.trunk4!.matrixWorld)
    else this.muzzle.setFromMatrixPosition(B.jaw!.matrixWorld)
  }

  private animateElephant(t: number, amp: number, lose: number) {
    const B = this.bones
    // Oreilles : 0 plaquées, 1 en éventail face au noyau
    const flare = this.ears.x
    for (const [s, k] of SIDES) {
      const flap = Math.sin(t * 2.3 + (k > 0 ? 0 : 0.7)) * 0.07 * amp + Math.sin(t * 31) * 0.02 * this.charge * amp
      const a = lerp(-0.62, 0.55, flare) + flap
      B['ear1' + s]!.quaternion.setFromAxisAngle(Y, k * a).multiply(q0.setFromAxisAngle(X, k * (0.10 * lose - 0.12 * this.charge)))
      B['ear2' + s]!.quaternion.setFromAxisAngle(Y, k * (a * 0.35 - this.ears.v * 0.045 + flap * 1.4))
    }
    // Trompe : 0 pend, 1 s'enroule vers le front, négatif = fouet vers l'avant
    const c = this.curl.x
    for (let i = 1; i <= 6; i++) {
      const f = i / 6
      const wave = Math.sin(t * 1.5 - i * 0.55) * 0.055 * amp * (0.3 + f)
      const up = c > 0 ? c * (0.34 + 0.26 * f) : c * (0.30 - 0.10 * f)
      const whip = clamp(-this.curl.v * 0.018, -0.35, 0.45) * f
      B['trunk' + i]!.quaternion.setFromAxisAngle(Z, up + wave + whip + (c < 0 ? 0.18 : 0)).multiply(q0.setFromAxisAngle(X, Math.sin(t * 1.1 - i * 0.6) * 0.05 * amp * f))
    }
  }

  private animateHippo(t: number, amp: number) {
    const B = this.bones
    const open = this.jaw.x
    // Fermée : on annule l'ouverture du modèle ; pleine charge : bâillement géant
    B.jaw!.quaternion.setFromAxisAngle(Z, JAW_REST - open * 1.02 - clamp(this.jaw.v * 0.004, -0.1, 0.1))
    for (const [s, k] of SIDES) {
      const flick = Math.max(0, Math.sin(t * 1.3 + k * 1.1) - 0.86) * 5 * Math.sin(t * 26) * amp
      B['ear1' + s]!.quaternion.setFromAxisAngle(X, k * (flick * 0.35 + (this.ears.x - 0.2) * -0.5)).multiply(q0.setFromAxisAngle(Z, (this.ears.x - 0.2) * 0.5))
    }
  }

  /** Cinématique inverse : les pieds restent au sol pendant que le corps travaille. */
  private plantFeet(t: number, dt: number, win: number, cheer: number, amp: number) {
    const body = this.bones.body!
    for (const l of this.legs) {
      const parName = l.front ? 'chest' : 'hips'
      const par = this.bones[parName]!
      l.lift.step(l.front ? win * (0.30 + 0.16 * cheer) : 0, dt)
      l.slide.step(l.front ? win * 0.22 : 0, dt)
      qPart.copy(qBody).multiply(par.quaternion)
      vPart.copy(this.rest[parName]!).sub(this.rest.body!).applyQuaternion(qBody).add(body.position)
      vHip.copy(l.hipIn).applyQuaternion(qPart).add(vPart)
      const paddle = l.front && win ? Math.sin(t * 9 + (l.foot0.z > 0 ? 0 : 2.4)) * 0.07 * win * amp : 0
      v0.copy(l.foot0)
      v0.x += l.slide.x + paddle
      v0.y += Math.max(l.lift.x, 0) + Math.abs(paddle)
      v1.copy(v0).sub(vHip)
      const reach = l.la + l.lb - 0.004
      const L = clamp(v1.length(), 0.25, reach)
      v1.normalize()
      v0.copy(vHip).addScaledVector(v1, L)
      const cosA = clamp((l.la * l.la + L * L - l.lb * l.lb) / (2 * l.la * L), -1, 1)
      const sinA = Math.sqrt(1 - cosA * cosA)
      v2.copy(l.pole).addScaledVector(v1, -l.pole.dot(v1)).normalize()
      v3.copy(vHip).addScaledVector(v1, l.la * cosA).addScaledVector(v2, l.la * sinA)
      v1.copy(v3).sub(vHip).normalize()
      q1.setFromUnitVectors(l.a, v1)
      v1.copy(v0).sub(v3).normalize()
      q2.setFromUnitVectors(l.b, v1)
      l.up.quaternion.copy(q0.copy(qPart).invert()).multiply(q1)
      l.low.quaternion.copy(q0.copy(q1).invert()).multiply(q2)
      l.foot.quaternion.copy(q0.copy(q2).invert())
    }
  }

  dispose() {
    this.mesh.geometry.dispose()
    this.mesh.skeleton.dispose()
    for (const t of [this.mat.map, this.mat.normalMap, this.mat.roughnessMap, this.mat.emissiveMap]) t?.dispose()
    this.mat.dispose()
    this.eyes[0]?.geometry.dispose()
    this.eyeMat.dispose()
    this.root.removeFromParent()
  }
}
