import type { InputAdapter, KeyBindings, PlayerAction, PlayerId } from '@/contracts'

export interface InputTargets {
  readonly window?: EventTarget | null
  readonly document?: (EventTarget & { readonly activeElement?: unknown; readonly hidden?: boolean }) | null
}

interface KeyChargeSource {
  readonly kind: 'key'
  readonly code: string
}

interface PointerChargeSource {
  readonly kind: 'pointer'
  readonly button: BoundButton
  readonly pointerId: number
}

type ChargeSource = KeyChargeSource | PointerChargeSource

interface BoundButton {
  readonly el: HTMLElement
  readonly player: PlayerId
  readonly button: 'charge' | 'parry'
  activePointerId: number | null
  readonly detach: () => void
}

interface KeyboardLikeEvent extends Event {
  readonly code?: string
  readonly repeat?: boolean
}

interface PointerLikeEvent extends Event {
  readonly pointerId?: number
  readonly pointerType?: string
  readonly button?: number
}

const DEFAULT_BINDINGS: KeyBindings = {
  charge: ['KeyA', 'ArrowLeft'],
  parry: ['KeyS', 'ArrowDown'],
}

function isEditableElement(el: unknown): boolean {
  if (!el || typeof el !== 'object') return false
  const node = el as {
    tagName?: unknown
    isContentEditable?: unknown
    getAttribute?: (name: string) => string | null
  }
  if (typeof node.tagName === 'string') {
    const tag = node.tagName.toUpperCase()
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  }
  if (node.isContentEditable === true) return true
  if (typeof node.getAttribute === 'function') {
    const ce = node.getAttribute('contenteditable')
    if (ce === '' || ce === 'true' || ce === 'plaintext-only') return true
  }
  return false
}

export function createInput(targets?: InputTargets): InputAdapter {
  const win: EventTarget | null =
    targets && 'window' in targets
      ? (targets.window ?? null)
      : typeof globalThis !== 'undefined' && 'window' in globalThis
        ? (globalThis.window as EventTarget)
        : null

  const doc: (EventTarget & { readonly activeElement?: unknown; readonly hidden?: boolean }) | null =
    targets && 'document' in targets
      ? (targets.document ?? null)
      : typeof globalThis !== 'undefined' && 'document' in globalThis
        ? (globalThis.document as EventTarget & { readonly activeElement?: unknown; readonly hidden?: boolean })
        : null

  let bindings: KeyBindings = {
    charge: [...DEFAULT_BINDINGS.charge] as [string, string],
    parry: [...DEFAULT_BINDINGS.parry] as [string, string],
  }
  const humans = new Set<PlayerId>([0, 1])
  let enabled = false
  let disposed = false

  const queue: PlayerAction[] = []
  const chargeSource: [ChargeSource | null, ChargeSource | null] = [null, null]
  const boundButtons = new Set<BoundButton>()

  const resolveKey = (code: string): { player: PlayerId; button: 'charge' | 'parry' } | null => {
    for (const p of [0, 1] as const) {
      if (bindings.charge[p] === code) return { player: p, button: 'charge' }
      if (bindings.parry[p] === code) return { player: p, button: 'parry' }
    }
    return null
  }

  const isTypingInField = (event: Event): boolean => {
    if (doc && isEditableElement(doc.activeElement)) return true
    if (isEditableElement(event.target)) return true
    return false
  }

  const cancelAllActiveCharges = (emitEvents: boolean): void => {
    for (const p of [0, 1] as const) {
      if (chargeSource[p] !== null) {
        chargeSource[p] = null
        if (emitEvents && enabled && humans.has(p)) {
          queue.push({ player: p, type: 'chargeCancel' })
        }
      }
    }
    for (const b of boundButtons) {
      b.activePointerId = null
    }
  }

  const onKeyDown = (raw: Event): void => {
    if (disposed || !enabled) return
    const e = raw as KeyboardLikeEvent
    const code = e.code
    if (!code) return
    if (isTypingInField(e)) return

    const match = resolveKey(code)
    if (!match || !humans.has(match.player)) return

    e.preventDefault()
    if (e.repeat) return

    const p = match.player
    if (match.button === 'charge') {
      if (chargeSource[p] === null) {
        chargeSource[p] = { kind: 'key', code }
        queue.push({ player: p, type: 'chargeStart' })
      }
    } else {
      if (chargeSource[p] !== null) {
        chargeSource[p] = null
      }
      queue.push({ player: p, type: 'parry' })
    }
  }

  const onKeyUp = (raw: Event): void => {
    if (disposed) return
    const e = raw as KeyboardLikeEvent
    const code = e.code
    if (!code) return

    let matchedHeldPlayer: PlayerId | null = null
    for (const p of [0, 1] as const) {
      const src = chargeSource[p]
      if (src !== null && src.kind === 'key' && src.code === code) {
        matchedHeldPlayer = p
        chargeSource[p] = null
        break
      }
    }

    if (!enabled) return

    const match = resolveKey(code)
    if (match && humans.has(match.player) && !isTypingInField(e)) {
      e.preventDefault()
    }

    if (matchedHeldPlayer !== null && humans.has(matchedHeldPlayer)) {
      queue.push({ player: matchedHeldPlayer, type: 'chargeRelease' })
    }
  }

  const onBlur = (): void => {
    if (disposed) return
    cancelAllActiveCharges(true)
  }

  const onVisibilityChange = (): void => {
    if (disposed) return
    if (doc?.hidden) {
      cancelAllActiveCharges(true)
    }
  }

  win?.addEventListener('keydown', onKeyDown)
  win?.addEventListener('keyup', onKeyUp)
  win?.addEventListener('blur', onBlur)
  doc?.addEventListener('visibilitychange', onVisibilityChange)

  const bindButton = (el: HTMLElement, player: PlayerId, button: 'charge' | 'parry'): (() => void) => {
    let detached = false

    const state: BoundButton = {
      el,
      player,
      button,
      activePointerId: null,
      detach: () => {
        if (detached) return
        detached = true
        el.removeEventListener('pointerdown', onPointerDown)
        el.removeEventListener('pointerup', onPointerUp)
        el.removeEventListener('pointercancel', onPointerCancelOrLost)
        el.removeEventListener('lostpointercapture', onPointerCancelOrLost)
        el.removeEventListener('contextmenu', onContextMenu)
        const src = chargeSource[player]
        if (src !== null && src.kind === 'pointer' && src.button === state) {
          chargeSource[player] = null
          if (enabled && humans.has(player)) {
            queue.push({ player, type: 'chargeCancel' })
          }
        }
        state.activePointerId = null
        boundButtons.delete(state)
      },
    }

    const onContextMenu = (e: Event): void => {
      e.preventDefault()
    }

    const onPointerDown = (raw: Event): void => {
      if (disposed || detached || !enabled || !humans.has(player)) return
      const e = raw as PointerLikeEvent
      if (e.pointerType === 'mouse' && typeof e.button === 'number' && e.button !== 0) return
      const pointerId = typeof e.pointerId === 'number' ? e.pointerId : 0
      if (state.activePointerId !== null) return

      e.preventDefault()
      state.activePointerId = pointerId
      try {
        if (typeof el.setPointerCapture === 'function') {
          el.setPointerCapture(pointerId)
        }
      } catch {
        // Ignorer si la cible synthétique refuse setPointerCapture
      }

      if (button === 'charge') {
        if (chargeSource[player] === null) {
          chargeSource[player] = { kind: 'pointer', button: state, pointerId }
          queue.push({ player, type: 'chargeStart' })
        }
      } else {
        if (chargeSource[player] !== null) {
          chargeSource[player] = null
        }
        queue.push({ player, type: 'parry' })
      }
    }

    const onPointerUp = (raw: Event): void => {
      const e = raw as PointerLikeEvent
      const pointerId = typeof e.pointerId === 'number' ? e.pointerId : 0
      if (state.activePointerId !== pointerId) return

      state.activePointerId = null
      try {
        if (typeof el.hasPointerCapture === 'function' && el.hasPointerCapture(pointerId)) {
          el.releasePointerCapture(pointerId)
        }
      } catch {
        // Ignorer si releasePointerCapture échoue
      }

      if (button === 'charge') {
        const src = chargeSource[player]
        if (src !== null && src.kind === 'pointer' && src.button === state && src.pointerId === pointerId) {
          chargeSource[player] = null
          if (!disposed && !detached && enabled && humans.has(player)) {
            queue.push({ player, type: 'chargeRelease' })
          }
        }
      }
    }

    const onPointerCancelOrLost = (raw: Event): void => {
      const e = raw as PointerLikeEvent
      const pointerId = typeof e.pointerId === 'number' ? e.pointerId : 0
      if (state.activePointerId !== pointerId) return

      state.activePointerId = null
      if (button === 'charge') {
        const src = chargeSource[player]
        if (src !== null && src.kind === 'pointer' && src.button === state && src.pointerId === pointerId) {
          chargeSource[player] = null
          if (!disposed && !detached && enabled && humans.has(player)) {
            queue.push({ player, type: 'chargeCancel' })
          }
        }
      }
    }

    el.addEventListener('pointerdown', onPointerDown)
    el.addEventListener('pointerup', onPointerUp)
    el.addEventListener('pointercancel', onPointerCancelOrLost)
    el.addEventListener('lostpointercapture', onPointerCancelOrLost)
    el.addEventListener('contextmenu', onContextMenu)

    boundButtons.add(state)
    return state.detach
  }

  return {
    setBindings(b) {
      bindings = {
        charge: [b.charge[0], b.charge[1]],
        parry: [b.parry[0], b.parry[1]],
      }
    },
    setHumans(players) {
      humans.clear()
      for (const p of players) humans.add(p)
      for (const p of [0, 1] as const) {
        if (!humans.has(p) && chargeSource[p] !== null) {
          chargeSource[p] = null
        }
      }
    },
    bindButton,
    drain() {
      if (queue.length === 0) return []
      return queue.splice(0, queue.length)
    },
    reset() {
      cancelAllActiveCharges(false)
      queue.length = 0
    },
    setEnabled(on) {
      enabled = on
      if (!on) {
        cancelAllActiveCharges(false)
      }
    },
    dispose() {
      if (disposed) return
      disposed = true
      enabled = false
      win?.removeEventListener('keydown', onKeyDown)
      win?.removeEventListener('keyup', onKeyUp)
      win?.removeEventListener('blur', onBlur)
      doc?.removeEventListener('visibilitychange', onVisibilityChange)
      for (const b of [...boundButtons]) {
        b.detach()
      }
      boundButtons.clear()
      chargeSource[0] = null
      chargeSource[1] = null
      queue.length = 0
    },
  }
}
