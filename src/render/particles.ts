import { Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial } from 'three'
import { SEEN, type Shared } from './shared'

/** Poussière, étincelle, éclat, goutte, pétale. */
export type Kind = 'dust' | 'spark' | 'chip' | 'drop' | 'petal'
const KIND: Record<Kind, number> = { dust: 0, spark: 1, chip: 2, drop: 3, petal: 4 }

export interface Burst {
  kind: Kind
  n: number
  x: number
  y: number
  z: number
  /** Étendue de la zone d'émission. */
  sx?: number
  sy?: number
  sz?: number
  vx?: number
  vy?: number
  vz?: number
  /** Dispersion de vitesse. */
  jitter?: number
  size?: number
  life?: number
  color: Color
}

const MAX = 640

/** Particules sans calcul par image : la trajectoire est évaluée par le GPU depuis l'instant de naissance. */
export class Particles {
  readonly mesh: Mesh
  /** Part des particules réellement émises (qualité, mouvement réduit). */
  budget = 1
  private geo = new InstancedBufferGeometry()
  private a = new InstancedBufferAttribute(new Float32Array(MAX * 4), 4)
  private b = new InstancedBufferAttribute(new Float32Array(MAX * 4), 4)
  private c = new InstancedBufferAttribute(new Float32Array(MAX * 4), 4)
  private next = 0
  private seed = 1
  private lastDeath = 0
  /** Tampon vidé pendant que rien n'était à l'écran : le prochain envoi doit être complet. */
  private stale = false

  constructor(private shared: Shared) {
    const q = new PlaneGeometry(1, 1)
    this.geo.index = q.index
    this.geo.setAttribute('position', q.attributes.position!)
    for (const [n, at] of [['aPos', this.a], ['aVel', this.b], ['aCol', this.c]] as const) {
      at.setUsage(DynamicDrawUsage)
      this.geo.setAttribute(n, at)
    }
    this.geo.instanceCount = MAX
    for (let i = 0; i < MAX; i++) this.a.setW(i, -99)
    const m = new ShaderMaterial({
      uniforms: { uTime: shared.uTime, uDepth: shared.uDepth, uPx: shared.uPx }, transparent: true, depthTest: false, depthWrite: false, premultipliedAlpha: true,
      vertexShader: /* glsl */ `attribute vec4 aPos, aVel, aCol; uniform float uTime; varying vec2 q; varying vec4 vC; varying float vK, vA, vS;
        void main() {
          float kind = floor(aCol.w * .1), size = fract(aCol.w * .1); float life = aVel.w, t = uTime - aPos.w;
          float f = t / life; q = position.xy * 2.; vK = kind; vS = fract(aPos.w * 7.13 + aPos.x * 3.7);
          if (t < 0. || f >= 1.) { gl_Position = vec4(2., 2., 2., 1.); return; }
          float drag = kind < .5 ? 2.6 : kind < 1.5 ? 3.4 : kind > 3.5 ? 1.9 : .7;
          float grav = kind < .5 ? -.25 : kind < 1.5 ? 1.2 : kind > 3.5 ? 1.0 : 9.0;
          vec3 p = aPos.xyz + aVel.xyz * (1. - exp(-drag * t)) / drag; p.y -= .5 * grav * t * t;
          if (kind > 3.5) p += vec3(sin(t * 3. + vS * 20.), 0., cos(t * 2.4 + vS * 31.)) * .22 * min(t, 1.);
          if (kind > 1.5 && kind < 3.5) p.y = max(p.y, -.05);
          vec3 vel = aVel.xyz * exp(-drag * t) - vec3(0., grav * t, 0.);
          vec4 c = viewMatrix * vec4(p, 1.); vec2 o = position.xy * size;
          if (kind > .5 && kind < 1.5 || kind > 2.5 && kind < 3.5) { vec2 d = (viewMatrix * vec4(vel, 0.)).xy; float l = length(d) + 1e-4; d /= l; o = d * position.y * size * (1. + l * (kind < 2. ? .55 : .16)) + vec2(-d.y, d.x) * position.x * size * (kind < 2. ? .28 : .7); }
          else { float r = vS * 6.28 + t * (kind < .5 ? .5 : 6. * (vS - .3)); if (kind < .5) o *= .6 + 1.7 * (1. - exp(-t * 3.)); mat2 R = mat2(cos(r), sin(r), -sin(r), cos(r)); o = R * o; if (kind > 1.5) o.y *= .35 + .65 * abs(cos(t * (5. + 6. * vS) + vS * 9.)); }
          c.xy += o; gl_Position = projectionMatrix * c;
          vA = kind < .5 ? smoothstep(0., .08, f) * pow(1. - f, 1.5) * .55 : 1. - smoothstep(.55, 1., f); vC = vec4(aCol.rgb, 1.);
        }`,
      fragmentShader: /* glsl */ `varying vec2 q; varying vec4 vC; varying float vK, vA, vS; ${SEEN}
        void main() {
          float r = length(q), a; vec3 c = vC.rgb; float add = 0.;
          if (vK < .5) { a = smoothstep(1., .1, r + .22 * sin(atan(q.y, q.x) * 3. + vS * 20.)); c *= .85 + .35 * q.y; }
          else if (vK < 1.5) { a = smoothstep(1., 0., abs(q.x)) * smoothstep(1., .3, abs(q.y)); c = c * 2.6 + .5; add = 1.; }
          else if (vK < 2.5) { vec2 h = abs(q); a = step(max(h.x, h.x * .5 + h.y * .866), .85); c *= .7 + .5 * step(0., q.x + q.y); }
          else if (vK < 3.5) { a = smoothstep(1., .75, r); c = mix(c, vec3(1.3), smoothstep(.45, .1, length(q - vec2(.2, .3)))) * 1.15; }
          else { a = smoothstep(.98, .88, length(q * vec2(1.5, 1.)) + .25 * q.y * q.y); c *= .75 + .4 * step(q.x, 0.); }
          a *= vA * seen(vK < .5 ? .45 : .06); if (a < .004) discard;
          gl_FragColor = vec4(c * a, a * (1. - add));
        }`,
    })
    this.mesh = new Mesh(this.geo, m)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 9
  }

  private rnd() {
    this.seed = (this.seed * 16807) % 2147483647
    return this.seed / 2147483647
  }

  emit(p: Burst) {
    const n = Math.round(p.n * this.budget)
    if (n <= 0) return
    const j = p.jitter ?? 1, life = p.life ?? 0.8, size = p.size ?? 0.2
    const now = this.shared.uTime.value
    const from = this.next
    for (let k = 0; k < n; k++) {
      const i = this.next
      this.next = (this.next + 1) % MAX
      const l = life * (0.65 + 0.7 * this.rnd())
      this.a.setXYZW(i, p.x + (this.rnd() - 0.5) * (p.sx ?? 0.2), p.y + (this.rnd() - 0.5) * (p.sy ?? 0.1), p.z + (this.rnd() - 0.5) * (p.sz ?? 0.2), now + this.rnd() * 0.05)
      this.b.setXYZW(i, (p.vx ?? 0) + (this.rnd() - 0.5) * j * 2, (p.vy ?? 0) + (this.rnd() - 0.3) * j, (p.vz ?? 0) + (this.rnd() - 0.5) * j * 2, l)
      const v = 0.82 + 0.36 * this.rnd()
      // Type et taille partagent un flottant : dizaine = type, reste = taille (< 1 m)
      this.c.setXYZW(i, p.color.r * v, p.color.g * v, p.color.b * v, KIND[p.kind] * 10 + Math.min(size * (0.7 + 0.6 * this.rnd()), 0.99) * 10 * 0.999)
      this.lastDeath = Math.max(this.lastDeath, now + l + 0.06)
    }
    const wrap = from + n > MAX
    for (const at of [this.a, this.b, this.c]) {
      if (wrap || this.stale) at.addUpdateRange(0, MAX * 4)
      else at.addUpdateRange(from * 4, n * 4)
      at.needsUpdate = true
    }
  }

  /** Plus une seule particule en vol : toutes naissent dans un passé lointain. */
  clear() {
    for (let i = 0; i < MAX; i++) this.a.setW(i, -1e4)
    this.stale = true
    this.lastDeath = 0
  }

  update() {
    this.mesh.visible = this.shared.uTime.value < this.lastDeath
  }

  /** À appeler après l'envoi au GPU. */
  flushed() {
    if (this.mesh.visible) this.stale = false
    this.a.clearUpdateRanges()
    this.b.clearUpdateRanges()
    this.c.clearUpdateRanges()
  }

  dispose() {
    this.geo.dispose()
    ;(this.mesh.material as ShaderMaterial).dispose()
    this.mesh.removeFromParent()
  }
}
