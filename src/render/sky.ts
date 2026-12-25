import { BufferGeometry, Float32BufferAttribute, Matrix4, Mesh, ShaderMaterial, type PerspectiveCamera } from 'three'
import { SKY, type Shared } from './shared'

/** Ciel : un seul triangle, dessiné après l'opaque pour ne payer que les pixels visibles. */
export class Sky {
  readonly mesh: Mesh
  private inv = { value: new Matrix4() }

  constructor(shared: Shared) {
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
    this.mesh = new Mesh(g, new ShaderMaterial({
      uniforms: { uInv: this.inv, uSkyFront: shared.uSkyFront, uSkyEnv: shared.uSkyEnv, uSkyGain: shared.uSkyGain, uSunDir: shared.uSunDir, uSunCol: shared.uSunCol },
      depthWrite: false,
      vertexShader: /* glsl */ `varying vec3 vD; uniform mat4 uInv; void main() { vec4 a = uInv * vec4(position.xy, 1., 1.); vD = a.xyz / a.w - cameraPosition; gl_Position = vec4(position.xy, 1., 1.); }`,
      fragmentShader: /* glsl */ `varying vec3 vD; uniform vec3 uSunDir, uSunCol; ${SKY}
        void main() { vec3 d = normalize(vD); vec3 c = skyAt(d, 0.);
          float s = max(dot(d, uSunDir), 0.); float disc = smoothstep(.99955, .99975, s);
          c += uSunCol * (disc * 3.5 + pow(s, 900.) * .9 + pow(s, 90.) * .10);
          gl_FragColor = vec4(c, 1.); }`,
    }))
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 1
  }

  update(cam: PerspectiveCamera) {
    this.inv.value.copy(cam.projectionMatrix).multiply(cam.matrixWorldInverse).invert()
  }

  dispose() {
    this.mesh.geometry.dispose()
    ;(this.mesh.material as ShaderMaterial).dispose()
    this.mesh.removeFromParent()
  }
}
