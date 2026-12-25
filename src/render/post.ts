import {
  AddEquation, CustomBlending, DepthTexture, HalfFloatType, LinearFilter, Matrix4, Mesh, NearestFilter, NoBlending, OneFactor, OrthographicCamera, PlaneGeometry,
  RGBFormat, Scene, ShaderMaterial, UnsignedInt101111Type, Vector2, Vector3, Vector4, WebGLRenderTarget, type PerspectiveCamera, type TextureDataType, type Texture, type WebGLRenderer,
} from 'three'
import { LAYER } from './layout'
import type { Shared } from './shared'

const VS = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`

/** Filtre 13 points de Jimenez : réduction stable, sans scintillement. */
const DOWN = /* glsl */ `
varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uFirst;
vec3 s(vec2 o) { return texture2D(tSrc, vUv + o * uTexel).rgb; }
vec3 keep(vec3 c) { float l = max(c.r, max(c.g, c.b)); return c * smoothstep(.92, 1.9, l) ; }
void main() {
  vec3 a = s(vec2(-1., 1.)), b = s(vec2(1., 1.)), c = s(vec2(-1., -1.)), d = s(vec2(1., -1.)), e = s(vec2(0.));
  vec3 f = s(vec2(-2., 0.)), g = s(vec2(2., 0.)), h = s(vec2(0., 2.)), i = s(vec2(0., -2.));
  if (uFirst > .5) { a = keep(a); b = keep(b); c = keep(c); d = keep(d); e = keep(e); f = keep(f); g = keep(g); h = keep(h); i = keep(i); }
  vec3 o = (a + b + c + d) * .15 + e * .16 + (f + g + h + i) * .06;
  gl_FragColor = vec4(min(o, vec3(24.)), 1.);
}`
const UP = /* glsl */ `
varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uGain;
void main() {
  vec3 c = texture2D(tSrc, vUv).rgb * .25;
  c += (texture2D(tSrc, vUv + uTexel * vec2(1., 0.)).rgb + texture2D(tSrc, vUv - uTexel * vec2(1., 0.)).rgb
      + texture2D(tSrc, vUv + uTexel * vec2(0., 1.)).rgb + texture2D(tSrc, vUv - uTexel * vec2(0., 1.)).rgb) * .125;
  c += (texture2D(tSrc, vUv + uTexel).rgb + texture2D(tSrc, vUv - uTexel).rgb
      + texture2D(tSrc, vUv + uTexel * vec2(1., -1.)).rgb + texture2D(tSrc, vUv + uTexel * vec2(-1., 1.)).rgb) * .0625;
  gl_FragColor = vec4(c * uGain, 1.);
}`
const FINAL = /* glsl */ `
varying vec2 vUv; uniform sampler2D tSrc, tBloom; uniform float uBloom, uExposure, uFade, uTime, uSat;
uniform vec4 uPulse; uniform vec2 uAspect; uniform vec3 uLift, uGain; uniform vec4 uCurtain;
float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + vec2(1, 1)), f.x), f.y); }
// Courbe filmique douce : hautes lumieres comprimees par la luminance, teintes conservees
vec3 film(vec3 x) {
  float l = max(max(x.r, x.g), max(x.b, 1e-4));
  float k = l < .55 ? l : .55 + .45 * (1. - exp(-(l - .55) / .45 * .82));
  vec3 c = x * (k / l);
  return mix(c, vec3(k), smoothstep(1.1, 7., l) * .75);
}
void main() {
  vec2 uv = vUv;
  // Onde de choc : legere deformation autour du noyau
  if (uPulse.z > .001) {
    vec2 q = (vUv - uPulse.xy) * uAspect; float r = length(q);
    float w = exp(-pow((r - uPulse.w) * 11., 2.)) * uPulse.z;
    uv -= q / max(r, .02) / uAspect * w * .016;
  }
  vec3 c = texture2D(tSrc, uv).rgb;
#ifdef BLOOM
  c += texture2D(tBloom, uv).rgb * uBloom;
#endif
  c *= uExposure;
  vec2 v = (vUv - .5) * vec2(1., .86);
  c *= 1. - dot(v, v) * .42;
  c = film(c);
  float l = dot(c, vec3(.2126, .7152, .0722));
  c = max(mix(vec3(l), c, uSat), 0.);
  c = c * uGain + uLift * (1. - c);
  c = mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1. / 2.4)) - .055, step(.0031308, c));
  // Rideau entre deux arenes : un front d'eau monte, un front de terre descend
  if (uCurtain.x > .001) {
    float n = vn(vUv * uAspect * 5. + vec2(uTime * .3, 0.)) * .5 + vn(vUv * uAspect * 13.) * .22;
    float line = uCurtain.x * 1.5 - .25;
    float wave = vUv.x + (n - .36) * .30 - (1. - vUv.y) * .18;
    float a = smoothstep(line, line - .012, wave);
    float rim = smoothstep(line - .055, line, wave) * a;
    c = mix(c, uCurtain.yzw, a); c += rim * vec3(1., .94, .78) * .55 * (1. - uCurtain.x);
  }
  c += (h1(gl_FragCoord.xy + fract(uTime) * 61.) - .5) / 255.;
  gl_FragColor = vec4(c * uFade, 1.);
}`

/**
 * Lissage temporel : chaque image décale le cadre d'une fraction de pixel et se fond dans la précédente.
 * Un MSAA 4x coûte 6 à 12 ms sur GPU intégré ; cette passe en coûte une fraction, lisse aussi l'intérieur
 * des matières et reconstruit le détail quand la scène est rendue sous la résolution de sortie.
 * L'historique est rangé en racine carrée d'une image compressée : 10 bits suffisent alors.
 */
const TEMPORAL = /* glsl */ `
varying vec2 vUv; uniform sampler2D tSrc, tHist, tDepth; uniform vec2 uTexel, uIn, uJit; uniform mat4 uInv, uPrev, uCur;
uniform float uReset, uMoving; uniform vec4 uBall; uniform vec3 uBallMove; uniform vec4 uSpot;
vec3 fold(vec3 c) { return sqrt(c / (1. + max(c.r, max(c.g, c.b)))); }
vec3 yy(vec3 c) { return vec3(dot(c, vec3(.25, .5, .25)), dot(c, vec3(.5, 0., -.5)), dot(c, vec3(-.25, .5, -.25))); }
vec3 rgb(vec3 y) { return clamp(vec3(y.x + y.y - y.z, y.x + y.z, y.x - y.y - y.z), 0., 1.); }
// Catmull-Rom en 5 lectures : l'historique reste net quand la caméra bouge
vec3 past(vec2 uv) {
  vec2 p = uv / uTexel, t = floor(p - .5) + .5, f = p - t;
  vec2 w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f), w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f);
  vec2 w = w1 + w2, a = (t - 1.) * uTexel, b = (t + w2 / w) * uTexel, c = (t + 2.) * uTexel;
  vec4 r = vec4(texture2D(tHist, vec2(b.x, a.y)).rgb, 1.) * (w.x * w0.y) + vec4(texture2D(tHist, vec2(a.x, b.y)).rgb, 1.) * (w0.x * w.y)
         + vec4(texture2D(tHist, b).rgb, 1.) * (w.x * w.y) + vec4(texture2D(tHist, vec2(c.x, b.y)).rgb, 1.) * (w3.x * w.y)
         + vec4(texture2D(tHist, vec2(b.x, c.y)).rgb, 1.) * (w.x * w3.y);
  return clamp(r.rgb / r.a, 0., 1.);
}
void main() {
  vec2 pos = vUv * uIn; ivec2 at = ivec2(pos), hi = ivec2(uIn) - 1; vec2 k0 = 1. / (uTexel * uIn);
  if (uReset > .5) { gl_FragColor = vec4(fold(texture2D(tSrc, vUv).rgb), 1.); return; }
  vec3 m = vec3(0.), v = vec3(0.), c = vec3(0.); float w = 0.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 q = clamp(at + ivec2(x, y), ivec2(0), hi);
    vec3 s = yy(fold(texelFetch(tSrc, q, 0).rgb));
    vec2 d = (vec2(at + ivec2(x, y)) + .5 + uJit - pos) * k0; float k = exp(-2.29 * dot(d, d));
    c += s * k; w += k; m += s; v += s * s;
  }
  c /= max(w, 1e-4); m /= 9.; v = sqrt(max(v / 9. - m * m, 0.));
  vec2 h = vUv; float px = 0.; vec2 sp = (vUv - uSpot.xy) * vec2(uSpot.w, 1.);
  // Caméra immobile et loin du noyau : le passé est au même pixel, inutile de lire la profondeur
  if (uMoving > .5 || dot(sp, sp) < uSpot.z) {
    vec4 p = uInv * vec4(vUv * 2. - 1., texelFetch(tDepth, at, 0).r * 2. - 1., 1.); p /= p.w;
    vec4 a = uCur * p; vec3 r = p.xyz - uBall.xyz;
    if (dot(r, r) < uBall.w) p.xyz -= uBallMove;
    vec4 b = uPrev * p;
    h += (b.xy / b.w - a.xy / a.w) * .5; px = length((h - vUv) / uTexel);
  }
  vec3 old = yy(px < .02 ? texelFetch(tHist, ivec2(gl_FragCoord.xy), 0).rgb : past(h));
  // Un passé hors du voisinage actuel est ramené au bord : pas de traînée fantôme
  vec3 e = v * mix(1.35, 1., clamp(px, 0., 1.)) + .002, u = old - m; float k = max(abs(u.x / e.x), max(abs(u.y / e.y), abs(u.z / e.z)));
  if (k > 1.) old = m + u / k;
  float far = step(1., max(abs(h.x - .5), abs(h.y - .5)) * 2.), mixK = mix(.1, .2, clamp(px * .25, 0., 1.)) * clamp(w * .8, 0., 1.);
  gl_FragColor = vec4(rgb(mix(old, c, max(mixK, far))), 1.);
}`
/** Déplie l'historique vers la lumière réelle, en compensant la légère douceur du lissage. */
const SHARP = /* glsl */ `
uniform sampler2D tSrc; uniform float uSharp;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), hi = textureSize(tSrc, 0) - 1;
  vec3 c = texelFetch(tSrc, p, 0).rgb, n = texelFetch(tSrc, min(p + ivec2(0, 1), hi), 0).rgb, s = texelFetch(tSrc, max(p - ivec2(0, 1), ivec2(0)), 0).rgb;
  vec3 e = texelFetch(tSrc, min(p + ivec2(1, 0), hi), 0).rgb, w = texelFetch(tSrc, max(p - ivec2(1, 0), ivec2(0)), 0).rgb;
  vec3 lo = min(c, min(min(n, s), min(e, w))), up = max(c, max(max(n, s), max(e, w)));
  c = clamp(c + (c - (n + s + e + w) * .25) * uSharp, lo * .95, up * 1.03); c *= c;
  gl_FragColor = vec4(c / max(1. - max(c.r, max(c.g, c.b)), .004), 1.);
}`

const LEVELS = 5
const halton = (i: number, b: number) => {
  let f = 1, r = 0
  for (; i > 0; i = Math.floor(i / b)) r += (f /= b) * (i % b)
  return r
}
const JITTER = Array.from({ length: 16 }, (_, i) => [halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5] as const)

/** Chaîne d'image : scène HDR, lissage temporel, effets lisibles, halo, étalonnage. */
export class Post {
  private scene = new Scene()
  private temporal: ShaderMaterial
  private sharp: ShaderMaterial
  private hist: WebGLRenderTarget[] = []
  private turn = 0
  private frame = 0
  private fresh = true
  private pv = new Matrix4()
  private inv = new Matrix4()
  private ball = new Vector3()
  private cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private quad: Mesh
  private down: ShaderMaterial
  private up: ShaderMaterial
  readonly final: ShaderMaterial
  /** Scène brute, à la résolution de rendu. */
  private raw!: WebGLRenderTarget
  /** Image lissée, à la résolution de sortie. */
  private target!: WebGLRenderTarget
  private mips: WebGLRenderTarget[] = []
  private size = new Vector2()
  private inner = new Vector2()
  private at = new Vector3()
  private bloom = true

  constructor(
    private gl: WebGLRenderer,
    private shared: Shared,
  ) {
    const base = { vertexShader: VS, depthTest: false, depthWrite: false, blending: NoBlending }
    this.down = new ShaderMaterial({ ...base, fragmentShader: DOWN, uniforms: { tSrc: { value: null }, uTexel: { value: new Vector2() }, uFirst: { value: 0 } } })
    this.up = new ShaderMaterial({
      ...base, fragmentShader: UP, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneFactor, transparent: true,
      uniforms: { tSrc: { value: null }, uTexel: { value: new Vector2() }, uGain: { value: 0.8 } },
    })
    this.final = new ShaderMaterial({
      ...base, fragmentShader: FINAL, defines: { BLOOM: '' },
      uniforms: {
        tSrc: { value: null }, tBloom: { value: null }, uBloom: { value: 0.34 }, uExposure: { value: 1 }, uFade: { value: 1 }, uTime: { value: 0 },
        uSat: { value: 1.06 }, uPulse: { value: new Vector4() }, uAspect: { value: new Vector2(1, 1) }, uLift: { value: new Vector4(0, 0, 0) }, uGain: { value: new Vector4(1, 1, 1) },
        uCurtain: { value: new Vector4(0, 0.03, 0.09, 0.09) },
      },
    })
    this.temporal = new ShaderMaterial({
      ...base, fragmentShader: TEMPORAL,
      uniforms: {
        tSrc: { value: null }, tHist: { value: null }, tDepth: { value: null as Texture | null }, uTexel: { value: new Vector2() }, uIn: { value: new Vector2() }, uJit: { value: new Vector2() },
        uInv: { value: new Matrix4() }, uPrev: { value: new Matrix4() }, uCur: { value: new Matrix4() }, uReset: { value: 1 }, uMoving: { value: 1 },
        uBall: { value: new Vector4() }, uBallMove: { value: new Vector3() }, uSpot: { value: new Vector4() },
      },
    })
    this.sharp = new ShaderMaterial({ ...base, fragmentShader: SHARP, uniforms: { tSrc: { value: null }, uSharp: { value: 0.4 } } })
    this.quad = new Mesh(new PlaneGeometry(2, 2), this.final)
    this.quad.frustumCulled = false
    this.scene.add(this.quad)
    this.build(4, 4, 4, 4)
  }

  private build(w: number, h: number, iw: number, ih: number) {
    this.free()
    // R11G11B10 : moitié moins de bande passante que RGBA16F, décisif sur un GPU intégré
    const has = (e: string) => this.gl.extensions.has(e)
    const full = has('EXT_color_buffer_float'), half = full || has('EXT_color_buffer_half_float')
    const filter = { minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false } as const
    const light = full ? { ...filter, type: UnsignedInt101111Type, format: RGBFormat } : half ? { ...filter, type: HalfFloatType } : filter
    // three accepte le nom WebGL des formats compacts qu'il ne nomme pas lui-même
    const deep = { ...filter, internalFormat: 'RGB10_A2', type: 'UNSIGNED_INT_2_10_10_10_REV' as unknown as TextureDataType } as const
    const depth = new DepthTexture(iw, ih)
    depth.minFilter = depth.magFilter = NearestFilter
    this.raw = new WebGLRenderTarget(iw, ih, { ...light, depthBuffer: true, depthTexture: depth })
    this.target = new WebGLRenderTarget(w, h, { ...light, depthBuffer: false })
    this.hist = [0, 1].map(() => new WebGLRenderTarget(w, h, { ...deep, depthBuffer: false }))
    if (this.bloom) for (let i = 1; i <= LEVELS; i++) this.mips.push(new WebGLRenderTarget(Math.max(w >> i, 2), Math.max(h >> i, 2), { ...light, depthBuffer: false }))
    this.shared.uDepth.value = depth
    this.shared.uPx.value.set(1 / w, 1 / h)
    this.fresh = true
  }
  private free() {
    this.raw?.depthTexture?.dispose()
    this.raw?.dispose()
    this.target?.dispose()
    for (const t of [...this.hist, ...this.mips]) t.dispose()
    this.hist = []
    this.mips = []
  }

  /** `part` : résolution de rendu de la scène, en fraction de la sortie. */
  configure(w: number, h: number, part: number, bloom: boolean, sharp: number) {
    const iw = Math.max(Math.round(w * part), 2), ih = Math.max(Math.round(h * part), 2)
    this.sharp.uniforms.uSharp!.value = sharp
    if (this.size.x === w && this.size.y === h && this.inner.x === iw && this.inner.y === ih && bloom === this.bloom) return
    this.size.set(w, h)
    this.inner.set(iw, ih)
    if (bloom !== this.bloom) {
      this.bloom = bloom
      this.final.defines = bloom ? { BLOOM: '' } : {}
      this.final.needsUpdate = true
    }
    this.build(w, h, iw, ih)
    this.final.uniforms.uAspect!.value.set(w / h, 1)
  }

  /** Oublie les images passées : changement d'arène, contexte restauré. */
  reset(rebuild = false) {
    this.fresh = true
    if (rebuild) this.build(this.size.x, this.size.y, this.inner.x, this.inner.y)
  }

  private pass(m: ShaderMaterial, src: WebGLRenderTarget, dst: WebGLRenderTarget | null) {
    m.uniforms.tSrc!.value = src.texture
    if (m !== this.temporal) m.uniforms.uTexel?.value.set(1 / src.width, 1 / src.height)
    this.quad.material = m
    this.gl.setRenderTarget(dst)
    this.gl.render(this.scene, this.cam)
  }

  /** `core` : position du noyau dans le monde, pour suivre son mouvement d'une image à l'autre. */
  render(scene: Scene, cam: PerspectiveCamera, core: Vector3) {
    const gl = this.gl, u = this.temporal.uniforms, w = this.inner.x, h = this.inner.y
    const p = cam.projectionMatrix.elements
    const j = JITTER[this.frame++ % JITTER.length]!, dx = (2 * j[0]) / w, dy = (2 * j[1]) / h
    const prev = u.uPrev!.value as Matrix4
    prev.copy(this.pv)
    this.pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
    u.uCur!.value.copy(this.pv)
    let shift = 0
    for (let i = 0; i < 16; i++) shift = Math.max(shift, Math.abs(this.pv.elements[i]! - prev.elements[i]!))
    u.uMoving!.value = shift > 2e-4 ? 1 : 0
    p[8]! += dx
    p[9]! += dy
    u.uInv!.value.copy(this.inv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).invert())
    cam.layers.set(LAYER.world)
    gl.setRenderTarget(this.raw)
    gl.clear()
    gl.render(scene, cam)
    p[8]! -= dx
    p[9]! -= dy
    const cur = this.hist[this.turn]!, old = this.hist[1 - this.turn]!
    this.turn = 1 - this.turn
    u.tHist!.value = old.texture
    u.tDepth!.value = this.raw.depthTexture
    u.uTexel!.value.set(1 / this.size.x, 1 / this.size.y)
    u.uIn!.value.copy(this.inner)
    u.uJit!.value.set(j[0], j[1])
    u.uReset!.value = this.fresh ? 1 : 0
    const move = u.uBallMove!.value as Vector3
    move.copy(core).sub(this.ball)
    this.ball.copy(core)
    u.uBall!.value.set(core.x, core.y, core.z, 0.85)
    // Disque qui entoure le noyau à l'écran, vide s'il ne bouge pas
    this.at.copy(core).project(cam)
    const r = (1.25 * p[5]!) / (2 * cam.position.distanceTo(core))
    u.uSpot!.value.set(this.at.x * 0.5 + 0.5, this.at.y * 0.5 + 0.5, move.lengthSq() > 1e-8 ? r * r : 0, this.size.x / this.size.y)
    this.fresh = false
    this.pass(this.temporal, this.raw, cur)
    this.pass(this.sharp, cur, this.target)
    // Anneau d'écho, jauges et particules : dessinés après le lissage, donc toujours nets
    const shadows = gl.shadowMap.autoUpdate
    gl.shadowMap.autoUpdate = false
    cam.layers.set(LAYER.effect)
    gl.setRenderTarget(this.target)
    gl.render(scene, cam)
    cam.layers.set(LAYER.world)
    gl.shadowMap.autoUpdate = shadows
    if (this.bloom) {
      for (let i = 0; i < LEVELS; i++) {
        this.down.uniforms.uFirst!.value = i ? 0 : 1
        this.pass(this.down, i ? this.mips[i - 1]! : this.target, this.mips[i]!)
      }
      for (let i = LEVELS - 1; i > 0; i--) this.pass(this.up, this.mips[i]!, this.mips[i - 1]!)
      this.final.uniforms.tBloom!.value = this.mips[0]!.texture
    }
    this.pass(this.final, this.target, null)
  }

  dispose() {
    this.free()
    this.temporal.dispose()
    this.sharp.dispose()
    this.down.dispose()
    this.up.dispose()
    this.final.dispose()
    this.quad.geometry.dispose()
  }
}
