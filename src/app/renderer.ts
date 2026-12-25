import type { ArenaId, GameEvent, GameState, Quality } from '@/contracts'
import { createRenderer, type ArenaRenderer } from '@/render'

type Insets = Parameters<ArenaRenderer['setInsets']>[0]
type Source = Parameters<ArenaRenderer['setSource']>[0]

/** Contexte 3D perdu et non rendu au bout de ce délai : on passe en 2D. */
const LOST_MS = 1500
/** En qualité auto, moyenne d'image plus lente que SLOW_FRAME_MS pendant SLOW_MS : on passe en 2D. */
const SLOW_FRAME_MS = 50
const SLOW_MS = 6000

/** Essai sur un canvas jetable : évite les erreurs de Three.js quand WebGL 2 manque. */
function hasWebGL2(): boolean {
  const gl = document.createElement('canvas').getContext('webgl2')
  gl?.getExtension('WEBGL_lose_context')?.loseContext()
  return gl !== null
}

/** Réseau instable : quelques essais avant d'abandonner. */
async function load2D(tries = 5): Promise<typeof import('@/render2d')> {
  try {
    return await import('@/render2d')
  } catch (e) {
    if (tries <= 1) throw e
    await new Promise((r) => setTimeout(r, 1000))
    return load2D(tries - 1)
  }
}

export interface ResilientRenderer extends ArenaRenderer {
  readonly mode: '3d' | '2d'
  onMode(cb: (mode: '3d' | '2d') => void): () => void
}

/**
 * Rendu 3D quand l'appareil le permet, sinon Canvas 2D, y compris en cours de match.
 * `?render=2d` force la 2D pour les tests.
 */
export function createGameRenderer(canvas: HTMLCanvasElement): ResilientRenderer {
  let mode: '3d' | '2d' = '3d'
  let active: ArenaRenderer | null = null
  let swap: Promise<void> | null = null
  let disposed = false
  let offLost = () => {}
  let lostTimer = 0
  let slowMs = 0
  let average = 16
  const lostCbs = new Set<(l: boolean) => void>()
  const modeCbs = new Set<(m: '3d' | '2d') => void>()

  // Derniers réglages demandés, à rejouer sur le rendu de secours.
  let arena: ArenaId | null = null
  let view: 'menu' | 'match' = 'menu'
  let quality: Quality = 'auto'
  let reduced = false
  let shake = true
  let size: [number, number, number] | null = null
  let insets: Insets | null = null
  let source: Source = null

  const apply = (r: ArenaRenderer) => {
    r.setQuality(quality)
    r.setReducedMotion(reduced)
    r.setShake(shake)
    r.setView(view)
    if (size) r.resize(...size)
    if (insets) r.setInsets(insets)
    r.setSource(source)
  }

  const fallback = (why: unknown): Promise<void> => {
    if (disposed) return Promise.resolve()
    swap ??= (async () => {
      console.info('Rendu 2D de secours :', why instanceof Error ? why.message : why)
      mode = '2d'
      clearTimeout(lostTimer)
      offLost()
      const old = active
      active = null
      try {
        old?.dispose()
      } catch {
        // Un contexte déjà perdu peut refuser d'être libéré.
      }
      const { createRenderer2D } = await load2D()
      if (disposed) return
      // Un canvas qui a eu un contexte WebGL ne peut plus servir en 2D.
      const flat = canvas.cloneNode(false) as HTMLCanvasElement
      canvas.after(flat)
      canvas.style.display = 'none'
      active = createRenderer2D(flat)
      apply(active)
      if (arena) await active.setArena(arena)
      lostCbs.forEach((cb) => cb(false))
      modeCbs.forEach((cb) => cb('2d'))
    })()
    return swap
  }

  const watchSpeed = (frameMs: number) => {
    if (mode !== '3d' || quality !== 'auto' || document.hidden) return
    average += (frameMs - average) * 0.05
    slowMs = average > SLOW_FRAME_MS ? slowMs + frameMs : 0
    if (slowMs > SLOW_MS) void fallback('appareil trop lent pour la 3D')
  }

  if (new URLSearchParams(location.search).get('render') === '2d') void fallback('demandé par l’adresse')
  else if (!hasWebGL2()) void fallback('WebGL 2 absent')
  else {
    try {
      active = createRenderer(canvas)
      active.ready.catch(fallback)
      offLost = active.onLost((lost) => {
        clearTimeout(lostTimer)
        if (lost) lostTimer = window.setTimeout(() => void fallback('contexte 3D perdu'), LOST_MS)
        lostCbs.forEach((cb) => cb(lost))
      })
    } catch (e) {
      void fallback(e)
    }
  }

  return {
    get mode() {
      return mode
    },
    onMode(cb) {
      modeCbs.add(cb)
      return () => modeCbs.delete(cb)
    },
    get ready() {
      return swap ?? active!.ready.catch(fallback)
    },
    get lost() {
      return active?.lost ?? false
    },
    get arena() {
      return active?.arena ?? null
    },
    onLost(cb) {
      lostCbs.add(cb)
      return () => lostCbs.delete(cb)
    },
    async setArena(id) {
      arena = id
      if (swap) await swap
      try {
        await active?.setArena(id)
      } catch (e) {
        if (mode === '2d') throw e
        await fallback(e)
      }
    },
    render(prev: GameState, state: GameState, alpha: number, frameMs: number) {
      watchSpeed(frameMs)
      active?.render(prev, state, alpha, frameMs)
    },
    onEvent(e: GameEvent) {
      active?.onEvent(e)
    },
    setView(v) {
      view = v
      active?.setView(v)
    },
    setQuality(q) {
      quality = q
      active?.setQuality(q)
    },
    setReducedMotion(on) {
      reduced = on
      active?.setReducedMotion(on)
    },
    setShake(on) {
      shake = on
      active?.setShake(on)
    },
    setInsets(i) {
      insets = i
      active?.setInsets(i)
    },
    setSource(s) {
      source = s
      active?.setSource(s)
    },
    coreOnScreen: (out) => active?.coreOnScreen(out) ?? out,
    resize(w, h, dpr) {
      size = [w, h, dpr]
      active?.resize(w, h, dpr)
    },
    stats: () => active?.stats() ?? { drawCalls: 0, triangles: 0, geometries: 0, textures: 0, quality: mode },
    dispose() {
      disposed = true
      clearTimeout(lostTimer)
      offLost()
      active?.dispose()
      active = null
    },
  }
}
