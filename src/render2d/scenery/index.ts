import type { ArenaId } from '@/contracts'
import type { G } from '../paint'
import type { Area } from '../view'
import { bassam } from './bassam'
import { ebrie } from './ebrie'
import { grain, Pen, sheet, toss } from './kit'
import type { Field, Scenery } from './types'
import { vonkoro } from './vonkoro'

export type { Scenery } from './types'
export const SCENERY: Record<ArenaId, Scenery> = { vonkoro, bassam, ebrie }

/** Morceau de feuille à recopier : le reste est vide et ne coûte rien. */
interface Patch {
  x: number
  y: number
  w: number
  h: number
}
export interface Layer {
  readonly canvas: HTMLCanvasElement
  /** Position du coin de la feuille à l'écran, sans parallaxe. */
  readonly x: number
  readonly y: number
  readonly patches: readonly Patch[]
}
export interface Backdrop {
  readonly back: Layer
  readonly near: Layer
  readonly fore: Layer
}
/** Marges de parallaxe de chaque plan, en unités de décor. */
const MARGIN = { back: 1.6, near: 3.4, fore: 5 } as const
/** Débord vertical du fond : de quoi suivre le passage du menu au match. */
export const SLACK = 3

/** Rend la main au navigateur entre deux étapes : l'écran reste fluide pendant la peinture. */
const breathe = () => new Promise<void>((done) => setTimeout(done, 0))

export function discard(b: Backdrop | null) {
  if (b) for (const l of [b.back, b.near, b.fore]) toss(l.canvas)
}

/** Peint le décor hors écran. Renvoie null si `alive` devient faux en route. */
export async function paint(s: Scenery, a: Area, alive: () => boolean): Promise<Backdrop | null> {
  const done: HTMLCanvasElement[] = []
  let last = performance.now()
  const make = async (kind: keyof typeof MARGIN, top: number, bottom: number): Promise<Layer | null> => {
    const m = Math.ceil(MARGIN[kind] * a.u), x = -m, w = a.w + m * 2
    const c = sheet(w, bottom - top)
    done.push(c)
    const g = c.getContext('2d', { alpha: kind !== 'back' }) as G
    g.setTransform(a.u, 0, 0, a.u, a.w / 2 - x, a.horizon - top)
    const field: Field = { half: a.half, wide: a.half + MARGIN[kind] + 1, up: a.horizon / a.u, down: (a.h - a.horizon) / a.u, deck: (a.deck - a.horizon) / a.u }
    for (const [i, step] of s[kind].entries()) {
      if (performance.now() - last > 10) {
        await breathe()
        last = performance.now()
      }
      if (!alive()) return null
      const pen = new Pen(g, s.seed * 977 + i * 131 + kind.length, s.shadow)
      g.save()
      step(pen, field)
      g.restore()
    }
    if (kind === 'back') {
      g.setTransform(1, 0, 0, 1, 0, 0)
      grain(g, c.width, c.height, s.seed, s.light, s.dark)
    }
    return { canvas: c, x, y: top, patches: [{ x: 0, y: 0, w: c.width, h: c.height }] }
  }
  const v = Math.ceil(SLACK * a.u)
  const back = await make('back', -v, Math.ceil(Math.min(a.deck + 4 * a.u, a.h)) + v)
  const near = back && (await make('near', 0, Math.ceil(Math.min(a.deck + 6 * a.u, a.h))))
  const fore = near && (await make('fore', Math.floor(Math.max(a.h - 26 * a.u, 0)), a.h))
  if (!back || !near || !fore) {
    done.forEach(toss)
    return null
  }
  return { back, near, fore }
}
