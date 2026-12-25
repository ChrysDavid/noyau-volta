import {
  AddEquation, CustomBlending, LinearFilter, Mesh, NoBlending, OneFactor, OrthographicCamera, PlaneGeometry,
  RGBFormat, Scene, ShaderMaterial, UnsignedInt101111Type, Vector2, Vector4, WebGLRenderTarget, type Camera, type WebGLRenderer,
} from 'three'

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

const LEVELS = 5

/** Chaîne d'image : scène HDR lissée, halo, étalonnage. Une seule grande passe finale. */
export class Post {
  private scene = new Scene()
  private cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private quad: Mesh
  private down: ShaderMaterial
  private up: ShaderMaterial
  readonly final: ShaderMaterial
  private target!: WebGLRenderTarget
  private mips: WebGLRenderTarget[] = []
  private size = new Vector2()
  private samples = 4
  private bloom = true

  constructor(private gl: WebGLRenderer) {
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
    this.quad = new Mesh(new PlaneGeometry(2, 2), this.final)
    this.quad.frustumCulled = false
    this.scene.add(this.quad)
    this.build(4, 4)
  }

  private build(w: number, h: number) {
    this.target?.dispose()
    this.mips.forEach((m) => m.dispose())
    // R11G11B10 : moitié moins de bande passante que RGBA16F, décisif sur un GPU intégré
    const opt = { type: UnsignedInt101111Type, format: RGBFormat, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false } as const
    this.target = new WebGLRenderTarget(w, h, { ...opt, samples: this.samples, depthBuffer: true })
    this.mips = []
    if (this.bloom) for (let i = 1; i <= LEVELS; i++) this.mips.push(new WebGLRenderTarget(Math.max(w >> i, 2), Math.max(h >> i, 2), { ...opt, depthBuffer: false }))
  }

  configure(w: number, h: number, samples: number, bloom: boolean) {
    if (this.size.x === w && this.size.y === h && samples === this.samples && bloom === this.bloom) return
    this.size.set(w, h)
    this.samples = samples
    if (bloom !== this.bloom) {
      this.bloom = bloom
      this.final.defines = bloom ? { BLOOM: '' } : {}
      this.final.needsUpdate = true
    }
    this.build(w, h)
    this.final.uniforms.uAspect!.value.set(w / h, 1)
  }

  private pass(m: ShaderMaterial, src: WebGLRenderTarget, dst: WebGLRenderTarget | null) {
    m.uniforms.tSrc!.value = src.texture
    m.uniforms.uTexel?.value.set(1 / src.width, 1 / src.height)
    this.quad.material = m
    this.gl.setRenderTarget(dst)
    this.gl.render(this.scene, this.cam)
  }

  render(scene: Scene, camera: Camera) {
    const gl = this.gl
    gl.setRenderTarget(this.target)
    gl.clear()
    gl.render(scene, camera)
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
    this.target.dispose()
    this.mips.forEach((m) => m.dispose())
    this.down.dispose()
    this.up.dispose()
    this.final.dispose()
    this.quad.geometry.dispose()
  }
}
