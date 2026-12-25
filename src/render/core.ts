import {
  AdditiveBlending, Color, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, PointLight,
  ShaderMaterial, Vector2, BufferAttribute, type BufferGeometry,
} from 'three'
import type { GameEvent, GameState } from '@/contracts'
import coreUrl from '@/art/models/core.glb?url'
import { loadModel } from './assets'
import { CORE_LIGHT, CORE_SCALE, CORE_Y, LANE, TEAM } from './layout'
import { SEEN, type Shared } from './shared'
import { clamp, damp, patch, Spring } from './util'

const GHOSTS = 6

/** Fuseau du cœur lumineux : même profil que les pales, en retrait. */
function spindle(a: number, b: number, rows = 26, sides = 28): BufferGeometry {
  const pts: Vector2[] = []
  for (let i = 0; i <= rows; i++) {
    const x = -1 + (2 * i) / rows
    pts.push(new Vector2(Math.max(b * Math.pow(1 - x * x, 0.72), 0.0001), x * a))
  }
  return new LatheGeometry(pts, sides).rotateZ(-Math.PI / 2)
}

/** Le noyau : pales noires autour d'une lumière blanche. Rien d'autre à l'écran n'est blanc. */
export class Core {
  readonly root = new Group()
  readonly light = new PointLight(CORE_LIGHT, 9, 6.5, 1.8)
  x = 0
  /** 0 en jeu, 1 au menu : le noyau monte entre les deux mots du titre. */
  lift = 0
  private shell!: Mesh
  private heart: Mesh
  private halo: Mesh
  private ghosts: InstancedMesh
  private fade: InstancedBufferAttribute
  private trail = new Float32Array(48)
  private head = 0
  private acc = 0
  private spin = 0
  private ring = 0
  private squash = new Spring(0, 230, 11)
  private bob = new Spring(0, 90, 9)
  private open = new Spring(0, 120, 12)
  private speed = 0
  private flash = 0
  private m4 = new Matrix4()
  private readonly u = {
    uSpin: { value: 0 }, uRing: { value: 0 }, uOpen: { value: 0 }, uDir: { value: 0 }, uFlash: { value: 0 }, uHot: { value: new Color(CORE_LIGHT) },
    uTint: { value: new Color(1, 1, 1) }, uFlow: { value: 0 },
  }

  constructor(private shared: Shared) {
    const u = { ...this.u, uTime: shared.uTime }
    const fx = { ...u, uDepth: shared.uDepth, uPx: shared.uPx }
    const hearts = new ShaderMaterial({
      uniforms: u,
      vertexShader: /* glsl */ `varying vec3 vP, vN, vV; void main() { vP = position; vec4 w = modelMatrix * vec4(position, 1.); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `varying vec3 vP, vN, vV; uniform vec3 uHot, uTint; uniform float uTime, uFlow, uFlash;
        void main() {
          float nv = max(dot(normalize(vN), vV), 0.);
          float a = atan(vP.z, vP.y);
          float streak = sin(a * 5. + vP.x * 9. - uFlow) * .5 + .5; streak *= sin(a * 3. - vP.x * 14. - uFlow * 1.7) * .5 + .5;
          vec3 c = mix(uHot * 2.1, vec3(3.4), pow(nv, 1.4)) * (.74 + .42 * streak);
          c = mix(c, c * uTint, .35) * (1. + uFlash * 1.6);
          gl_FragColor = vec4(c, 1.);
        }`,
    })
    this.heart = new Mesh(spindle(0.68, 0.36), hearts)
    this.root.add(this.heart)

    const halo = new ShaderMaterial({
      uniforms: fx, transparent: true, depthTest: false, depthWrite: false, blending: AdditiveBlending,
      vertexShader: /* glsl */ `varying vec2 vQ; void main() { vQ = uv * 2. - 1.; vec4 c = modelViewMatrix * vec4(0., 0., 0., 1.); c.xy += position.xy * vec2(5.4, 4.4); c.z += .2; gl_Position = projectionMatrix * c; }`,
      fragmentShader: /* glsl */ `varying vec2 vQ; uniform vec3 uHot, uTint; uniform float uFlash; ${SEEN}
        void main() { float r = length(vQ); float k = exp(-r * r * 9.) * .34 + exp(-r * r * 60.) * .5; k *= smoothstep(1., .6, r) * (1. + uFlash * 1.8) * seen(.9); gl_FragColor = vec4(uHot * mix(vec3(1.), uTint, .5) * k, 1.); }`,
    })
    this.halo = new Mesh(new PlaneGeometry(1, 1), halo)
    this.halo.frustumCulled = false
    this.halo.renderOrder = 6
    this.root.add(this.halo)

    // Traînée : copies fantômes du cœur, de plus en plus pâles
    this.fade = new InstancedBufferAttribute(new Float32Array(GHOSTS), 1).setUsage(DynamicDrawUsage)
    const gg = spindle(0.7, 0.4, 12, 14)
    gg.setAttribute('fade', this.fade)
    this.ghosts = new InstancedMesh(gg, new ShaderMaterial({
      uniforms: fx, transparent: true, depthTest: false, depthWrite: false, blending: AdditiveBlending,
      vertexShader: /* glsl */ `attribute float fade; varying float vF; varying vec3 vN, vV; void main() { vF = fade; vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); vN = normalize(normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `varying float vF; varying vec3 vN, vV; uniform vec3 uHot, uTint; ${SEEN} void main() { float nv = max(dot(normalize(vN), vV), 0.); gl_FragColor = vec4(uHot * mix(vec3(1.), uTint, .8) * vF * (.25 + .75 * pow(1. - nv, 1.6)) * seen(.1), 1.); }`,
    }), GHOSTS)
    this.ghosts.instanceMatrix.setUsage(DynamicDrawUsage)
    this.ghosts.frustumCulled = false
    this.ghosts.renderOrder = 5
    this.light.position.set(0, 0, 0.9)
    this.root.add(this.light)
    this.root.scale.setScalar(CORE_SCALE)
  }

  /** Halo additif : dessiné avec les effets. */
  get effects() {
    return [this.halo]
  }
  /** Objets posés dans la scène, hors du groupe mobile. */
  get loose() {
    return this.ghosts
  }

  async load() {
    const g = await loadModel(coreUrl)
    let src!: Mesh
    g.scene.traverse((o) => {
      if ((o as Mesh).isMesh) src = o as Mesh
    })
    const mat = new MeshStandardMaterial({ color: '#ffffff', metalness: 1, roughness: 1, envMapIntensity: 1.25, vertexColors: true })
    patch(mat, 'core', { ...this.u, uTime: this.shared.uTime }, (s) => {
      s.vertexShader = s.vertexShader
        .replace('#include <common>', /* glsl */ `#include <common>
          uniform float uSpin, uRing, uOpen; varying vec3 vK; varying vec3 vR; varying vec3 vOn;
          mat3 rx(float a) { float c = cos(a), s = sin(a); return mat3(1., 0., 0., 0., c, s, 0., -s, c); }
          mat3 tagRot(float t) { return rx(abs(t - .5) < .2 ? uRing : uSpin); }`)
        .replace('#include <beginnormal_vertex>', /* glsl */ `
          mat3 Rk = tagRot(color.b); vec3 objectNormal = Rk * normal;`)
        .replace('#include <begin_vertex>', /* glsl */ `
          vec3 lp = position; vec2 rad = normalize(lp.yz + 1e-4);
          float blade = 1. - step(.2, color.b);
          lp.yz += rad * uOpen * .10 * blade * (1. - pow(abs(lp.x) / .8, 2.));
          lp.x += sign(lp.x) * uOpen * .05 * step(.8, color.b);
          vec3 transformed = Rk * lp; vK = color.rgb; vR = Rk * vec3(0., rad); vOn = objectNormal;`)
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vK; varying vec3 vR; varying vec3 vOn; uniform vec3 uHot, uTint; uniform float uFlash, uDir;')
        .replace('#include <color_fragment>', `diffuseColor.rgb = mix(vec3(.012, .013, .016), vec3(.72, .50, .30), vK.g * .85) * mix(.4, 1., vK.r);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.26, .40, vK.g);')
        .replace('#include <emissivemap_fragment>', /* glsl */ `
          float inner = max(-dot(normalize(vOn), normalize(vR)), 0.);
          float ringTag = 1. - step(.2, abs(vK.b - .5));
          totalEmissiveRadiance += uHot * mix(vec3(1.), uTint, .5) * (inner * 1.7 * (1. - ringTag) + ringTag * (.05 + inner * .75)) * (1. + uFlash);`)
    })
    // GLTFLoader pose la couleur sur 4 composantes : seul rgb est utilisé
    this.shell = new Mesh(src.geometry, mat)
    this.shell.position.copy(src.position)
    this.shell.scale.copy(src.scale)
    // Les transformations du shader supposent des mètres : on fige la déquantification dans la géométrie
    this.shell.updateMatrix()
    const pos = src.geometry.attributes.position!
    const flat = new Float32Array(pos.count * 3)
    for (let i = 0; i < pos.count; i++) {
      flat[i * 3] = pos.getX(i) * src.scale.x + src.position.x
      flat[i * 3 + 1] = pos.getY(i) * src.scale.y + src.position.y
      flat[i * 3 + 2] = pos.getZ(i) * src.scale.z + src.position.z
    }

    this.shell.geometry.setAttribute('position', new BufferAttribute(flat, 3))
    this.shell.position.set(0, 0, 0)
    this.shell.scale.setScalar(1)
    this.shell.castShadow = true
    this.shell.frustumCulled = false
    this.root.add(this.shell)
    return this
  }

  onEvent(e: GameEvent) {
    if (e.type === 'push') {
      this.hit(e.power)
      this.tint(e.player)
    } else if (e.type === 'echo-fired') {
      this.hit(0.55)
      this.tint(e.dir > 0 ? 0 : 1)
    } else if (e.type === 'echo-reversed') {
      this.flash = 1.2
      this.squash.kick(-5)
    } else if (e.type === 'round-over') this.flash = 1.6
    else if (e.type === 'round-start') {
      this.flash = 1
      this.bob.kick(1.4)
    }
  }
  reset() {
    this.squash.set(0)
    this.bob.set(0)
    this.open.set(0.12)
    this.speed = this.flash = 0
    this.trail.fill(0)
    this.u.uTint.value.set(1, 1, 1)
  }
  private hit(p: number) {
    this.flash = Math.max(this.flash, 0.4 + p)
    this.squash.kick(4 + 9 * p)
    this.open.kick(3 + 5 * p)
    this.bob.kick(0.6 * p)
  }
  private tint(p: 0 | 1) {
    this.u.uTint.value.set(TEAM[p])
  }

  update(s: GameState, position: number, velocity: number, dt: number, calm: boolean, warm: number) {
    const t = this.shared.uTime.value
    this.x = position * LANE
    this.speed = damp(this.speed, velocity, 18, dt)
    const sp = Math.abs(this.speed)
    this.squash.step(0, dt)
    this.open.step(clamp(0.12 + sp * 0.5 + (s.echo ? 0.25 : 0)), dt)
    this.bob.step(0, dt)
    this.flash = damp(this.flash, 0, 7, dt)
    const y = CORE_Y + this.lift * 1.75 + (calm ? 0 : Math.sin(t * 1.6) * 0.045) + this.bob.x * 0.25
    this.root.position.set(this.x, y, 0)
    // L'hélice avance dans le sens de la poussée ; au repos elle dérive lentement
    this.spin -= (this.speed * 9 + (calm ? 0 : 0.35)) * dt
    this.ring += (0.25 + sp * 1.2) * dt
    const q = clamp(this.squash.x, -0.28, 0.34)
    const stretch = 1 + q + clamp(sp * 0.10, 0, 0.16)
    this.root.scale.set(CORE_SCALE * stretch, (CORE_SCALE / Math.sqrt(stretch)) * 1, CORE_SCALE / Math.sqrt(stretch))
    this.u.uSpin.value = this.spin
    this.u.uRing.value = this.ring
    this.u.uOpen.value = clamp(this.open.x, 0, 1.4)
    this.u.uFlash.value = this.flash
    this.u.uFlow.value += (0.8 + this.speed * 12) * dt
    const target = this.u.uTint.value
    if (sp < 0.05) target.lerp(WHITE, 1 - Math.exp(-2 * dt))
    this.light.intensity = (7 + this.flash * 16 + warm * 3) * 1
    this.shared.uCore.value.set(this.x, y, 0, 1 + this.flash * 0.8)

    // Traînée : positions récentes, une toutes les 28 ms
    this.acc += dt
    while (this.acc > 0.028) {
      this.acc -= 0.028
      this.head = (this.head + 1) % this.trail.length
      this.trail[this.head] = this.x
    }
    for (let i = 0; i < GHOSTS; i++) {
      const gx = this.trail[(this.head - (i + 1) * 2 + this.trail.length * 2) % this.trail.length]!
      const k = 1 - i / GHOSTS
      this.ghosts.setMatrixAt(i, this.m4.makeScale(0.96 - i * 0.05, 0.96 - i * 0.07, 0.96 - i * 0.07).setPosition(gx, y, 0))
      this.fade.setX(i, clamp((sp - 0.10) * 0.9) * k * k * 0.75)
    }
    this.ghosts.visible = sp > 0.1
    this.ghosts.instanceMatrix.needsUpdate = true
    this.fade.needsUpdate = true
  }

  dispose() {
    for (const m of [this.shell, this.heart, this.halo, this.ghosts]) {
      m?.geometry.dispose()
      ;(m?.material as ShaderMaterial | undefined)?.dispose()
    }
    this.ghosts.dispose()
    this.light.dispose()
    this.root.removeFromParent()
    this.ghosts.removeFromParent()
  }
}
const WHITE = new Color(1, 1, 1)
