import { BufferAttribute, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Vector4 } from 'three'
import type { ArenaId } from '@/contracts'
import { ATMOS, type Shared } from './shared'

interface Flock {
  count: number
  /** Centre du vol (x, y, z) et envergure en mètres. */
  at: [number, number, number, number]
  /** Demi-axes de la boucle, vitesse, battements par seconde. */
  path: [number, number, number, number]
  color: [number, number, number]
}
/** Échassiers sur le fleuve, sternes sur la lagune, chauves-souris du Plateau à la nuit tombante. */
const FLOCKS: Record<ArenaId, Flock> = {
  vonkoro: { count: 7, at: [8, 12.5, -62, 1.5], path: [64, 16, 3.2, 1.5], color: [0.55, 0.5, 0.42] },
  bassam: { count: 9, at: [20, 10.5, -52, 1.1], path: [46, 14, 3.6, 2.1], color: [0.62, 0.5, 0.46] },
  ebrie: { count: 34, at: [6, 13, -74, 1.0], path: [70, 12, 4.6, 3.4], color: [0.035, 0.035, 0.06] },
}

/** Vol lointain : deux triangles par aile, tout le mouvement est dans le shader. */
export function buildBirds(id: ArenaId, shared: Shared): Mesh {
  const f = FLOCKS[id]
  const g = new InstancedBufferGeometry()
  // x : envergure, z : longueur ; l'aile a un coude pour battre en deux temps
  g.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, -0.3, 0, 0, 0.32, 0.45, 0, -0.16, 0.42, 0, 0.12, 1, 0, 0.16, -0.45, 0, -0.16, -0.42, 0, 0.12, -1, 0, 0.16]), 3))
  g.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4, 0, 5, 1, 5, 6, 1, 5, 7, 6])
  const seeds = new Float32Array(f.count * 4)
  for (let i = 0; i < f.count; i++) {
    const r = (k: number) => Math.abs((Math.sin(i * 127.1 + k * 311.7) * 43758.5453) % 1)
    // Formation lâche : le retard sur le meneur grandit avec le rang
    seeds.set([i * (id === 'ebrie' ? 0.05 : 0.035) + r(1) * 0.03, (r(2) - 0.5) * (id === 'ebrie' ? 7 : 2.4), (r(3) - 0.5) * 7, r(4)], i * 4)
  }
  g.setAttribute('seed', new InstancedBufferAttribute(seeds, 4))
  const m = new Mesh(g, new ShaderMaterial({
    side: DoubleSide,
    uniforms: {
      uTime: shared.uTime, uSunDir: shared.uSunDir, uFogCol: shared.uFogCol, uFogSun: shared.uFogSun, uFogK: shared.uFogK,
      uAt: { value: new Vector4(...f.at) }, uPath: { value: new Vector4(...f.path) }, uCol: { value: new Vector4(...f.color, 1) },
    },
    vertexShader: /* glsl */ `attribute vec4 seed; uniform float uTime; uniform vec4 uAt, uPath; varying vec3 vW; varying float vL;
      void main() {
        float a = 2.2 - uTime * uPath.z / uPath.x - seed.x * 3.;
        vec3 c = uAt.xyz + vec3(cos(a) * uPath.x, seed.y + sin(uTime * .5 + seed.w * 6.3) * .4, sin(a) * uPath.y + seed.z);
        vec3 d = normalize(vec3(sin(a) * uPath.x, 0., -cos(a) * uPath.y));
        float glide = smoothstep(-.2, .5, sin(uTime * .6 + seed.w * 9.));
        float beat = sin(uTime * uPath.w * 6.28 + seed.w * 6.28 - abs(position.x) * 1.1) * mix(.12, .75, glide);
        float s = abs(position.x);
        vec3 p = d.zyx * vec3(1., 0., -1.) * position.x * cos(beat * .7) + d * -position.z + vec3(0., s * sin(beat) + .12 * s, 0.);
        vW = c + p * uAt.w; vL = .8 + .4 * beat;
        gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.);
      }`,
    fragmentShader: /* glsl */ `varying vec3 vW; varying float vL; uniform vec4 uCol; ${ATMOS} void main() { gl_FragColor = vec4(atmos(uCol.rgb * vL, vW), 1.); }`,
  }))
  m.frustumCulled = false
  return m
}
