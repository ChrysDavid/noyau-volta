import type { BufferGeometry, IUniform, Material, Object3D, Texture, WebGLProgramParametersWithUniforms } from 'three'

export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x)
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
/** Rapprochement exponentiel, indépendant de la cadence. */
export const damp = (a: number, b: number, rate: number, dt: number) => lerp(a, b, 1 - Math.exp(-rate * dt))

/** Ressort amorti, mis à jour sur place. */
export class Spring {
  v = 0
  constructor(
    public x = 0,
    private k = 120,
    private c = 14,
  ) {}
  step(target: number, dt: number) {
    // Deux demi-pas : stable jusqu'à 30 images/s
    const h = dt / 2
    for (let i = 0; i < 2; i++) {
      this.v += ((target - this.x) * this.k - this.v * this.c) * h
      this.x += this.v * h
    }
    return this.x
  }
  kick(v: number) {
    this.v += v
  }
  set(x: number) {
    this.x = x
    this.v = 0
  }
}

export type Uniforms = Record<string, IUniform>

/** Injecte uniformes et GLSL dans un matériau standard de three. */
export function patch(m: Material, key: string, uniforms: Uniforms, edit: (s: WebGLProgramParametersWithUniforms) => void) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms)
    edit(s)
  }
  m.customProgramCacheKey = () => key
}

const texturesOf = (m: Material) => Object.values(m).filter((v): v is Texture => !!v && (v as Texture).isTexture === true)

/** Libère géométries, matériaux et textures d'une branche. */
export function release(root: Object3D, keep?: ReadonlySet<unknown>) {
  root.traverse((o) => {
    const mesh = o as { geometry?: BufferGeometry; material?: Material | Material[] }
    if (mesh.geometry && !keep?.has(mesh.geometry)) mesh.geometry.dispose()
    for (const m of [mesh.material ?? []].flat()) {
      if (keep?.has(m)) continue
      for (const t of texturesOf(m)) if (!keep?.has(t)) t.dispose()
      const u = (m as { uniforms?: Uniforms }).uniforms
      if (u) for (const { value } of Object.values(u)) if (value?.isTexture && !keep?.has(value)) value.dispose()
      m.dispose()
    }
  })
  root.removeFromParent()
}
