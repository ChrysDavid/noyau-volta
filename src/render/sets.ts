import { BufferAttribute, DoubleSide, FrontSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, type Object3D, type Texture } from 'three'
import type { ArenaId } from '@/contracts'
import bassamUrl from '@/art/models/arena_bassam.glb?url'
import ebrieUrl from '@/art/models/arena_ebrie.glb?url'
import vonkoroUrl from '@/art/models/arena_vonkoro.glb?url'
import bassamShore from '@/art/models/shore_bassam.webp'
import ebrieShore from '@/art/models/shore_ebrie.webp'
import vonkoroShore from '@/art/models/shore_vonkoro.webp'
import { loadModel, loadTexture } from './assets'
import { buildBirds } from './birds'
import { LAYER } from './layout'
import { ATMOS, type Shared } from './shared'

const FILES: Record<ArenaId, [string, string]> = {
  vonkoro: [vonkoroUrl, vonkoroShore],
  bassam: [bassamUrl, bassamShore],
  ebrie: [ebrieUrl, ebrieShore],
}

export interface ArenaSet {
  root: Group
  shore: Texture
  update(time: number, dt: number): void
  /** Part de végétation à dessiner. */
  quality(foliage: number): void
}

const DECODE = /* glsl */ `vec3 light(vec4 c) { return c.rgb * c.rgb * 2.; }`
const WIND = /* glsl */ `
uniform float uTime, uWind;
vec3 sway(vec3 p, float k, float ph) {
  float g = .65 + .35 * sin(p.x * .09 + p.z * .06 - uTime * .7);
  float a = sin(uTime * 1.5 + ph * 6.283 + p.x * .35) * .6 + sin(uTime * 3.7 + ph * 12.6 + p.z * .8) * .25;
  return p + vec3((.55 + a) * g, -.12 * abs(a), .35 * a * g) * k * .42 * uWind;
}`

/** Décor à lumière cuite : la couleur de sommet est déjà éclairée, il ne reste que brume, vent et lampes. */
function material(shared: Shared, kind: 'ground' | 'solid' | 'leaf', detail: Texture | null) {
  return new ShaderMaterial({
    vertexColors: false,
    side: kind === 'leaf' ? DoubleSide : FrontSide,
    defines: { [kind.toUpperCase()]: '' },
    uniforms: {
      uTime: shared.uTime, uWind: shared.uWind, uCore: shared.uCore, uSunDir: shared.uSunDir, uFogCol: shared.uFogCol, uFogSun: shared.uFogSun, uFogK: shared.uFogK,
      uDetail: { value: detail }, uLamp: shared.uLamp,
    },
    vertexShader: /* glsl */ `attribute vec4 color; varying vec4 vC; varying vec3 vW; ${WIND} ${DECODE}
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.);
        #ifdef LEAF
        w.xyz = sway(w.xyz, uv.x, uv.y);
        #endif
        vC = vec4(light(color), color.a); vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `varying vec4 vC; varying vec3 vW; uniform sampler2D uDetail; uniform float uLamp; uniform vec4 uCore; ${ATMOS}
      void main() {
        vec3 c = vC.rgb;
        #ifdef GROUND
        vec2 a = texture2D(uDetail, vW.xz * .23).xy - .5, b = texture2D(uDetail, vW.zx * .81).xy - .5, d = texture2D(uDetail, vW.xz * .047).xy - .5;
        float near = 1. / (1. + distance(vW, cameraPosition) * .03);
        c *= 1. + (a.x + a.y * .5) * .75 * near + (b.y - b.x * .4) * .9 * near + d.x * .55;
        #endif
        #ifdef SOLID
        c *= mix(1., uLamp, step(.5, vC.a));
        #endif
        vec3 cp = uCore.xyz - vW; c += c * vec3(1., .93, .74) * uCore.w * 2.2 / (1. + dot(cp, cp));
        gl_FragColor = vec4(atmos(c, vW), 1.);
      }`,
  })
}

/** Touffe d'herbe : quelques lames courbes, instanciées avec la lumière du sol. */
function tuft(blades: number): InstancedBufferGeometry {
  const p: number[] = [], k: number[] = [], idx: number[] = []
  for (let i = 0; i < blades; i++) {
    const a = i * 2.4, r = 0.05 + 0.10 * ((i * 0.37) % 1), out = 0.16 + 0.30 * ((i * 0.61) % 1), h = 0.62 + 0.38 * ((i * 0.83) % 1), w = 0.022
    const c = Math.cos(a), s = Math.sin(a), o = p.length / 3
    for (const [t, ww] of [[0, 1], [0.55, 0.8], [1, 0]] as const) {
      const d = r + out * t * t, y = h * t
      for (const sd of ww ? [-1, 1] : [0]) {
        p.push(c * d - s * w * ww * sd, y, s * d + c * w * ww * sd)
        k.push(t)
      }
    }
    idx.push(o, o + 1, o + 3, o, o + 3, o + 2, o + 2, o + 3, o + 4)
  }
  const g = new InstancedBufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3))
  g.setAttribute('k', new BufferAttribute(new Float32Array(k), 1))
  g.setIndex(idx)
  return g
}

function meadow(src: Mesh, shared: Shared, height: number): Mesh {
  const pos = src.geometry.attributes.position!, col = src.geometry.attributes.color!
  const g = tuft(7)
  const n = pos.count, at = new Float32Array(n * 4), li = new Float32Array(n * 3)
  src.updateWorldMatrix(true, false)
  const e = src.matrixWorld.elements
  // Ordre mélangé : réduire le nombre d'instances éclaircit partout
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => ((a * 7919) % n) - ((b * 7919) % n))
  order.forEach((j, i) => {
    at[i * 4] = pos.getX(j) * e[0]! + e[12]!
    at[i * 4 + 1] = pos.getY(j) * e[5]! + e[13]!
    at[i * 4 + 2] = pos.getZ(j) * e[10]! + e[14]!
    at[i * 4 + 3] = col.getW(j)
    li[i * 3] = col.getX(j); li[i * 3 + 1] = col.getY(j); li[i * 3 + 2] = col.getZ(j)
  })
  g.setAttribute('at', new InstancedBufferAttribute(at, 4))
  g.setAttribute('li', new InstancedBufferAttribute(li, 3))
  g.instanceCount = n
  src.geometry.dispose()
  const m = new Mesh(g, new ShaderMaterial({
    side: DoubleSide,
    uniforms: { uTime: shared.uTime, uWind: shared.uWind, uSunDir: shared.uSunDir, uFogCol: shared.uFogCol, uFogSun: shared.uFogSun, uFogK: shared.uFogK, uH: { value: height } },
    vertexShader: /* glsl */ `attribute vec4 at; attribute vec3 li; attribute float k; varying vec3 vC, vW; uniform float uH; ${WIND}
      void main() {
        float a = fract(sin(dot(at.xz, vec2(12.99, 78.23))) * 43758.5) * 6.283; float c = cos(a), s = sin(a);
        float far = clamp((-at.z - 12.) / 40., 0., 1.);
        vec3 p = position * vec3(1. + far * 1.6, 1., 1. + far * 1.6) * uH * at.w; p.xz = mat2(c, -s, s, c) * p.xz;
        vec3 w = sway(at.xyz + p, k * k * .55 * at.w, a);
        vC = li * li * 2. * mix(.52, 1.25, k); vW = w;
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
      }`,
    fragmentShader: /* glsl */ `varying vec3 vC, vW; ${ATMOS} void main() { gl_FragColor = vec4(atmos(vC, vW), 1.); }`,
  }))
  m.frustumCulled = false
  return m
}

export async function buildSet(id: ArenaId, shared: Shared, detail: Texture): Promise<ArenaSet> {
  const [model, shore] = await Promise.all([loadModel(FILES[id][0]), loadTexture(FILES[id][1])])
  // Première ligne de l'image = fond de la scène
  shore.flipY = false
  const root = new Group()
  const mats = { ground: material(shared, 'ground', detail), solid: material(shared, 'solid', null), leaf: material(shared, 'leaf', null) }
  const fields: Mesh[] = []
  const movers: { o: Object3D; y: number; seed: number; tour: { rx: number; rz: number; pace: number; start: number } | null; x: number; z: number }[] = []
  for (const o of [...model.scene.children] as Mesh[]) {
    if (!o.isMesh) continue
    const old = o.material as ShaderMaterial
    if (o.name.startsWith('tufts')) {
      const f = meadow(o, shared, 1.15)
      fields.push(f)
      root.add(f)
    } else {
      o.material = mats[o.name === 'ground' ? 'ground' : o.name === 'leaf' ? 'leaf' : 'solid']
      if (o.name !== 'ground') o.layers.enable(LAYER.mirror)
      const at = o.userData.at as [number, number, number] | undefined
      if (at) {
        o.position.x += at[0]; o.position.y += at[1]; o.position.z += at[2]
        const { move, rx, rz, pace, start } = o.userData as { move?: string; rx: number; rz: number; pace: number; start: number }
        movers.push({ o, y: o.position.y, seed: movers.length * 1.7, tour: move === 'tour' ? { rx, rz, pace, start } : null, x: o.position.x, z: o.position.z })
      }
      root.add(o)
    }
    old.dispose()
  }
  root.add(buildBirds(id, shared))
  return {
    root,
    shore,
    update(t) {
      for (const m of movers) {
        const { o, tour } = m
        o.position.y = m.y + Math.sin(t * 0.9 + m.seed) * 0.04
        o.rotation.z = Math.sin(t * 0.7 + m.seed * 2) * 0.022
        o.rotation.x = Math.sin(t * 0.6 + m.seed * 3) * 0.018
        if (tour) {
          // Boucle allongée : le bateau vire de lui-même, sans demi-tour brusque
          const a = tour.start + (t * tour.pace) / tour.rx, s = Math.sin(a), c = Math.cos(a)
          o.position.x = m.x + c * tour.rx
          o.position.z = m.z + s * tour.rz
          o.rotation.y = Math.atan2(-c * tour.rz, -s * tour.rx)
        }
      }
    },
    quality(f) {
      for (const m of fields) {
        const g = m.geometry as InstancedBufferGeometry
        g.instanceCount = Math.round((g.attributes.at as InstancedBufferAttribute).count * f)
      }
    },
  }
}
