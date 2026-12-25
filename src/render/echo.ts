import { Color, Mesh, PlaneGeometry, ShaderMaterial, type CanvasTexture } from 'three'
import type { EchoState, GameEvent } from '@/contracts'
import { defaultConfig } from '@/contracts/config'
import { PRESS_MS } from './cue'
import { DIGIT_W } from './digits'
import { LANE, TEAM } from './layout'
import type { Shared } from './shared'
import { damp } from './util'

const SIZE = 6.4
/** Rayon où l'anneau rejoint le noyau : la poussée part. */
const LAND = 0.98
/** Vitesse de fermeture (m par seconde restante). */
const CLOSING = 0.95

/**
 * L'écho : un anneau fantôme en tirets se referme sur le noyau. Quand il le touche, la poussée part.
 * Trois lectures sans couleur : taille de l'anneau (quand), chevrons (où), contour pointillé (jusqu'où).
 */
export class EchoRing {
  readonly mesh: Mesh
  private alpha = 0
  private flip = 0
  private burst = 0
  private u

  constructor(shared: Shared, digits: CanvasTexture) {
    this.u = {
      uTime: shared.uTime,
      uDigits: { value: digits },
      uCol: { value: new Color() },
      uDir: { value: 1 },
      uRem: { value: 1.5 },
      uTotal: { value: 1.5 },
      uAlpha: { value: 0 },
      uParry: { value: 0 },
      uFlip: { value: 0 },
      uBurst: { value: 0 },
      uShift: { value: defaultConfig.echo.ratio * defaultConfig.charge.fullTravel * LANE },
    }
    this.mesh = new Mesh(
      new PlaneGeometry(SIZE, SIZE),
      new ShaderMaterial({
        uniforms: this.u, transparent: true, depthTest: false, depthWrite: false,
        vertexShader: /* glsl */ `varying vec2 q; void main() { q = position.xy; vec4 c = modelViewMatrix * vec4(0., 0., 0., 1.); c.xy += position.xy; gl_Position = projectionMatrix * c; }`,
        fragmentShader: /* glsl */ `varying vec2 q; uniform sampler2D uDigits; uniform vec3 uCol;
          uniform float uTime, uDir, uRem, uTotal, uAlpha, uParry, uFlip, uBurst, uShift;
          float px; float ln(float d, float w) { return 1. - smoothstep(w - px, w + px, abs(d)); }
          float glyph(vec2 p, float i) { if (abs(p.x) > .5 || abs(p.y) > .62) return 0.; return texture2D(uDigits, vec2((46. / 1024.) + i * ${DIGIT_W.toFixed(5)} + p.x * ${(DIGIT_W * 0.98).toFixed(5)}, .5 + p.y * .76)).a; }
          void main() {
            px = fwidth(q.x) * .9;
            float r = length(q), a = atan(q.y, q.x);
            float R = ${LAND.toFixed(2)} + uRem * ${CLOSING.toFixed(2)};
            float turn = a / 6.28318 * 20. - uTime * 1.1 * uDir + uFlip * 6.;
            float dash = smoothstep(.02, .10, abs(fract(turn) - .5) - .14 * (1. - uParry));
            float w = mix(.036, .070, uParry);
            float ring = ln(r - R, w) * mix(dash, 1., uParry);
            float twin = ln(r - R - .16, .014) * .55 * (1. - uParry);
            float land = ln(r - ${LAND.toFixed(2)}, .016);
            // Secteur restant sur l'anneau d'arrivee
            float sweep = step(fract(.25 - a / 6.28318), uRem / uTotal);
            float arc = ln(r - ${LAND.toFixed(2)}, .042) * sweep;
            // Chevrons vers la destination
            float x = q.x * uDir, chev = 0.;
            for (int i = 0; i < 3; i++) {
              float c = 1.36 + float(i) * .30;
              float on = .45 + .55 * smoothstep(.5, 0., abs(fract(uTime * 1.5 - float(i) * .22) - .5));
              chev = max(chev, ln(x - c + abs(q.y) * .85, .062) * step(abs(q.y), .27) * on);
            }
            // Contour du noyau la ou l'echo l'enverrait
            vec2 g = vec2(q.x - uShift * uDir, q.y); float gx = clamp(abs(g.x) / .80, 0., 1.);
            float prof = abs(g.y) - .52 * pow(1. - gx * gx, .72);
            float ghost = ln(prof * .8, .020) * step(abs(g.x), .80) * step(.45, fract(g.x * 5. - uTime * 1.6 * uDir)) * step(.0, x - uShift * .35);
            // Compte a rebours en secondes, au-dessus
            vec2 d = (q - vec2(0., ${(LAND + 0.44).toFixed(2)})) / vec2(.27, .36);
            float v = max(uRem, 0.) + .0499, i0 = floor(v), d1 = floor(fract(v) * 10.);
            float num = max(max(glyph(d + vec2(.80, 0.), i0), glyph(d + vec2(.12, 0.), 10.)), glyph(d - vec2(.62, 0.), d1));
            // L'anneau s'efface derriere les chiffres quand il les croise
            float box = 1. - smoothstep(.0, .22, max(abs(d.x) * .52 - .50, abs(d.y) - .52));
            float line = max(max(max(ring, twin) * (1. - box), max(land * .7, arc)), max(chev, ghost * .85));
            line = max(line, num);
            // Lisere sombre : lisible aussi sur un ciel clair
            float soft = max(max((1. - smoothstep(0., .10, abs(r - R) - w)) * (1. - box), (1. - smoothstep(0., .09, abs(r - ${LAND.toFixed(2)}) - .04))) * .55, 0.);
            soft = max(soft, (1. - smoothstep(.0, .55, max(abs(d.x) * .52 - .52, abs(d.y) - .50))) * .62);
            soft = max(soft, (1. - smoothstep(.0, .14, max(abs(q.y) - .24, abs(x - 1.55) - .42))) * .42);
            vec3 col = mix(uCol * 1.25, vec3(1.7, 1.62, 1.4), max(uParry * ring, num) * .85 + arc * .4);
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
    this.alpha = this.flip = this.burst = this.u.uParry.value = this.u.uRem.value = 0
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
      u.uRem.value = e.remainingMs / 1000
      u.uTotal.value = e.totalMs / 1000
      u.uParry.value = damp(u.uParry.value, e.remainingMs <= PRESS_MS ? 1 : 0, 30, dt)
      u.uShift.value = e.power * defaultConfig.charge.fullTravel * LANE
    } else u.uRem.value = Math.max(0, u.uRem.value - dt)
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
