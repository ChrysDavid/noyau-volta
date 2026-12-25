import { createTutorial } from '@/game/tutorial'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { GameEvent, GameRenderer, PlayerAction } from '@/contracts'
import { defaultConfig, type GameConfig } from '@/contracts/config'
import { createEngine } from '@/game/core'
import { createInput } from '@/input'
import { createSession } from '@/app/session'

const cfg = (o: Partial<GameConfig> = {}): GameConfig => ({ ...defaultConfig, ...o })
const start = (c: GameConfig = cfg({ countdownMs: 0 })) => {
  const e = createEngine(c)
  e.start()
  return e
}
const step = (e: ReturnType<typeof createEngine>, n: number, a: readonly PlayerAction[] = []): GameEvent[] => {
  const out: GameEvent[] = []
  for (let i = 0; i < n; i++) out.push(...e.step(a))
  return out
}
const act = (player: 0 | 1, type: PlayerAction['type']): PlayerAction => ({ player, type })

describe("REVIEW-001, moteur", () => {
  it("une nouvelle pression maintenue pendant l'étourdissement démarre une charge à la fin", () => {
    const e = start()
    e.step([act(0, 'chargeStart')])
    step(e, 149) // surcharge
    expect(e.state.players[0].phase).toBe('stunned')
    e.step([act(0, 'chargeRelease')])
    e.step([act(0, 'chargeStart')])
    step(e, 70)
    expect(e.state.players[0].phase).toBe('charging')
  })

  it("en fin de manche, aucun joueur ne reste en charge dans l'état exposé", () => {
    const e = start(cfg({ countdownMs: 0, roundMs: 1000 }))
    e.step([act(1, 'chargeStart')])
    e.step([act(1, 'chargeRelease')])
    e.step([act(0, 'chargeStart')])
    step(e, 70)
    expect(e.state.phase).toBe('round-over')
    expect(e.state.players[0].phase).not.toBe('charging')
  })

  it("un écho qui vient de se déclencher ne bloque pas l'écho demandé au même pas", () => {
    const e = start()
    e.step([act(0, 'chargeStart')])
    step(e, 90)
    const ev0 = e.step([act(0, 'chargeRelease'), act(1, 'chargeStart')]) // écho de P0 : tire 90 pas plus tard
    expect(ev0.some((x) => x.type === 'echo-scheduled')).toBe(true)
    step(e, 89) // P1 est armé au prochain pas
    const ev = e.step([act(1, 'chargeRelease')])
    expect(ev.some((x) => x.type === 'echo-fired')).toBe(true)
    expect(e.state.echo?.owner ?? null).toBe(1)
    expect(ev.some((x) => x.type === 'echo-refused')).toBe(false)
  })

  it("OK : après pause/reprise, une touche restée appuyée ne relance pas de charge", () => {
    const e = start()
    e.step([act(0, 'chargeStart')])
    step(e, 10)
    e.pause()
    e.resume()
    step(e, 20)
    expect(e.state.players[0].phase).toBe('idle')
  })

  it("OK : une charge maintenue pendant round-over part au coup d'envoi de la manche suivante", () => {
    const e = start(cfg({ countdownMs: 300, roundMs: 600 }))
    while (e.state.phase === 'countdown') e.step([])
    e.step([act(1, 'chargeStart')])
    e.step([act(1, 'chargeRelease')])
    step(e, 50)
    expect(e.state.phase).toBe('round-over')
    e.step([act(0, 'chargeStart')])
    while (e.state.phase !== 'playing') e.step([])
    step(e, 2)
    expect(e.state.players[0].phase).toBe('charging')
  })
})

class FakeDocument extends EventTarget {
  activeElement: unknown = null
  hidden = false
}
const keyEvent = (type: 'keydown' | 'keyup', code: string): Event => {
  const ev = new Event(type, { cancelable: true }) as Event & { code: string; repeat: boolean }
  ev.code = code
  ev.repeat = false
  return ev
}

describe("REVIEW-001, entrées", () => {
  it("relâcher la touche de charge pendant qu'un champ a le focus émet quand même chargeRelease", () => {
    const win = new EventTarget()
    const doc = new FakeDocument()
    const input = createInput({ window: win, document: doc })
    input.setHumans([0, 1])
    input.setEnabled(true)
    win.dispatchEvent(keyEvent('keydown', 'KeyA'))
    expect(input.drain()).toEqual([act(0, 'chargeStart')])
    doc.activeElement = { tagName: 'INPUT' }
    win.dispatchEvent(keyEvent('keyup', 'KeyA'))
    expect(input.drain()).toEqual([act(0, 'chargeRelease')])
    input.dispose()
  })
})

describe("REVIEW-001, session", () => {
  afterEach(() => vi.unstubAllGlobals())

  it("la pause d'une charge en cours émet charge-cancel pour le rendu", async () => {
    const win = new EventTarget()
    const doc = new FakeDocument()
    let frameCb: ((t: number) => void) | null = null
    vi.stubGlobal('window', win)
    vi.stubGlobal('document', doc)
    vi.stubGlobal('requestAnimationFrame', (cb: (t: number) => void) => {
      frameCb = cb
      return 1
    })
    vi.stubGlobal('cancelAnimationFrame', () => {})
    const seen: GameEvent[] = []
    const renderer = {
      setArena: async () => {},
      render: () => {},
      onEvent: (e: GameEvent) => void seen.push(e),
      setView: () => {},
      setQuality: () => {},
      setReducedMotion: () => {},
      resize: () => {},
      stats: () => ({ drawCalls: 0, triangles: 0, geometries: 0, textures: 0, quality: '' }),
      dispose: () => {},
    } as GameRenderer
    const audio = {
      unlock() {}, onEvent() {}, update() {}, setArena() {}, ui() {}, setVolumes() {}, suspend() {}, resume() {},
    }
    const input = createInput({ window: win, document: doc })
    const session = createSession({
      engine: createEngine(),
      input,
      audio,
      createTutorial,
      createBot: () => ({ decide: () => [], reset() {} }),
    })
    session.attachRenderer(renderer)
    await session.startMatch({ mode: 'duel', arena: 'vonkoro' })
    let now = 0
    const frames = (n: number) => {
      for (let i = 0; i < n; i++) {
        now += 1000 / 60 + 0.01
        frameCb!(now)
      }
    }
    frames(1)
    while (session.state.phase !== 'playing') frames(1)
    win.dispatchEvent(keyEvent('keydown', 'KeyA'))
    frames(10)
    expect(session.state.players[0].phase).toBe('charging')
    seen.length = 0
    session.pause()
    expect(session.state.players[0].phase).toBe('idle')
    expect(seen.some((e) => e.type === 'charge-cancel' && e.player === 0)).toBe(true)
    session.dispose()
  })
})
