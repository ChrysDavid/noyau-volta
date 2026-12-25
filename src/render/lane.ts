import {
  BoxGeometry, BufferGeometry, Color, Float32BufferAttribute, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry,
  ShaderMaterial, Vector4,
} from 'three'
import type { GameEvent, GameState } from '@/contracts'
import { LANE, LANE_WATER_Y, LANE_Z, TEAM } from './layout'
import { ATMOS, SKY, type Shared } from './shared'
import { damp, patch } from './util'

const R = 0.25

/** Dalle hexagonale chanfreinée. `edge` vaut 1 sur le chanfrein : c'est là que passe la lumière. */
function slab(): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], edge: number[] = [], idx: number[] = []
  const add = (x: number, y: number, z: number, nx: number, ny: number, nz: number, e: number) => {
    const l = Math.hypot(nx, ny, nz)
    pos.push(x, y, z); nor.push(nx / l, ny / l, nz / l); edge.push(e)
    return pos.length / 3 - 1
  }
  const c = add(0, 0, 0, 0, 1, 0, 0)
  const r1 = R * 0.86, r2 = R * 0.965
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6, b = a + Math.PI / 3, m = (a + b) / 2
    const [ca, sa, cb, sb, cm, sm] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(m), Math.sin(m)]
    const t0 = add(ca * r1, 0, sa * r1, 0, 1, 0, 0), t1 = add(cb * r1, 0, sb * r1, 0, 1, 0, 0)
    idx.push(c, t1, t0)
    const u0 = add(ca * r1, 0, sa * r1, cm, 1.5, sm, 0.2), u1 = add(cb * r1, 0, sb * r1, cm, 1.5, sm, 0.2)
    const l0 = add(ca * r2, -0.035, sa * r2, cm, 0.8, sm, 1), l1 = add(cb * r2, -0.035, sb * r2, cm, 0.8, sm, 1)
    idx.push(u0, u1, l1, u0, l1, l0)
    const s0 = add(ca * r2, -0.035, sa * r2, cm, 0, sm, 1), s1 = add(cb * r2, -0.035, sb * r2, cm, 0, sm, 1)
    const d0 = add(ca * r2, -0.95, sa * r2, cm, 0, sm, 0), d1 = add(cb * r2, -0.95, sb * r2, cm, 0, sm, 0)
    idx.push(s0, s1, d1, s0, d1, d0)
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3))
  g.setAttribute('edge', new Float32BufferAttribute(edge, 1))
  g.setIndex(idx)
  return g
}

export interface LaneLook {
  /** Deux teintes de dalle, à sec. */
  stone: [string, string]
  deep: string
  shallow: string
  foam: string
}

/**
 * La piste est un territoire : à gauche du noyau la terre se dresse, à droite l'eau la recouvre.
 * La frontière suit le noyau, donc l'avance se lit au relief et à la matière, pas seulement à la couleur.
 */
export class Lane {
  readonly root = new Group()
  private u = {
    uX: { value: 0 },
    /** Vagues de poussée : position et force, une par camp. */
    uWaveA: { value: new Vector4(-9, 0, 0, 0) },
    uWaveB: { value: new Vector4(9, 0, 0, 0) },
    uParty: { value: new Vector4(0, 0, 0, 0) },
    uEarth: { value: new Color(TEAM[0]) },
    uSea: { value: new Color(TEAM[1]) },
    uStoneA: { value: new Color() },
    uStoneB: { value: new Color() },
    uDeep: { value: new Color() },
    uShallow: { value: new Color() },
    uFoam: { value: new Color() },
    uLead: { value: 0 },
    uDanger: { value: 0 },
  }
  private slabs: InstancedMesh
  private water: Mesh
  private rails: Mesh
  private party = 0
  private partySide = 0

  constructor(shared: Shared) {
    const u = { ...this.u, uTime: shared.uTime, uCore: shared.uCore }
    // Dalles
    const spots: [number, number][] = []
    const dx = R * Math.sqrt(3) * 1.0, dz = R * 1.5
    const rows = Math.ceil(LANE_Z / dz)
    for (let j = -rows; j <= rows; j++) {
      const off = j & 1 ? dx / 2 : 0
      for (let i = -14; i <= 14; i++) {
        const x = i * dx + off, z = j * dz
        if (Math.abs(x) < LANE + 0.1 && Math.abs(z) < LANE_Z - 0.02) spots.push([x, z])
      }
    }
    const geo = slab()
    const mat = new MeshStandardMaterial({ roughness: 0.82, metalness: 0.0, envMapIntensity: 0.9 })
    patch(mat, 'slab', u, (s) => {
      s.vertexShader = s.vertexShader
        .replace('#include <common>', /* glsl */ `#include <common>
          attribute float edge; attribute vec3 seed;
          uniform float uX, uTime; uniform vec4 uWaveA, uWaveB, uParty;
          varying float vEdge, vWet, vNear, vTop, vWave; varying vec3 vSeed; varying vec3 vW;`)
        .replace('#include <begin_vertex>', /* glsl */ `
          vec3 transformed = position;
          vec3 o = instanceMatrix[3].xyz;
          float edgeX = uX + sin(o.z * 3.1 + seed.x * 5. + uTime * .9) * .10;
          float wet = smoothstep(-.34, .40, o.x - edgeX);
          float dry = .10 + seed.x * .07 - .05 * seed.y;
          float low = -.50 - seed.y * .16;
          float nearK = exp(-pow((o.x - uX) * 1.5, 2.));
          float wa = uWaveA.y * exp(-pow((o.x - uWaveA.x) * 1.9, 2.)), wb = uWaveB.y * exp(-pow((o.x - uWaveB.x) * 1.9, 2.));
          float cheer = uParty.x * max(0., sin(o.x * 1.6 * uParty.y - uTime * 7. + seed.x * 1.4)) * (.35 + .65 * seed.z);
          float h = mix(dry, low, wet) + (wa + wb) * (.30 + .30 * seed.z) + cheer * .34 * mix(1., 0., wet * step(uParty.y, 0.));
          h += nearK * (.035 * sin(uTime * 2.3 + seed.z * 6.28));
          transformed.y += h;
          vEdge = edge; vWet = wet; vNear = nearK; vTop = step(.9, normal.y); vSeed = seed; vWave = wa + wb + cheer * .6;
          vW = o + transformed;`)
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', /* glsl */ `#include <common>
          uniform vec3 uEarth, uSea, uStoneA, uStoneB, uDeep, uShallow; uniform float uTime, uX; uniform vec4 uCore;
          varying float vEdge, vWet, vNear, vTop, vWave; varying vec3 vSeed; varying vec3 vW;
          float hh(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
          float vnn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hh(i), hh(i + vec2(1, 0)), f.x), mix(hh(i + vec2(0, 1)), hh(i + vec2(1, 1)), f.x), f.y); }
          float under;`)
        .replace('#include <color_fragment>', /* glsl */ `
          float grain = vnn(vW.xz * 9. + vSeed.xy * 40.) * .6 + vnn(vW.xz * 31.) * .4;
          vec3 st = mix(uStoneA, uStoneB, clamp(vSeed.z * .75 + (grain - .5) * .7, 0., 1.));
          st *= .80 + .32 * grain; st *= mix(1., .62, smoothstep(0., -.22, vW.y - (.10 - .5 * vWet)) * (1. - vTop));
          under = smoothstep(.02, -.10, vW.y - (${LANE_WATER_Y.toFixed(2)}));
          float depth = clamp((${LANE_WATER_Y.toFixed(2)} - vW.y) * 1.9, 0., 1.);
          vec3 wetc = mix(st * uShallow * 1.5, uDeep, depth);
          diffuseColor.rgb = mix(st, wetc, under);`)
        .replace('#include <roughnessmap_fragment>', `float roughnessFactor = mix(roughness, .35, under);`)
        .replace('#include <emissivemap_fragment>', /* glsl */ `
          vec3 team = mix(uEarth, uSea, vWet);
          float seam = vEdge * vEdge;
          totalEmissiveRadiance += team * seam * (vNear * 1.7 * uCore.w + vWave * 5.5 + .10) * (1. - .45 * under);
          float ca = vnn(vW.xz * 5. + uTime * vec2(.5, .3)) - vnn(vW.xz * 5.6 - uTime * vec2(.4, .45));
          totalEmissiveRadiance += uShallow * under * smoothstep(.10, .0, abs(ca)) * .20;`)
    })
    this.slabs = new InstancedMesh(geo, mat, spots.length)
    const seeds = new Float32Array(spots.length * 3)
    const m4 = new Matrix4()
    spots.forEach(([x, z], i) => {
      this.slabs.setMatrixAt(i, m4.makeTranslation(x, 0, z))
      for (let k = 0; k < 3; k++) seeds[i * 3 + k] = Math.abs((Math.sin((x * 127.1 + z * 311.7 + k * 74.7) * 1.3) * 43758.5453) % 1)
    })
    geo.setAttribute('seed', new InstancedBufferAttribute(seeds, 3))
    this.slabs.receiveShadow = true
    this.slabs.frustumCulled = false
    this.root.add(this.slabs)

    // Nappe d'eau au-dessus des dalles basses
    const wmat = new ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { ...u, uSkyFront: shared.uSkyFront, uSkyEnv: shared.uSkyEnv, uSkyGain: shared.uSkyGain, uSunDir: shared.uSunDir, uSunCol: shared.uSunCol, uFogCol: shared.uFogCol, uFogSun: shared.uFogSun, uFogK: shared.uFogK },
      vertexShader: /* glsl */ `varying vec3 vW; uniform vec4 uWaveA, uWaveB;
        void main() { vec4 w = modelMatrix * vec4(position, 1.);
          w.y += uWaveB.y * exp(-pow((w.x - uWaveB.x) * 1.9, 2.)) * .22; vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `varying vec3 vW; uniform float uTime, uX; uniform vec3 uShallow, uFoam, uSunCol, uSea; uniform vec4 uCore, uWaveB, uParty; ${ATMOS} ${SKY}
        float hh(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float vnn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hh(i), hh(i + vec2(1, 0)), f.x), mix(hh(i + vec2(0, 1)), hh(i + vec2(1, 1)), f.x), f.y); }
        float H(vec2 p) { return vnn(p * 2.3 + vec2(-uTime * .8, uTime * .3)) * .6 + vnn(p * 5.1 + vec2(-uTime * 1.1, -uTime * .5)) * .3; }
        void main() {
          float e = .06; float h0 = H(vW.xz);
          vec3 n = normalize(vec3(h0 - H(vW.xz + vec2(e, 0.)), e * 3.2, h0 - H(vW.xz + vec2(0., e))));
          vec3 v = normalize(cameraPosition - vW);
          float fr = .03 + .97 * pow(1. - max(dot(n, v), 0.), 5.);
          vec3 r = reflect(-v, n); r.y = abs(r.y) + .02;
          vec3 sky = skyAt(normalize(r), 2.);
          // Quel que soit le ciel, l'eau garde la teinte de son camp
          sky = mix(sky, dot(sky, vec3(.3, .5, .2)) * mix(vec3(1.), uSea * 1.9, .62), .62);
          vec3 hv = normalize(uSunDir + v);
          float sp = pow(max(dot(n, hv), 0.), 260.) * 7.;
          float edge = uX + sin(vW.z * 3.1 + uTime * .9) * .14 + (vnn(vW.xz * 3. + uTime * .4) - .5) * .34;
          float wet = smoothstep(edge - .12, edge + .30, vW.x);
          float foam = exp(-pow((vW.x - edge - .10) * 7.5, 2.)) * (.45 + .75 * vnn(vW.xz * 11. - uTime * .7));
          foam += exp(-pow((vW.x - uWaveB.x) * 3., 2.)) * uWaveB.y * 1.3 * vnn(vW.xz * 9.);
          vec3 cp = uCore.xyz - vW; float cd = length(cp); vec3 cr = normalize(cp);
          float streak = pow(max(dot(r, cr), 0.), 70.) * 3.2 * uCore.w + .22 * uCore.w / (1. + cd * cd * 1.6);
          vec3 c = mix(uShallow * .55, sky, clamp(fr * 1.35 + .10, 0., 1.)) + uSunCol * sp + vec3(1., .93, .76) * streak;
          c = mix(c, uFoam, clamp(foam, 0., 1.) * .9);
          float a = clamp(.34 + fr * .9 + foam + streak * .25, 0., 1.) * wet;
          gl_FragColor = vec4(c, a);
        }`,
    })
    this.water = new Mesh(new PlaneGeometry(LANE * 2 + 0.1, LANE_Z * 2, 48, 1).rotateX(-Math.PI / 2), wmat)
    this.water.position.y = LANE_WATER_Y
    this.water.renderOrder = 2
    this.root.add(this.water)

    // Rives graduées : la lumière part du centre et remplit l'avance du meneur
    const box = new BoxGeometry(LANE * 2 + 0.16, 0.26, 0.2)
    const front = box.clone().translate(0, 0.08, LANE_Z + 0.08), back = box.clone().translate(0, 0.08, -LANE_Z - 0.08)
    const pos = [...front.attributes.position!.array, ...back.attributes.position!.array]
    const nor = [...front.attributes.normal!.array, ...back.attributes.normal!.array]
    const id0 = Array.from(front.index!.array), n0 = front.attributes.position!.count
    const rg = new BufferGeometry()
    rg.setAttribute('position', new Float32BufferAttribute(pos, 3))
    rg.setAttribute('normal', new Float32BufferAttribute(nor, 3))
    rg.setIndex([...id0, ...id0.map((i) => i + n0)])
    const rmat = new MeshStandardMaterial({ color: '#2b2f31', roughness: 0.42, metalness: 0.85 })
    patch(rmat, 'rail', u, (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec3 vNo;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position; vNo = normal;')
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec3 vNo; uniform float uX, uTime, uDanger; uniform vec3 uEarth, uSea; uniform vec4 uCore;')
        .replace('#include <emissivemap_fragment>', /* glsl */ `
          float gx = vW.x / ${LANE.toFixed(2)};
          float px = fwidth(gx) + 1e-5;
          float minor = 1. - smoothstep(.004, .004 + px, abs(fract(gx * 10. + .5) - .5) / 10.);
          float major = 1. - smoothstep(.009, .009 + px, abs(fract(gx * 2. + .5) - .5) / 2.);
          float zero = 1. - smoothstep(.016, .016 + px, abs(gx));
          float face = step(.5, vNo.y) + step(.5, vNo.z);
          float line = smoothstep(.030, .018, abs(vW.y - .085)) * step(.5, vNo.z);
          line = max(line, smoothstep(.045, .03, abs(abs(vW.z) - ${(LANE_Z + 0.08).toFixed(2)})) * step(.5, vNo.y));
          vec3 team = uX > 0. ? uEarth : uSea;
          float lead = step(0., gx * sign(uX + 1e-5)) * step(abs(gx), abs(uX) / ${LANE.toFixed(2)});
          float cursor = exp(-pow((vW.x - uX) * 9., 2.));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.80, .74, .62), max(minor * .55, major) * face * .8);
          totalEmissiveRadiance += line * (team * lead * 2.6 + vec3(.10, .095, .08)) + vec3(1., .93, .74) * (cursor * (line * 4.5 + face * .5)) * uCore.w;
          totalEmissiveRadiance += vec3(1., .93, .74) * zero * face * .25;`)
    })
    this.rails = new Mesh(rg, rmat)
    this.rails.receiveShadow = true
    this.root.add(this.rails)
  }

  setLook(l: LaneLook) {
    this.u.uStoneA.value.set(l.stone[0])
    this.u.uStoneB.value.set(l.stone[1])
    this.u.uDeep.value.set(l.deep)
    this.u.uShallow.value.set(l.shallow)
    this.u.uFoam.value.set(l.foam)
  }

  onEvent(e: GameEvent) {
    if (e.type === 'push') {
      const w = e.player === 0 ? this.u.uWaveA.value : this.u.uWaveB.value
      w.set(e.player === 0 ? -LANE - 0.4 : LANE + 0.4, 0.35 + e.power * 0.85, e.player === 0 ? 1 : -1, 0)
    } else if (e.type === 'round-over' && e.winner !== null) {
      this.party = 1
      this.partySide = e.winner === 0 ? 1 : -1
    } else if (e.type === 'countdown' || e.type === 'round-start') this.party = 0
  }

  reset() {
    this.u.uWaveA.value.y = this.u.uWaveB.value.y = this.u.uParty.value.x = this.party = 0
  }

  private wave(w: Vector4, coreX: number, dt: number) {
    if (w.y < 0.002) return
    w.x += w.z * 21 * dt
    w.y = damp(w.y, 0, (w.z > 0 ? w.x > coreX : w.x < coreX) ? 11 : 1.6, dt)
  }

  update(s: GameState, coreX: number, dt: number) {
    const u = this.u
    u.uX.value = coreX
    this.wave(u.uWaveA.value, coreX, dt)
    this.wave(u.uWaveB.value, coreX, dt)
    u.uParty.value.x = damp(u.uParty.value.x, s.phase === 'round-over' || s.phase === 'match-over' ? this.party : 0, 5, dt)
    u.uParty.value.y = this.partySide
  }

  dispose() {
    this.slabs.geometry.dispose()
    ;(this.slabs.material as MeshStandardMaterial).dispose()
    this.slabs.dispose()
    this.water.geometry.dispose()
    ;(this.water.material as ShaderMaterial).dispose()
    this.rails.geometry.dispose()
    ;(this.rails.material as MeshStandardMaterial).dispose()
    this.root.removeFromParent()
  }
}
