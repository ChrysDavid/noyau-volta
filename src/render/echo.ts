import { Color, Mesh, PlaneGeometry, ShaderMaterial } from 'three'
import type { EchoState, GameEvent } from '@/contracts'
import { defaultConfig } from '@/contracts/config'
import { LANE, TEAM } from './layout'
import type { Shared } from './shared'
import { damp } from './util'

const SIZE = 6.4
/** Rayon de l'impact autour du noyau. */
const LAND = 0.98

/**
 * Le noyau montre uniquement la direction et le déplacement prévu par l'écho. Le repère temporel unique est porté par le champion menacé (Signal.vue).
 */
export class EchoRing {
  readonly mesh: Mesh
  private alpha = 0
  private flip = 0
  private burst = 0
  private u

  constructor(shared: Shared) {
    this.u = {
      uTime: shared.uTime,
      uCol: { value: new Color() },
      uDir: { value: 1 },
      uAlpha: { value: 0 },
      uFlip: { value: 0 },
      uBurst: { value: 0 },
      uShift: { value: defaultConfig.echo.ratio * defaultConfig.charge.fullTravel * LANE },
    }
    this.mesh = new Mesh(
      new PlaneGeometry(SIZE, SIZE),
      new ShaderMaterial({
        uniforms: this.u, transparent: true, depthTest: false, depthWrite: false,
        vertexShader: /* glsl */ `varying vec2 q; void main() { q = position.xy; vec4 c = modelViewMatrix * vec4(0., 0., 0., 1.); c.xy += position.xy; gl_Position = projectionMatrix * c; }`,
        fragmentShader: /* glsl */ `varying vec2 q; uniform vec3 uCol;
          uniform float uTime, uDir, uAlpha, uFlip, uBurst, uShift;
          float px; float ln(float d, float w) { return 1. - smoothstep(w - px, w + px, abs(d)); }
          void main() {
            px = fwidth(q.x) * .9;
            float r = length(q);
            // Chevrons vers la destination
            float x = q.x * uDir, chev = 0.;
            for (int i = 0; i < 3; i++) {
              float c = 1.36 + float(i) * .30;
              float on = .45 + .55 * smoothstep(.5, 0., abs(fract(uTime * 1.5 - float(i) * .22 - uFlip) - .5));
              chev = max(chev, ln(x - c + abs(q.y) * .85, .062) * step(abs(q.y), .27) * on);
            }
            // Contour du noyau la ou l'echo l'enverrait
            vec2 g = vec2(q.x - uShift * uDir, q.y); float gx = clamp(abs(g.x) / .80, 0., 1.);
            float prof = abs(g.y) - .52 * pow(1. - gx * gx, .72);
            float ghost = ln(prof * .8, .020) * step(abs(g.x), .80) * step(.45, fract(g.x * 5. - uTime * 1.6 * uDir)) * step(.0, x - uShift * .35);
            float line = max(chev, ghost * .85);
            float soft = (1. - smoothstep(.0, .14, max(abs(q.y) - .24, abs(x - 1.55) - .42))) * .65;
            vec3 col = mix(uCol * 1.25, vec3(1.7, 1.62, 1.4), chev * .55);
            float fl = uBurst * ln(r - ${LAND.toFixed(2)} - (1. - uBurst) * 2.2, .10 * uBurst + .01);
            float al = max(line, soft * (1. - line)) * uAlpha;
            vec3 rgb = mix(vec3(.02, .03, .035), col, line) * al + uCol * 2.4 * fl;
            gl_FragColor = vec4(rgb, al + fl * .3);
          }`,
      }),
    )
    const m = this.mesh.material as ShaderMaterial
    m.premultipliedAlpha = true
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 12
    this.mesh.visible = false
  }

  onEvent(e: GameEvent) {
    if (e.type === 'echo-reversed') this.flip = 1
    if (e.type === 'echo-fired' || e.type === 'echo-dissipated') this.burst = 1
  }

  reset() {
    this.alpha = this.flip = this.burst = 0
  }

  update(e: EchoState | null, x: number, y: number, dt: number) {
    this.alpha = damp(this.alpha, e ? 1 : 0, e ? 16 : 14, dt)
    this.flip = damp(this.flip, 0, 6, dt)
    this.burst = damp(this.burst, 0, 5, dt)
    this.mesh.visible = this.alpha > 0.01 || this.burst > 0.02
    this.mesh.position.set(x, y, 0)
    const u = this.u
    if (e) {
      // Couleur du camp servi par la répétition : un écho renversé change de camp
      u.uCol.value.set(TEAM[e.dir > 0 ? 0 : 1])
      u.uDir.value = e.dir
      u.uShift.value = e.power * defaultConfig.charge.fullTravel * LANE
    }
    u.uAlpha.value = this.alpha
    u.uFlip.value = this.flip
    u.uBurst.value = this.burst
  }

  dispose() {
    this.mesh.geometry.dispose()
    ;(this.mesh.material as ShaderMaterial).dispose()
    this.mesh.removeFromParent()
  }
}
