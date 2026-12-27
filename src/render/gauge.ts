import { Color, Mesh, PlaneGeometry, ShaderMaterial, type Vector3 } from 'three'
import type { GameEvent, PlayerId, PlayerState } from '@/contracts'
import { defaultConfig } from '@/contracts/config'
import { Kept } from './cue'
import { TEAM } from './layout'
import type { Shared } from './shared'
import { damp } from './util'

const { lightMs, echoMs, overloadMs } = defaultConfig.charge

/** Jauge au-dessus du champion : rail gradué, zone d'écho en double trait, butoir de surcharge hachuré. Après une feinte, la charge gardée s'amincit jusqu'à disparaître. */
export class Gauge {
  readonly mesh: Mesh
  private alpha = 0
  private ms = 0
  private shake = 0
  private kept: Kept
  private u

  constructor(readonly id: PlayerId, shared: Shared) {
    this.kept = new Kept(id)
    this.u = {
      uTime: shared.uTime, uCol: { value: new Color(TEAM[id]) }, uT: { value: 0 }, uAlpha: { value: 0 }, uFlip: { value: id === 0 ? 1 : -1 },
      uMode: { value: 0 }, uLeft: { value: 1 }, uSize: { value: 1 }, uShake: { value: 0 },
    }
    this.mesh = new Mesh(
      new PlaneGeometry(3.0, 1.0),
      new ShaderMaterial({
        uniforms: this.u, transparent: true, depthTest: false, depthWrite: false,
        vertexShader: /* glsl */ `varying vec2 q; uniform float uSize, uShake, uTime, uFlip; void main() { q = vec2(position.x * uFlip, position.y); vec4 c = modelViewMatrix * vec4(0., 0., 0., 1.); c.xy += (position.xy + vec2(sin(uTime * 90.), cos(uTime * 77.)) * uShake * .035) * uSize; gl_Position = projectionMatrix * c; }`,
        fragmentShader: /* glsl */ `varying vec2 q; uniform vec3 uCol; uniform float uT, uAlpha, uTime, uMode, uLeft;
          float px;
          float bx(vec2 p, vec2 b) { vec2 d = abs(p) - b; return max(d.x, d.y); }
          float fill(float d) { return 1. - smoothstep(-px, px, d); }
          void main() {
            px = fwidth(q.y) * .8;
            float L = 1.28, x = (q.x + L) / (2. * L);
            float eT = ${(echoMs / overloadMs).toFixed(4)}, lT = ${(lightMs / overloadMs).toFixed(4)};
            float body = bx(q, vec2(L, .15));
            float frame = fill(body - .075);
            vec3 c = vec3(.02, .035, .04); float a = frame;
            float outline = max(0., fill(body - .045) - fill(body - .013));
            c = mix(c, vec3(.94, .90, .80), outline);
            float inside = fill(body);
            c = mix(c, vec3(.13, .17, .18), inside);
            float on = step(x, uT) * inside;
            vec3 hot = mix(uCol * .95, vec3(1.5, 1.35, 1.0), smoothstep(eT, 1., uT) * .75);
            float stun = step(.5, uMode) * step(uMode, 1.5);
            if (uMode > 1.5) { // Charge gardee : en tirets, elle s'amincit
              float keep = step(x, uT) * fill(bx(q, vec2(L, .13 * uLeft))) * step(.32, fract(x * 20.));
              c = mix(c, uCol * .75 + vec3(.32, .30, .24), keep);
            } else if (stun > .5) { // Etourdi : le rail se vide, trame brisee
              float bars = step(.5, fract(x * 14. - uTime * 1.2 + q.y * 2.));
              c = mix(c, mix(vec3(.75, .72, .66), vec3(.25), bars), on);
            } else {
              float seg = 1. - fill(abs(fract(x * 10. + .5) - .5) * .256 - .012) * .55 * step(x, eT);
              c = mix(c, mix(uCol * 1.1, vec3(1., .91, .72), .20) * seg, on * step(x, eT));
              // Zone d'echo : deux traits paralleles
              float twin = fill(abs(abs(q.y) - .066) - .036);
              c = mix(c, vec3(.36, .37, .35), inside * step(eT, x) * twin * .8);
              c = mix(c, hot, on * step(eT, x) * twin);
              float hz = step(.5, fract(q.x * 7. + q.y * 5.)) * step(.94, x) * inside;
              c = mix(c, vec3(.95, .85, .62), hz * .95);
            }
            float tick = fill(abs(q.x - (eT * 2. - 1.) * L) - .020) * fill(abs(q.y) - .235);
            float tl = fill(abs(q.x - (lT * 2. - 1.) * L) - .012) * fill(abs(q.y) - .165);
            c = mix(c, vec3(1.0, .95, .84), max(tick, tl * .8) * (1. - stun)); a = max(a, max(tick, tl) * (1. - stun));
            // Signe de l'echo : deux anneaux, au-dessus du seuil
            vec2 e = q - vec2((eT * 2. - 1.) * L, .345); float er = length(e);
            float sign = max(fill(abs(er - .105) - .020), fill(er - .042));
            float armed = step(eT, uT) * (1. - step(.5, uMode));
            sign = max(sign, armed * fill(abs(er - .105 - .16 * fract(uTime * 2.4)) - .012) * (1. - fract(uTime * 2.4)));
            float sb = fill(er - .165);
            if (uMode < .5) { c = mix(c, vec3(.03, .045, .05), sb * (1. - a)); a = max(a, sb * .7); c = mix(c, mix(vec3(.85, .82, .74), vec3(1.7, 1.55, 1.2), armed), sign); a = max(a, sign); }
            float cur = fill(abs(q.x - (uT * 2. - 1.) * L) - .022) * fill(abs(q.y) - .19) * step(.001, uT);
            c = mix(c, vec3(1.9, 1.8, 1.55), cur); a = max(a, cur);
            a *= uAlpha; gl_FragColor = vec4(c * a, a);
          }`,
      }),
    )
    ;(this.mesh.material as ShaderMaterial).premultipliedAlpha = true
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 14
    this.mesh.visible = false
  }

  onEvent(e: GameEvent) {
    this.kept.onEvent(e)
  }
  reset() {
    this.alpha = this.ms = this.shake = 0
    this.kept.clear()
  }

  /** `scale` compense les petits écrans : la jauge garde une taille lisible. */
  update(p: PlayerState, anchor: Vector3, dt: number, scale: number, calm: boolean) {
    const charging = p.phase === 'charging', stunned = p.phase === 'stunned'
    this.kept.update(p, dt)
    const keep = !charging && !stunned && this.kept.ms > 0
    const show = charging || stunned || keep
    this.alpha = damp(this.alpha, show ? 1 : 0, show ? 24 : 12, dt)
    if (charging) this.ms = p.phaseMs / overloadMs
    else if (stunned) this.ms = 1 - p.phaseMs / Math.max(p.phaseDurationMs, 1)
    else if (keep) this.ms = this.kept.level
    this.shake = charging && !calm ? Math.max(0, (p.phaseMs - echoMs) / (overloadMs - echoMs)) ** 2 : 0
    this.u.uT.value = this.ms
    this.u.uAlpha.value = this.alpha
    if (show) this.u.uMode.value = stunned ? 1 : keep ? 2 : 0
    this.u.uLeft.value = this.kept.time
    this.u.uSize.value = scale
    this.u.uShake.value = this.shake
    this.mesh.visible = this.alpha > 0.01
    this.mesh.position.set(anchor.x * 0.985, 3.52, 0.6)
  }

  dispose() {
    this.mesh.geometry.dispose()
    ;(this.mesh.material as ShaderMaterial).dispose()
    this.mesh.removeFromParent()
  }
}
