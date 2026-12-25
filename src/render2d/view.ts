import type { ArenaRenderer, CueName } from '@/render'
import { CORE_Y, VIEW_HALF } from '@/render/layout'
import { clamp, lerp } from '@/render/util'

export type Insets = Parameters<ArenaRenderer['setInsets']>[0]

/** Un cadrage, en pixels du canvas. */
export interface Shot {
  /** Pixels par mètre. */
  s: number
  cx: number
  /** Hauteur à l'écran du pont, où sont posés les pieds. */
  deck: number
  /** Hauteur à l'écran du noyau. */
  core: number
}

/** Hauteur de scène à montrer en match, et hauteur d'un champion au menu (mètres). */
const TALL = 5.6
const BUST = 2.72
/** Demi-largeur montrée au menu. */
const MENU_HALF = 7.9

/** Garde toujours les deux champions, les portiques et le noyau dans l'espace laissé libre par l'interface. */
export function matchShot(w: number, h: number, i: Insets): Shot {
  const fw = 1 - i.left - i.right, fh = 1 - i.top - i.bottom
  const s = Math.min((w * fw) / (2 * VIEW_HALF), (h * fh) / TALL)
  const deck = (i.top + fh / 2) * h + 1.75 * s
  return { s, cx: (i.left + fw / 2) * w, deck, core: deck - CORE_Y * s }
}
/** Au menu, le noyau flotte entre les deux mots du titre ; les champions attendent dessous. */
export function menuShot(w: number, h: number, i: Insets): Shot {
  const title = Math.min(w * 0.112, h * 0.22), core = h * (h > w ? 0.3 : 0.34), low = core + title * 0.47 + h * 0.016
  const wide = (w * (1 - i.left - i.right)) / (2 * MENU_HALF)
  const deck = Math.min(h * 0.715, Math.max(low + wide * BUST + h * 0.05, h * 0.56))
  return { s: Math.min(wide, (deck - low) / BUST), cx: (0.5 + (i.left - i.right) / 2) * w, deck, core }
}
/** Plans de mise en scène de la 3D, à plat : introduction et victoire, jamais pendant une manche. */
const CUES: Record<Exclude<CueName, 'wide'>, { x: number; lift: number; tall: number; half: number }> = {
  earth: { x: -5.1, lift: 1.38, tall: 3.5, half: 3.1 },
  water: { x: 5.1, lift: 1.3, tall: 3.5, half: 3.1 },
  referee: { x: 0, lift: 2.45, tall: 3.4, half: 2.7 },
  winEarth: { x: -2.9, lift: 1.7, tall: 4.7, half: 5.4 },
  winWater: { x: 2.9, lift: 1.7, tall: 4.7, half: 5.4 },
}
export function cueShot(name: CueName, w: number, h: number, i: Insets): Shot {
  if (name === 'wide') return matchShot(w, h, i)
  const { x, lift, tall, half } = CUES[name], fw = 1 - i.left - i.right, fh = 1 - i.top - i.bottom
  const s = Math.min((w * fw) / (2 * half), (h * fh) / tall), deck = (i.top + fh / 2) * h + lift * s
  return { s, cx: (i.left + fw / 2) * w - x * s, deck, core: deck - CORE_Y * s }
}
/** Suit `to` en douceur, et s'y pose exactement : un cadrage immobile se garde en image. */
export function glide(from: Shot, to: Shot, k: number): Shot {
  const at = blend(from, to, k)
  return Math.max(Math.abs(at.s - to.s), Math.abs(at.cx - to.cx), Math.abs(at.deck - to.deck)) < 0.4 ? to : at
}
export const blend = (a: Shot, b: Shot, t: number): Shot => ({ s: lerp(a.s, b.s, t), cx: lerp(a.cx, b.cx, t), deck: lerp(a.deck, b.deck, t), core: lerp(a.core, b.core, t) })

/** Ce que le décor doit savoir de l'écran. Ne dépend que de sa taille : il n'est peint qu'une fois, menu et match confondus. */
export interface Area {
  w: number
  h: number
  /** Unité de dessin du décor, en pixels. */
  u: number
  horizon: number
  /** Pont et échelle du cadrage de match ordinaire. */
  deck: number
  s: number
  half: number
}
export function backdrop(w: number, h: number): Area {
  const { s, deck } = matchShot(w, h, { top: 0.03, bottom: 0.06, left: 0, right: 0 }), u = Math.max(s / 11, h / 150)
  return { w, h, u, s, deck, horizon: Math.round(clamp(deck - 2.5 * Math.max(s, u * 7), h * 0.2, h * 0.62)), half: w / 2 / u }
}
