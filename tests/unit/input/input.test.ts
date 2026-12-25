import { describe, expect, it, vi } from 'vitest'
import { createInput } from '@/input'

class FakeDocument extends EventTarget {
  activeElement: unknown = null
  hidden = false
}

class FakeButton extends EventTarget {
  captured = new Set<number>()
  setPointerCapture = vi.fn((id: number) => {
    this.captured.add(id)
  })
  releasePointerCapture = vi.fn((id: number) => {
    this.captured.delete(id)
  })
  hasPointerCapture = vi.fn((id: number) => this.captured.has(id))
}

function makeKeyEvent(
  type: 'keydown' | 'keyup',
  code: string,
  opts: { repeat?: boolean; target?: unknown } = {},
): Event & { code: string; repeat: boolean; defaultPrevented: boolean } {
  const ev = new Event(type, { cancelable: true }) as Event & { code: string; repeat: boolean }
  ev.code = code
  ev.repeat = Boolean(opts.repeat)
  if (opts.target !== undefined) {
    Object.defineProperty(ev, 'target', { value: opts.target })
  }
  return ev
}

function makePointerEvent(
  type: 'pointerdown' | 'pointerup' | 'pointercancel' | 'lostpointercapture',
  pointerId: number,
  opts: { pointerType?: string; button?: number } = {},
): Event & { pointerId: number; pointerType: string; button: number } {
  const ev = new Event(type, { cancelable: true }) as Event & {
    pointerId: number
    pointerType: string
    button: number
  }
  ev.pointerId = pointerId
  ev.pointerType = opts.pointerType ?? 'touch'
  ev.button = opts.button ?? 0
  return ev
}

describe('InputAdapter (createInput)', () => {
  it('clavier par event.code, ignore event.repeat, preventDefault seulement si lié et actif', () => {
    const win = new EventTarget()
    const doc = new FakeDocument()
    const input = createInput({ window: win, document: doc })
    input.setBindings({ charge: ['KeyA', 'ArrowLeft'], parry: ['KeyS', 'ArrowDown'] })
    input.setHumans([0, 1])

    // Inactif : aucune action, pas de preventDefault
    const evDisabled = makeKeyEvent('keydown', 'KeyA')
    win.dispatchEvent(evDisabled)
    expect(evDisabled.defaultPrevented).toBe(false)
    expect(input.drain()).toEqual([])

    input.setEnabled(true)

    // Touche non liée : pas de preventDefault, aucune action
    const evUnbound = makeKeyEvent('keydown', 'KeyZ')
    win.dispatchEvent(evUnbound)
    expect(evUnbound.defaultPrevented).toBe(false)
    expect(input.drain()).toEqual([])

    // Touche liée : preventDefault et chargeStart
    const evDown = makeKeyEvent('keydown', 'KeyA')
    win.dispatchEvent(evDown)
    expect(evDown.defaultPrevented).toBe(true)

    // Repeat ignoré (mais preventDefault reste actif pour bloquer le scroll/répétition navigateur)
    const evRepeat = makeKeyEvent('keydown', 'KeyA', { repeat: true })
    win.dispatchEvent(evRepeat)
    expect(evRepeat.defaultPrevented).toBe(true)

    // Relâche -> chargeRelease
    const evUp = makeKeyEvent('keyup', 'KeyA')
    win.dispatchEvent(evUp)
    expect(evUp.defaultPrevented).toBe(true)

    expect(input.drain()).toEqual([
      { player: 0, type: 'chargeStart' },
      { player: 0, type: 'chargeRelease' },
    ])

    input.dispose()
  })

  it('ignore les touches quand un champ de saisie a le focus (sans preventDefault)', () => {
    const win = new EventTarget()
    const doc = new FakeDocument()
    const input = createInput({ window: win, document: doc })
    input.setBindings({ charge: ['KeyA', 'ArrowLeft'], parry: ['KeyS', 'ArrowDown'] })
    input.setHumans([0, 1])
    input.setEnabled(true)

    for (const active of [
      { tagName: 'INPUT' },
      { tagName: 'TEXTAREA' },
      { tagName: 'SELECT' },
      { tagName: 'DIV', isContentEditable: true },
    ]) {
      doc.activeElement = active
      const ev = makeKeyEvent('keydown', 'KeyA')
      win.dispatchEvent(ev)
      expect(ev.defaultPrevented).toBe(false)
    }
    expect(input.drain()).toEqual([])

    doc.activeElement = null
    const evOk = makeKeyEvent('keydown', 'KeyS')
    win.dispatchEvent(evOk)
    expect(evOk.defaultPrevented).toBe(true)
    expect(input.drain()).toEqual([{ player: 0, type: 'parry' }])

    input.dispose()
  })

  it('boutons Pointer Events : setPointerCapture, 1 pointerId/bouton, cancel/lost -> chargeCancel, contextmenu bloqué', () => {
    const win = new EventTarget()
    const doc = new FakeDocument()
    const input = createInput({ window: win, document: doc })
    input.setHumans([0, 1])
    input.setEnabled(true)

    const btn = new FakeButton()
    const detach = input.bindButton(btn as unknown as HTMLElement, 0, 'charge')

    // contextmenu bloqué
    const ctx = new Event('contextmenu', { cancelable: true })
    btn.dispatchEvent(ctx)
    expect(ctx.defaultPrevented).toBe(true)

    // Premier doigt (pointerId = 1) -> capture + chargeStart
    btn.dispatchEvent(makePointerEvent('pointerdown', 1))
    expect(btn.setPointerCapture).toHaveBeenCalledWith(1)

    // Second doigt sur le même bouton (pointerId = 2) -> ignoré
    btn.dispatchEvent(makePointerEvent('pointerdown', 2))
    btn.dispatchEvent(makePointerEvent('pointerup', 2))
    expect(btn.setPointerCapture).toHaveBeenCalledTimes(1)
    expect(input.drain()).toEqual([{ player: 0, type: 'chargeStart' }])

    // Relâche du 1er doigt -> chargeRelease ; lostpointercapture consécutif ignoré
    btn.dispatchEvent(makePointerEvent('pointerup', 1))
    btn.dispatchEvent(makePointerEvent('lostpointercapture', 1))
    expect(input.drain()).toEqual([{ player: 0, type: 'chargeRelease' }])

    // pointercancel -> chargeCancel
    btn.dispatchEvent(makePointerEvent('pointerdown', 3))
    btn.dispatchEvent(makePointerEvent('pointercancel', 3))
    expect(input.drain()).toEqual([
      { player: 0, type: 'chargeStart' },
      { player: 0, type: 'chargeCancel' },
    ])

    // lostpointercapture -> chargeCancel
    btn.dispatchEvent(makePointerEvent('pointerdown', 4))
    btn.dispatchEvent(makePointerEvent('lostpointercapture', 4))
    expect(input.drain()).toEqual([
      { player: 0, type: 'chargeStart' },
      { player: 0, type: 'chargeCancel' },
    ])

    // Détachement enlève tous les listeners
    detach()
    btn.dispatchEvent(makePointerEvent('pointerdown', 5))
    expect(input.drain()).toEqual([])

    input.dispose()
  })

  it('perte de focus fenêtre (blur / visibilitychange) émet chargeCancel', () => {
    const win = new EventTarget()
    const doc = new FakeDocument()
    const input = createInput({ window: win, document: doc })
    input.setBindings({ charge: ['KeyA', 'ArrowLeft'], parry: ['KeyS', 'ArrowDown'] })
    input.setHumans([0, 1])
    input.setEnabled(true)

    win.dispatchEvent(makeKeyEvent('keydown', 'KeyA'))
    win.dispatchEvent(new Event('blur'))
    expect(input.drain()).toEqual([
      { player: 0, type: 'chargeStart' },
      { player: 0, type: 'chargeCancel' },
    ])

    // Un keyup tardif après blur ne doit pas envoyer de chargeRelease
    win.dispatchEvent(makeKeyEvent('keyup', 'KeyA'))
    expect(input.drain()).toEqual([])

    // visibilitychange hidden
    win.dispatchEvent(makeKeyEvent('keydown', 'ArrowLeft'))
    doc.hidden = true
    doc.dispatchEvent(new Event('visibilitychange'))
    expect(input.drain()).toEqual([
      { player: 1, type: 'chargeStart' },
      { player: 1, type: 'chargeCancel' },
    ])

    input.dispose()
  })

  it('clavier et tactile simultanés sur un même joueur : une seule charge à la fois', () => {
    const win = new EventTarget()
    const doc = new FakeDocument()
    const input = createInput({ window: win, document: doc })
    input.setBindings({ charge: ['KeyA', 'ArrowLeft'], parry: ['KeyS', 'ArrowDown'] })
    input.setHumans([0])
    input.setEnabled(true)

    const btn = new FakeButton()
    input.bindButton(btn as unknown as HTMLElement, 0, 'charge')

    // 1) Clavier d'abord, puis tactile -> tactile ignoré pour la charge
    win.dispatchEvent(makeKeyEvent('keydown', 'KeyA'))
    btn.dispatchEvent(makePointerEvent('pointerdown', 10))
    btn.dispatchEvent(makePointerEvent('pointerup', 10))
    expect(input.drain()).toEqual([{ player: 0, type: 'chargeStart' }])

    win.dispatchEvent(makeKeyEvent('keyup', 'KeyA'))
    expect(input.drain()).toEqual([{ player: 0, type: 'chargeRelease' }])

    // 2) Tactile d'abord, puis clavier -> clavier ignoré pour la charge
    btn.dispatchEvent(makePointerEvent('pointerdown', 11))
    win.dispatchEvent(makeKeyEvent('keydown', 'KeyA'))
    win.dispatchEvent(makeKeyEvent('keyup', 'KeyA'))
    expect(input.drain()).toEqual([{ player: 0, type: 'chargeStart' }])

    btn.dispatchEvent(makePointerEvent('pointerup', 11))
    expect(input.drain()).toEqual([{ player: 0, type: 'chargeRelease' }])

    input.dispose()
  })

  it('setHumans filtre clavier et boutons, et reset() nettoie les actions maintenues', () => {
    const win = new EventTarget()
    const doc = new FakeDocument()
    const input = createInput({ window: win, document: doc })
    input.setBindings({ charge: ['KeyA', 'ArrowLeft'], parry: ['KeyS', 'ArrowDown'] })
    input.setHumans([0])
    input.setEnabled(true)

    const btnP1 = new FakeButton()
    input.bindButton(btnP1 as unknown as HTMLElement, 1, 'charge')

    // J1 ignoré (clavier et bouton)
    const evP1 = makeKeyEvent('keydown', 'ArrowLeft')
    win.dispatchEvent(evP1)
    expect(evP1.defaultPrevented).toBe(false)
    btnP1.dispatchEvent(makePointerEvent('pointerdown', 1))
    expect(input.drain()).toEqual([])

    // J0 accepté, puis reset() vide et annule la charge maintenue
    win.dispatchEvent(makeKeyEvent('keydown', 'KeyA'))
    input.reset()
    expect(input.drain()).toEqual([])
    win.dispatchEvent(makeKeyEvent('keyup', 'KeyA'))
    expect(input.drain()).toEqual([])

    input.dispose()
  })
})
