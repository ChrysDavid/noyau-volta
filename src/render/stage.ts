import { EquirectangularReflectionMapping, MathUtils, PMREMGenerator, RepeatWrapping, UVMapping, type Group, type Texture, type WebGLRenderer, type WebGLRenderTarget } from 'three'
import type { ArenaId } from '@/contracts'
import { ARENAS, type ArenaLook } from './arenas'
import { loadColor } from './assets'
import { buildSet, type ArenaSet } from './sets'
import type { Shared } from './shared'
import { release } from './util'

/** Tout ce qui appartient à une arène et part avec elle. */
export interface Stage {
  id: ArenaId
  look: ArenaLook
  root: Group
  set: ArenaSet
  env: WebGLRenderTarget
  textures: Texture[]
  keep: ReadonlySet<unknown>
}

export const sunVector = ([az, el]: [number, number], out: { set(x: number, y: number, z: number): unknown }) => {
  const a = MathUtils.degToRad(az), e = MathUtils.degToRad(el)
  out.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e))
}

export async function loadStage(id: ArenaId, gl: WebGLRenderer, shared: Shared, detail: Texture): Promise<Stage> {
  const look = ARENAS[id]
  const [front, sphere, set] = await Promise.all([loadColor(look.sky[0], 1), loadColor(look.sky[1], 1), buildSet(id, shared, detail)])
  sphere.wrapS = RepeatWrapping
  // Lumière d'ambiance filtrée depuis le vrai ciel de l'arène
  const pm = new PMREMGenerator(gl)
  sphere.mapping = EquirectangularReflectionMapping
  const env = pm.fromEquirectangular(sphere)
  sphere.mapping = UVMapping
  pm.dispose()
  return { id, look, root: set.root, set, env, textures: [front, sphere, set.shore], keep: new Set([detail]) }
}

export function applyLook(s: Stage, shared: Shared) {
  const l = s.look
  shared.uSkyFront.value = s.textures[0]!
  shared.uSkyEnv.value = s.textures[1]!
  shared.uSkyGain.value = l.skyGain
  sunVector(l.sun, shared.uSunDir.value)
  shared.uSunCol.value.set(l.sunDisc.color).multiplyScalar(l.sunDisc.power)
  shared.uFogCol.value.set(l.fog.color)
  shared.uFogSun.value.set(l.fog.sun)
  shared.uFogK.value.set(l.fog.density, l.fog.fall, l.fog.max, 5)
  shared.uLamp.value = l.lamp
  shared.uWind.value = l.wind
}

export function disposeStage(s: Stage) {
  // La texture de détail appartient au moteur, pas à l'arène
  release(s.root, s.keep)
  s.env.dispose()
  s.textures.forEach((t) => t.dispose())
}
