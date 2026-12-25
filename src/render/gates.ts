import { BufferGeometry, Color, Float32BufferAttribute, MathUtils, Mesh, MeshStandardMaterial } from 'three'
import type { GameEvent, GameState } from '@/contracts'
import { CORE_Y, LANE, TEAM } from './layout'
import type { Shared } from './shared'
import { damp, patch, smooth } from './util'

const RADIUS = 1.3
/** Profil de l'anneau, dans le plan (rayon, axe) : biseau vers l'intérieur, là où court la lumière. */
const PROFILE: [number, number, number][] = [
  [-0.055, 0.03, 1], [-0.055, -0.03, 1], [-0.025, -0.085, 0], [0.04, -0.085, 0], [0.065, -0.05, 0], [0.065, 0.05, 0], [0.04, 0.085, 0], [-0.025, 0.085, 0],
]

function ring(x: number, side: number, out: { p: number[]; n: number[]; g: number[]; i: number[] }) {
  // Arc ouvert vers la caméra : il passe derrière la piste et ne coupe jamais le visage des champions
  const seg = 48, start = MathUtils.degToRad(62), span = MathUtils.degToRad(206)
  const m = PROFILE.length
  for (let k = 0; k < m; k++) {
    const a = PROFILE[k]!, b = PROFILE[(k + 1) % m]!
    const nr = -(b[1] - a[1]), na = b[0] - a[0], nl = Math.hypot(nr, na)
    const base = out.p.length / 3
    for (let s = 0; s <= seg; s++) {
      const t = start + (span * s) / seg, c = Math.cos(t), v = Math.sin(t)
      // Renfort crénelé tous les huitièmes : silhouette mécanique
      const cog = Math.abs(((s / seg) * 8) % 1 - 0.5) < 0.13 ? 0.035 : 0
      for (const q of [a, b]) {
        // Les deux bouts s'affinent
        const end = Math.min(1, Math.sin((s / seg) * Math.PI) * 5 + 0.25)
        const r = RADIUS + q[0] * end + (q[0] > 0 ? cog : 0)
        out.p.push(x + q[1] * end, CORE_Y + v * r, c * r)
        out.n.push((na / nl) * -1, (v * nr) / nl, (c * nr) / nl)
        out.g.push(a[2] * b[2], s / seg, side)
      }
    }
    for (let s = 0; s < seg; s++) {
      const q = base + s * 2
      out.i.push(q, q + 1, q + 3, q, q + 3, q + 2)
    }
  }
}

/** Les deux portes : le noyau doit les franchir. Elles s'éveillent quand le danger approche. */
export class Gates {
  readonly mesh: Mesh
  private flash = [0, 0]
  private u = {
    uTime: { value: 0 }, uA: { value: 0 }, uB: { value: 0 }, uFlashA: { value: 0 }, uFlashB: { value: 0 },
    uEarth: { value: new Color(TEAM[0]) }, uSea: { value: new Color(TEAM[1]) },
  }

  constructor(shared: Shared) {
    this.u.uTime = shared.uTime
    const o = { p: [] as number[], n: [] as number[], g: [] as number[], i: [] as number[] }
    ring(-LANE - 0.05, 0, o)
    ring(LANE + 0.05, 1, o)
    const geo = new BufferGeometry()
    geo.setAttribute('position', new Float32BufferAttribute(o.p, 3))
    geo.setAttribute('normal', new Float32BufferAttribute(o.n, 3))
    geo.setAttribute('gk', new Float32BufferAttribute(o.g, 3))
    geo.setIndex(o.i)
    const mat = new MeshStandardMaterial({ color: '#23282a', metalness: 0.25, roughness: 0.62, side: 2, envMapIntensity: 0.7 })
    patch(mat, 'gate', this.u, (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 gk; varying vec3 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = gk;')
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vG; uniform float uTime, uA, uB, uFlashA, uFlashB; uniform vec3 uEarth, uSea;')
        .replace('#include <emissivemap_fragment>', /* glsl */ `
          float side = step(.5, vG.z); float danger = mix(uA, uB, side), fl = mix(uFlashA, uFlashB, side);
          vec3 team = mix(uEarth, uSea, side); vec3 rival = mix(uSea, uEarth, side);
          float run = fract(vG.y * 9. - uTime * (.25 + danger * 2.2));
          // Danger : trame hachuree qui defile, en plus de la couleur
          float hatch = smoothstep(.42, .50, abs(run - .5) * 2. - .02);
          float beat = .6 + .4 * sin(uTime * 13.);
          vec3 g = team * (.55 + .35 * smoothstep(.75, 1., run)) * (1. - danger) + rival * danger * (1. + 2.2 * hatch * beat);
          g += (vec3(1., .94, .78) * 3. + rival) * fl;
          totalEmissiveRadiance += g * vG.x * 1.5;`)
    })
    this.mesh = new Mesh(geo, mat)
    this.mesh.castShadow = true
  }

  onEvent(e: GameEvent) {
    if (e.type === 'round-over' && e.winner !== null) this.flash[e.winner === 0 ? 1 : 0] = 1.4
  }

  reset() {
    this.flash[0] = this.flash[1] = this.u.uA.value = this.u.uB.value = 0
  }

  update(s: GameState, dt: number) {
    const x = s.core.position, on = s.phase === 'playing' ? 1 : 0
    this.u.uA.value = damp(this.u.uA.value, on * smooth(0.45, 0.85, -x), 8, dt)
    this.u.uB.value = damp(this.u.uB.value, on * smooth(0.45, 0.85, x), 8, dt)
    this.u.uFlashA.value = this.flash[0] = damp(this.flash[0]!, 0, 1.8, dt)
    this.u.uFlashB.value = this.flash[1] = damp(this.flash[1]!, 0, 1.8, dt)
  }

  dispose() {
    this.mesh.geometry.dispose()
    ;(this.mesh.material as MeshStandardMaterial).dispose()
    this.mesh.removeFromParent()
  }
}
