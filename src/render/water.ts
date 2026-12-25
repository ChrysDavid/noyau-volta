import { Color, Matrix4, Mesh, PerspectiveCamera, PlaneGeometry, Plane, ShaderMaterial, Vector3, Vector4, WebGLRenderTarget, LinearFilter, type Scene, type Texture, type WebGLRenderer } from 'three'
import { LAYER, WATER_Y } from './layout'
import { ATMOS, SKY, type Shared } from './shared'

export interface WaterLook {
  deep: string
  shallow: string
  foam: string
  /** Hauteur des rides et vitesse. */
  chop: number
  speed: number
  /** Force du reflet du soleil. */
  glitter: number
}

/** Étendue d'eau : panorama reflété, rides, et reflet plan basse résolution pour ce qui est proche. */
export class Water {
  readonly mesh: Mesh
  private cam = new PerspectiveCamera()
  private target: WebGLRenderTarget | null = null
  private plane = new Plane(new Vector3(0, 1, 0), -WATER_Y)
  private clip = new Vector4()
  private view = new Vector3()
  private look = new Vector3()
  private q = new Vector4()
  private u

  constructor(shared: Shared, normal: Texture) {
    this.u = {
      uTime: shared.uTime, uCore: shared.uCore, uSunDir: shared.uSunDir, uSunCol: shared.uSunCol, uFogCol: shared.uFogCol, uFogSun: shared.uFogSun, uFogK: shared.uFogK,
      uSkyFront: shared.uSkyFront, uSkyEnv: shared.uSkyEnv, uSkyGain: shared.uSkyGain,
      uNormal: { value: normal }, uMirror: { value: null as Texture | null }, uMirrorOn: { value: 0 }, uMat: { value: new Matrix4() },
      uShore: { value: null as Texture | null }, uDeep: { value: new Color() }, uShallow: { value: new Color() }, uFoam: { value: new Color() }, uChop: { value: new Vector3(1, 1, 1) },
    }
    this.cam.layers.set(LAYER.mirror)
    const g = new PlaneGeometry(900, 460, 1, 1).rotateX(-Math.PI / 2)
    g.translate(0, 0, -190)
    this.mesh = new Mesh(g, new ShaderMaterial({
      uniforms: this.u,
      vertexShader: /* glsl */ `varying vec3 vW; varying vec4 vM; uniform mat4 uMat; void main() { vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vM = uMat * w; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `varying vec3 vW; varying vec4 vM;
        uniform sampler2D uNormal, uMirror, uShore; uniform float uTime, uMirrorOn; uniform vec3 uDeep, uShallow, uFoam, uSunCol, uChop; uniform vec4 uCore; ${ATMOS} ${SKY}
        void main() {
          vec3 V = cameraPosition - vW; float dist = length(V); V /= dist;
          float far = 1. / (1. + dist * .030);
          float t = uTime * uChop.y;
          vec2 a = texture2D(uNormal, vW.xz * .115 + vec2(t * .021, t * .013)).xy * 2. - 1.;
          vec2 b = texture2D(uNormal, vW.zx * .31 + vec2(-t * .034, t * .027)).xy * 2. - 1.;
          vec2 c0 = texture2D(uNormal, vW.xz * .027 + vec2(t * .006, -t * .004)).xy * 2. - 1.;
          vec2 s = (a * .62 + b * .38 * far + c0 * .5) * uChop.x;
          vec3 n = normalize(vec3(s.x * .16 * (.25 + far), 1., s.y * .26 * (.25 + far)));
          float nv = max(dot(n, V), .0);
          float fr = .025 + .975 * pow(1. - nv, 5.);
          fr = clamp(fr * 1.05, 0., .94);
          vec3 r = reflect(-V, n); r.y = max(r.y, .008);
          vec3 sky = skyAt(normalize(r), 1.2);
          vec2 m = vM.xy / vM.w * .5 + .5; m += n.xz * vec2(.42, .95) * (.35 + .65 * far);
          vec4 mir = texture2D(uMirror, clamp(m, .001, .999)) ;
          vec3 refl = mix(sky, mir.rgb, mir.a * uMirrorOn);
          vec2 su = vec2(vW.x / 120. + .5, (vW.z + 90.) / 120.);
          vec4 sh = texture2D(uShore, su); float inb = step(0., su.x) * step(su.x, 1.) * step(0., su.y) * step(su.y, 1.);
          // Le sol s'arrête devant la pirogue : en fenêtre haute, l'eau reprend toute la place au-delà
          inb *= 1. - smoothstep(6.8, 8.8, vW.z);
          float depth = mix(1., sh.r, inb);
          vec3 body = mix(uShallow, uDeep, smoothstep(.0, .55, depth));
          body *= .75 + .5 * max(uSunDir.y, .1);
          vec3 H = normalize(uSunDir + V); float nh = max(dot(n, H), 0.);
          float glit = pow(nh, 340.) * 9. + pow(nh, 48.) * .28;
          vec3 col = mix(body, refl, fr) + uSunCol * glit * uChop.z;
          // Lumiere du noyau, etiree vers la camera
          vec3 cp = uCore.xyz - vW; vec3 cr = normalize(cp); float cd = dot(cp, cp);
          col += vec3(1., .93, .74) * (pow(max(dot(normalize(r + vec3(0., .02, 0.)), cr), 0.), 110.) * 2.4 + .8 / (4. + cd)) * uCore.w * .8;
          float band = sin(depth * 60. - uTime * 1.5 + a.x * 4.) * .5 + .5;
          float foam = smoothstep(.10, .0, depth + a.y * .03) * .75 + smoothstep(.22, .05, depth) * band * smoothstep(.35, .7, a.x * .5 + .5 + b.y * .3) * .5;
          // Rien ne brise sous la plateforme
          foam *= smoothstep(1.4, 3.2, max(abs(vW.z), abs(vW.x) - 6.4));
          col = mix(col, uFoam, clamp(foam * inb, 0., .85));
          gl_FragColor = vec4(atmos(col, vW), 1.);
        }`,
    }))
    this.mesh.position.y = WATER_Y
    this.mesh.frustumCulled = false
  }

  setLook(l: WaterLook, shore: Texture | null) {
    this.u.uDeep.value.set(l.deep)
    this.u.uShallow.value.set(l.shallow)
    this.u.uFoam.value.set(l.foam)
    this.u.uChop.value.set(l.chop, l.speed, l.glitter)
    this.u.uShore.value = shore
  }

  configure(w: number, h: number, fraction: number) {
    const on = fraction > 0
    const W = Math.max(Math.round(w * fraction), 2), H = Math.max(Math.round(h * fraction), 2)
    if (on && this.target && this.target.width === W && this.target.height === H) return
    this.target?.dispose()
    this.target = on ? new WebGLRenderTarget(W, H, { minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: true }) : null
    this.u.uMirror.value = this.target?.texture ?? null
    this.u.uMirrorOn.value = on ? 1 : 0
  }

  /** Rend vu de dessous ce qui appartient à la couche du reflet : décor haut et coque. */
  reflect(gl: WebGLRenderer, scene: Scene, cam: PerspectiveCamera) {
    if (!this.target) return
    const c = this.cam
    // Caméra miroir par rapport au plan d'eau
    c.position.copy(cam.position)
    c.position.y = 2 * WATER_Y - cam.position.y
    this.view.set(0, 0, -1).applyQuaternion(cam.quaternion)
    this.look.copy(c.position).add(this.view.set(this.view.x, -this.view.y, this.view.z))
    c.up.set(0, 1, 0)
    c.projectionMatrix.copy(cam.projectionMatrix)
    c.lookAt(this.look)
    // Objectif décentré : l'asymétrie verticale s'inverse dans le reflet
    c.projectionMatrix.elements[9]! *= -1
    c.updateMatrixWorld()
    this.u.uMat.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)
    // Plan de coupe oblique : rien de ce qui est sous l'eau
    this.plane.normal.set(0, 1, 0)
    this.plane.constant = -WATER_Y - 0.02
    this.plane.applyMatrix4(c.matrixWorldInverse)
    this.clip.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant)
    const P = c.projectionMatrix.elements
    this.q.set((Math.sign(this.clip.x) + P[8]!) / P[0]!, (Math.sign(this.clip.y) + P[9]!) / P[5]!, -1, (1 + P[10]!) / P[14]!)
    this.clip.multiplyScalar(2 / this.clip.dot(this.q))
    P[2] = this.clip.x
    P[6] = this.clip.y
    P[10] = this.clip.z + 1
    P[14] = this.clip.w
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert()
    gl.setRenderTarget(this.target)
    gl.setClearColor(0, 0)
    gl.clear()
    // Les ombres se calculent au passage principal, qui voit aussi les champions
    gl.shadowMap.autoUpdate = false
    gl.render(scene, c)
    gl.shadowMap.autoUpdate = true
  }

  dispose() {
    this.target?.dispose()
    this.mesh.geometry.dispose()
    ;(this.mesh.material as ShaderMaterial).dispose()
    this.mesh.removeFromParent()
  }
}
