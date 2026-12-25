import { AdditiveBlending, Color, DoubleSide, Group, Mesh, ShaderMaterial, SphereGeometry } from 'three'
import type { GameEvent, PlayerId, PlayerState } from '@/contracts'
import { CHAMPION_X, TEAM } from './layout'
import { SEEN, type Shared } from './shared'
import { damp } from './util'

/** Parade : un rempart de dalles côté Terre, une lame d'eau côté Eau. Visible exactement pendant la fenêtre active. */
export class Shield {
  readonly root = new Group()
  private mesh: Mesh
  private open = 0
  private hit = 0
  private u

  constructor(readonly id: PlayerId, shared: Shared) {
    this.u = { uTime: shared.uTime, uDepth: shared.uDepth, uPx: shared.uPx, uCol: { value: new Color(TEAM[id]) }, uOpen: { value: 0 }, uHit: { value: 0 }, uKind: { value: id } }
    const g = new SphereGeometry(2.0, 40, 22, Math.PI * 0.5 - 0.98, 1.96, 0.42, 1.38)
    g.rotateY(id === 0 ? Math.PI / 2 : -Math.PI / 2)
    this.mesh = new Mesh(g, new ShaderMaterial({
      uniforms: this.u, transparent: true, depthTest: false, depthWrite: false, side: DoubleSide, blending: AdditiveBlending,
      vertexShader: /* glsl */ `varying vec2 vU; varying vec3 vN, vV; uniform float uOpen, uTime, uKind, uHit;
        void main() { vU = uv; vec3 p = position * (.82 + .18 * uOpen + uHit * .10);
          p += normal * uKind * sin(uv.y * 26. - uTime * 16.) * .03;
          vec4 w = modelMatrix * vec4(p, 1.); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `varying vec2 vU; varying vec3 vN, vV; uniform vec3 uCol; uniform float uOpen, uHit, uTime, uKind; ${SEEN}
        float hexd(vec2 p) { p = abs(p); return max(p.x, p.x * .5 + p.y * .866); }
        void main() {
          vec2 e = min(vU, 1. - vU); float rim = 1. - smoothstep(.0, .055, min(e.x * 1.9, e.y));
          float nv = abs(dot(normalize(vN), vV));
          vec2 s = vec2(9., 9.6); vec2 g = vU * s; const vec2 k = vec2(1., 1.732);
          vec2 a = mod(g, k) - k * .5, b = mod(g - k * .5, k) - k * .5; vec2 h = dot(a, a) < dot(b, b) ? a : b;
          float hx = hexd(h); float hexl = smoothstep(.40, .48, hx) + .25 * smoothstep(.5, .1, hx);
          float wav = pow(.5 + .5 * sin(vU.y * 44. + sin(vU.x * 15. + uTime * 5.) * 1.7 - uTime * 20.), 3.);
          float pat = mix(hexl, wav, uKind);
          float reveal = smoothstep(0., .25, uOpen * 1.25 - abs(vU.x - .5) * 1.1 - abs(vU.y - .5) * .5 + .12);
          float k2 = (pat * .55 + rim * 1.5 + pow(1. - nv, 2.) * .7 + .10) * reveal;
          vec3 c = mix(uCol, vec3(1., .95, .82), rim * .55 + uHit) * k2 * (uOpen * 1.15 + uHit * 2.6);
          gl_FragColor = vec4(c * seen(.12), 1.);
        }`,
    }))
    this.mesh.renderOrder = 8
    this.mesh.visible = false
    this.root.position.set((id === 0 ? -1 : 1) * (CHAMPION_X - 0.35), 1.15, 0.1)
    this.root.add(this.mesh)
  }

  onEvent(e: GameEvent) {
    if ((e.type === 'echo-reversed' || e.type === 'echo-dissipated') && e.player === this.id) this.hit = 1
  }

  reset() {
    this.open = this.hit = 0
  }

  update(p: PlayerState, dt: number) {
    const on = p.phase === 'parrying'
    this.open = damp(this.open, on ? 1 : 0, on ? 34 : 16, dt)
    this.hit = damp(this.hit, 0, 5.5, dt)
    this.u.uOpen.value = this.open
    this.u.uHit.value = this.hit
    this.mesh.visible = this.open > 0.02 || this.hit > 0.02
  }

  dispose() {
    this.mesh.geometry.dispose()
    ;(this.mesh.material as ShaderMaterial).dispose()
    this.root.removeFromParent()
  }
}
