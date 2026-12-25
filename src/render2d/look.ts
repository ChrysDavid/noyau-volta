import type { ArenaId } from '@/contracts'
import type { Hide } from './champion'
import { hex, rgb } from './paint'

/** Couleurs des deux champions, en lumière neutre. Reprises des modèles 3D. */
const EARTH: Hide = {
  base: '#d2622f', light: '#ee9152', shade: '#a3431f', deep: '#74290f', soft: '#d2622f', softShade: '#a3431f', ink: '#2a0f0b',
  metal: '#2b2422', metalLight: '#5a4a3e', copper: '#c77b43', ivory: '#fbf1dc', ivoryShade: '#d8bc8c', glow: '#ffab4a', hot: '#fff0c0', iris: '#ffb52e',
}
const WATER: Hide = {
  base: '#5b97a0', light: '#8cc3c2', shade: '#37707f', deep: '#1d4a5a', soft: '#e3a593', softShade: '#bc7c75', ink: '#08222a',
  metal: '#0f3b3c', metalLight: '#2c6a64', copper: '#f0826b', ivory: '#fbf6e6', ivoryShade: '#cfc4a4', glow: '#22c3bc', hot: '#d8fff6', iris: '#4ff0e0',
}

/** L'arbitre : ni terre ni eau, un pelage de sable taché. */
const JUDGE: Hide = {
  base: '#d99d55', light: '#efc27a', shade: '#ab6c33', deep: '#4f2e1f', soft: '#f4dcae', softShade: '#cda36c', ink: '#22110b',
  metal: '#2b2422', metalLight: '#6b5846', copper: '#d9704c', ivory: '#fbf1dc', ivoryShade: '#d8bc8c', glow: '#ffdf8c', hot: '#fff6d8', iris: '#f7d774',
}

/** Lumière d'une arène sur les personnages : une couleur multipliée, puis un voile. */
export interface Tint {
  mul: string
  veil: string
  amount: number
}
/** Ce qui éclaire ne prend pas la teinte de l'heure. */
const LIT = new Set<keyof Hide>(['glow', 'hot', 'iris', 'ink'])
const apply = (hide: Hide, { mul, veil, amount }: Tint): Hide => {
  const m = rgb(mul), v = rgb(veil), out = { ...hide }
  for (const k of Object.keys(hide) as (keyof Hide)[]) {
    if (LIT.has(k)) continue
    const c = rgb(hide[k])
    const [r, g, b] = c.map((x, i) => ((x * m[i]!) / 255) * (1 - amount) + v[i]! * amount)
    out[k] = hex([r!, g!, b!])
  }
  return out
}
export const TINT: Record<ArenaId, Tint> = {
  vonkoro: { mul: '#fffaf0', veil: '#ffdf9e', amount: 0.04 },
  bassam: { mul: '#fff0e6', veil: '#ff9e7a', amount: 0.07 },
  ebrie: { mul: '#e2d4f0', veil: '#5a4a9a', amount: 0.1 },
}
export const hides = (arena: ArenaId): readonly [Hide, Hide] => [apply(EARTH, TINT[arena]), apply(WATER, TINT[arena])]
export const judge = (arena: ArenaId): Hide => apply(JUDGE, TINT[arena])
