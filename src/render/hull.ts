import { Color, Mesh, MeshStandardMaterial, Vector2, type BufferGeometry } from 'three'
import hullUrl from '@/art/models/hull.glb?url'
import type { GameEvent, GameState } from '@/contracts'
import { loadModel } from './assets'
import { CHAMPION_X, TEAM } from './layout'
import type { Shared } from './shared'
import { damp, patch } from './util'

export interface HullLook {
  /** Teintes multiplicatives du bois et du métal, puissance du liseré. */
  wood: string
  metal: string
  glow: number
}

/** Coque commune aux trois arènes : pont en bois, deux socles, liseré de lumière qui réagit au jeu. */
export class Hull {
  mesh!: Mesh
  private u
  private flash = 0

  constructor(shared: Shared) {
    this.u = {
      uTime: shared.uTime, uCore: shared.uCore, uWood: { value: new Color() }, uMetal: { value: new Color() }, uGlowK: { value: 1 }, uFlash: { value: 0 }, uSide: { value: 0 },
      uEarth: { value: new Color(TEAM[0]) }, uSea: { value: new Color(TEAM[1]) }, uCharge: { value: new Vector2() },
    }
  }

  async load() {
    const g = await loadModel(hullUrl)
    let geo!: BufferGeometry
    g.scene.traverse((o) => {
      if ((o as Mesh).isMesh) {
        o.updateWorldMatrix(true, false)
        geo = (o as Mesh).geometry
        geo.userData.m = o.matrixWorld.clone()
      }
    })
    const m = new MeshStandardMaterial({ vertexColors: true, metalness: 1, roughness: 1 })
    patch(m, 'hull', this.u, (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec2 vMat; varying vec3 vWN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.)).xyz; vMat = uv; vWN = normal;')
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', /* glsl */ `#include <common>
          varying vec3 vW; varying vec2 vMat; varying vec3 vWN; uniform float uTime, uGlowK, uFlash, uSide; uniform vec3 uWood, uMetal, uEarth, uSea; uniform vec4 uCore; uniform vec2 uCharge;
          float h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
          float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
          float plankN, seam, pad, ringK;`)
        .replace('#include <color_fragment>', /* glsl */ `
          vec3 base = vColor.rgb * vColor.rgb;
          float isMetal = vMat.x, up = smoothstep(.6, .9, vWN.y) * (1. - step(.5, isMetal));
          // Pont : lames dans la longueur, joints sombres, veinage
          float pw = .235; float row = floor(vW.z / pw + .5); float fz = abs(fract(vW.z / pw + .5) - .5) * 2.;
          float len = 2.9; float off = h2(vec2(row, 3.)) * len; float col = floor((vW.x + off) / len); float fx = abs(fract((vW.x + off) / len) - .5) * 2.;
          float px = fwidth(vW.z) / pw * 2., pxx = fwidth(vW.x) / len * 2.;
          seam = max(smoothstep(.93 - px, .97 + px * .5, fz), smoothstep(.988 - pxx, .996 + pxx, fx)) * up;
          float id = h2(vec2(row, col + 7.));
          float grain = n2(vec2(vW.x * 2.2 + id * 40., vW.z * 34. + id * 9.)) * .6 + n2(vec2(vW.x * 7. + id * 11., vW.z * 90.)) * .4;
          vec3 wood = base * uWood * mix(1., (.74 + .44 * id) * (.82 + .36 * grain), up);
          wood = mix(wood, wood * (.86 + .28 * n2(vec2(vW.x * 1.7, vW.y * 60.))), 1. - up);
          // Socles des champions : terre battue a gauche, pierre mouillee a droite
          vec2 pc = vec2(abs(vW.x) - ${CHAMPION_X.toFixed(2)}, vW.z); float pr = length(pc * vec2(.94, 1.06)); float sd = step(0., vW.x);
          pad = smoothstep(1.54, 1.52, pr) * up; ringK = smoothstep(.035, .012, abs(pr - 1.58)) * up;
          float ge = n2(vW.xz * 7.) * .5 + n2(vW.xz * 19.) * .5;
          vec3 earth = mix(vec3(.33, .115, .05), vec3(.52, .23, .11), ge) * dot(base, vec3(2.2));
          float crack = smoothstep(.06, .0, abs(n2(vW.xz * 3.1) - n2(vW.xz * 3.1 + 5.)));
          earth *= 1. - .35 * crack;
          vec3 sea = mix(vec3(.030, .075, .085), vec3(.075, .15, .155), ge) * dot(base, vec3(2.2));
          wood = mix(wood * (1. - .72 * seam), mix(earth, sea, sd), pad);
          diffuseColor.rgb = mix(wood, base * uMetal, isMetal);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.05), ringK);`)
        .replace('#include <roughnessmap_fragment>', /* glsl */ `
          float roughnessFactor = mix(vMat.y, vMat.y * (.8 + .4 * grain), up);
          roughnessFactor = mix(roughnessFactor, mix(.95, .16 + .3 * ge, sd), pad); roughnessFactor = mix(roughnessFactor, .4, ringK);`)
        .replace('#include <metalnessmap_fragment>', `float metalnessFactor = isMetal * (1. - pad);`)
        .replace('#include <emissivemap_fragment>', /* glsl */ `
          float lit = step(.5, vColor.a);
          vec3 team = mix(uEarth, uSea, smoothstep(-.35, .35, vW.x - uCore.x));
          float near = exp(-pow((vW.x - uCore.x) * .55, 2.));
          float ch = mix(uCharge.x, uCharge.y, sd);
          vec3 li = mix(team * (1. + .8 * near), vec3(1., .94, .78) * 2.2, near * .55) * uGlowK;
          float chase = pow(max(0., sin(abs(vW.x) * 1.4 + uTime * 9.)), 6.);
          vec3 win = uSide < 0. ? uEarth : uSea;
          li = mix(li, win * (1. + 4. * chase), clamp(uFlash, 0., 1.));
          diffuseColor.rgb *= 1. - lit;
          totalEmissiveRadiance += li * lit * 1.35;
          totalEmissiveRadiance += mix(uEarth, uSea, sd) * ringK * (.30 + 2.6 * ch) * uGlowK;`)
    })
    this.mesh = new Mesh(geo, m)
    this.mesh.applyMatrix4(geo.userData.m)
    this.mesh.receiveShadow = true
    this.mesh.frustumCulled = false
  }

  setLook(l: HullLook) {
    this.u.uWood.value.set(l.wood)
    this.u.uMetal.value.set(l.metal)
    this.u.uGlowK.value = l.glow
  }

  onEvent(e: GameEvent) {
    if (e.type === 'round-over' && e.winner !== null) {
      this.flash = 1
      this.u.uSide.value = e.winner === 0 ? -1 : 1
    }
    if (e.type === 'countdown') this.flash = 0
  }

  reset() {
    this.flash = this.u.uFlash.value = 0
    this.u.uCharge.value.set(0, 0)
  }

  update(s: GameState, dt: number) {
    this.u.uFlash.value = damp(this.u.uFlash.value, this.flash, 6, dt)
    const c = this.u.uCharge.value
    c.x = damp(c.x, s.players[0].power, 10, dt)
    c.y = damp(c.y, s.players[1].power, 10, dt)
  }

  dispose() {
    this.mesh?.geometry.dispose()
    ;(this.mesh?.material as MeshStandardMaterial | undefined)?.dispose()
    this.mesh?.removeFromParent()
  }
}
