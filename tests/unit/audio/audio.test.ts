import { beforeEach, describe, expect, it } from 'vitest'
import { MAX_VOICES, createAudio } from '@/audio'
import type { AudioEngine, EchoState, GameEvent, GameState, PlayerPhase, PlayerState } from '@/contracts'
import { FakeAudioContext, FakeGain, FakePanner, FakeSource } from './fake-audio'

const player = (id: 0 | 1, over: Partial<PlayerState> = {}): PlayerState => ({
  id,
  phase: 'idle',
  phaseMs: 0,
  phaseDurationMs: 0,
  power: 0,
  echoArmed: false,
  passiveMs: 0,
  roundsWon: 0,
  ...over,
})
const state = (over: Partial<GameState> = {}, p0: Partial<PlayerState> = {}, p1: Partial<PlayerState> = {}): GameState => ({
  tick: 0,
  phase: 'playing',
  paused: false,
  phaseRemainingMs: 0,
  round: 1,
  roundRemainingMs: 20000,
  overtime: false,
  core: { position: 0, velocity: 0 },
  players: [player(0, p0), player(1, p1)],
  echo: null,
  drift: 0,
  lastRoundWinner: null,
  matchWinner: null,
  ...over,
})
const charging = (power: number, extra: Partial<PlayerState> = {}): Partial<PlayerState> => ({
  phase: 'charging' as PlayerPhase,
  power,
  phaseMs: 500,
  phaseDurationMs: 2500,
  ...extra,
})
const echo = (remainingMs: number, totalMs = 1500): EchoState => ({ owner: 0, dir: 1, target: 1, remainingMs, totalMs, power: 0.8, reversed: false })

let ctx: FakeAudioContext
let created: number
let audio: AudioEngine
const unlocked = () => {
  audio.unlock()
  return ctx
}
beforeEach(() => {
  ctx = new FakeAudioContext()
  created = 0
  audio = createAudio({
    createContext: () => {
      created++
      return ctx as unknown as AudioContext
    },
  })
})

const ALL_EVENTS: GameEvent[] = [
  { type: 'countdown', value: 3 },
  { type: 'countdown', value: 2 },
  { type: 'countdown', value: 1 },
  { type: 'round-start', round: 1 },
  { type: 'charge-start', player: 0 },
  { type: 'charge-cancel', player: 0 },
  { type: 'echo-armed', player: 0 },
  { type: 'push', player: 0, power: 0.1 },
  { type: 'push', player: 0, power: 1 },
  { type: 'overload', player: 0 },
  { type: 'feint', player: 0 },
  { type: 'parry-start', player: 1 },
  { type: 'parry-miss', player: 1, timing: 'none' },
  { type: 'echo-scheduled', player: 0, dir: 1 },
  { type: 'echo-refused', player: 0 },
  { type: 'echo-fired', dir: 1, power: 0.8 },
  { type: 'echo-reversed', player: 1, dir: -1 },
  { type: 'echo-dissipated', player: 0 },
  { type: 'overtime' },
  { type: 'round-over', winner: 0, reason: 'edge' },
  { type: 'round-over', winner: null, reason: 'null' },
  { type: 'match-over', winner: 1 },
  { type: 'match-over', winner: null },
]

describe('déverrouillage', () => {
  it('aucun AudioContext avant unlock()', () => {
    audio.onEvent({ type: 'push', player: 0, power: 1 })
    audio.update(state({}, charging(0.5)))
    audio.setArena('bassam')
    audio.ui('tap')
    audio.setVolumes({ effects: 0.5, ambience: 0.5, muted: false })
    audio.suspend()
    audio.resume()
    expect(created).toBe(0)
    audio.unlock()
    expect(created).toBe(1)
    audio.unlock()
    expect(created).toBe(1)
    expect(ctx.state).toBe('running')
  })
  it('sorties en mémoire : bus effets + ambiance → compresseur → destination', () => {
    unlocked()
    const comp = ctx.nodes.find((n) => n.kind === 'compressor')!
    expect(comp.targets).toContain(ctx.destination)
    const buses = ctx.nodes.filter((n): n is FakeGain => n instanceof FakeGain)
    expect(buses.length).toBeGreaterThanOrEqual(2)
    expect(buses.filter((b) => b.targets.includes(comp))).toHaveLength(2)
  })
  it('un contexte impossible à créer ne casse rien', () => {
    const a = createAudio({
      createContext: () => {
        throw new Error('NotSupported')
      },
    })
    expect(() => {
      a.unlock()
      a.onEvent({ type: 'overtime' })
      a.update(state())
      a.suspend()
      a.resume()
    }).not.toThrow()
  })
})

describe('sons', () => {
  const signature = () =>
    ctx.nodes
      .filter((n) => n instanceof FakeSource || n.kind === 'filter')
      .map((n) => `${n.kind}:${(n as FakeSource).type}:${(n as FakeSource).frequency?.calls[0]?.[1] ?? ''}:${(n as FakeSource).startedAt}`)
      .join('|')

  it('chaque événement sonore produit au moins une voix, paused/resumed aucune', () => {
    unlocked()
    for (const e of ALL_EVENTS) {
      const before = ctx.sources.length
      audio.onEvent(e)
      expect(ctx.sources.length, e.type).toBeGreaterThan(before)
      ctx.advance(5)
      audio.update(state())
    }
    const before = ctx.sources.length
    audio.onEvent({ type: 'paused' })
    audio.onEvent({ type: 'resumed' })
    expect(ctx.sources.length).toBe(before)
  })
  it('sons distincts les uns des autres', () => {
    const seen = new Map<string, string>()
    for (const e of ALL_EVENTS) {
      ctx = new FakeAudioContext()
      audio = createAudio({ createContext: () => ctx as unknown as AudioContext })
      audio.unlock()
      audio.onEvent(e)
      const sig = signature()
      const name = JSON.stringify(e)
      expect(seen.get(sig), `${name} identique à ${seen.get(sig)}`).toBeUndefined()
      seen.set(sig, name)
    }
  })
  it('éléments d’interface distincts', () => {
    const sigs = new Set<string>()
    for (const s of ['tap', 'back', 'unlock'] as const) {
      ctx = new FakeAudioContext()
      audio = createAudio({ createContext: () => ctx as unknown as AudioContext })
      audio.unlock()
      audio.ui(s)
      expect(ctx.sources.length).toBeGreaterThan(0)
      sigs.add(signature())
    }
    expect(sigs.size).toBe(3)
  })
  it('poussée plus lourde avec la puissance', () => {
    unlocked()
    audio.onEvent({ type: 'push', player: 0, power: 0.1 })
    const light = ctx.sources.filter((s) => s.type === 'sine').map((s) => s.frequency.calls.find((c) => c[0] === 'exp')![2]! - s.startedAt!)
    ctx.advance(5)
    audio.update(state())
    ctx = unlockedFresh()
    audio.onEvent({ type: 'push', player: 0, power: 1 })
    const heavy = ctx.sources.filter((s) => s.type === 'sine').map((s) => s.frequency.calls.find((c) => c[0] === 'exp')![2]! - s.startedAt!)
    expect(Math.max(...heavy)).toBeGreaterThan(Math.max(...light))
    expect(heavy.length).toBeGreaterThan(light.length)
  })
  it('le renversé est prioritaire et plus riche que l’écho déclenché', () => {
    unlocked()
    audio.onEvent({ type: 'echo-fired', dir: 1, power: 0.8 })
    const fired = ctx.sources.length
    ctx = unlockedFresh()
    audio.onEvent({ type: 'echo-reversed', player: 1, dir: -1 })
    expect(ctx.sources.length).toBeGreaterThan(fired)
  })
})

function unlockedFresh() {
  const c = new FakeAudioContext()
  audio = createAudio({ createContext: () => c as unknown as AudioContext })
  audio.unlock()
  return c
}

describe('voix et nœuds', () => {
  it('nombre de voix borné même sous une rafale', () => {
    unlocked()
    for (let i = 0; i < 400; i++) {
      audio.onEvent(ALL_EVENTS[i % ALL_EVENTS.length]!)
      audio.onEvent({ type: 'echo-reversed', player: 0, dir: 1 })
      expect(ctx.liveSources.length).toBeLessThanOrEqual(MAX_VOICES)
    }
  })
  it('tous les nœuds sont libérés une fois les sons finis', () => {
    unlocked()
    for (const e of ALL_EVENTS) audio.onEvent(e)
    audio.ui('tap')
    expect(ctx.liveNodes.length).toBeGreaterThan(2)
    ctx.advance(10)
    audio.update(state())
    expect(ctx.liveSources).toHaveLength(0)
    expect(ctx.liveNodes.map((n) => n.kind).sort()).toEqual(['gain', 'gain'])
  })
  it('libère aussi si onended ne se déclenche jamais', () => {
    unlocked()
    audio.onEvent({ type: 'echo-reversed', player: 0, dir: 1 })
    for (const s of ctx.sources) s.onended = null
    ctx.currentTime += 10
    audio.update(state())
    expect(ctx.liveSources).toHaveLength(0)
  })
  it('volume : muet et niveaux appliqués, rien n’est joué muet', () => {
    unlocked()
    const [fx, amb] = ctx.nodes.filter((n): n is FakeGain => n instanceof FakeGain)
    audio.setVolumes({ effects: 0.5, ambience: 1, muted: false })
    expect(fx!.gain.value).toBeCloseTo(0.25)
    expect(amb!.gain.value).toBeGreaterThan(0)
    audio.setVolumes({ effects: 0.5, ambience: 1, muted: true })
    expect(fx!.gain.value).toBe(0)
    expect(amb!.gain.value).toBe(0)
    const before = ctx.sources.length
    audio.onEvent({ type: 'echo-reversed', player: 0, dir: 1 })
    audio.ui('tap')
    audio.update(state({}, charging(0.5)))
    expect(ctx.sources.length).toBe(before)
  })
  it('volumes réglés avant unlock appliqués à l’ouverture', () => {
    audio.setVolumes({ effects: 0.5, ambience: 0.5, muted: true })
    unlocked()
    const fx = ctx.nodes.find((n): n is FakeGain => n instanceof FakeGain)!
    expect(fx.gain.value).toBe(0)
  })
})

describe('montée de charge', () => {
  const loops = () => ctx.liveSources.filter((s) => s.type === 'sawtooth')
  const panOf = (s: FakeSource) => {
    // oscillateur → filtre → gain → panneau
    let n: unknown = s
    for (let i = 0; i < 6 && n; i++) {
      if (n instanceof FakePanner) return n.pan.value
      n = (n as FakeSource).targets[0]
    }
    return undefined
  }
  it('une boucle continue par joueur, panoramique gauche/droite, hauteur selon power', () => {
    unlocked()
    audio.update(state({}, charging(0.2), charging(0.2)))
    expect(loops()).toHaveLength(2)
    const [a, b] = loops()
    expect(panOf(a!)).toBeLessThan(0)
    expect(panOf(b!)).toBeGreaterThan(0)
    const low = a!.frequency.value
    ctx.advance(0.1)
    audio.update(state({}, charging(0.9), charging(0.2)))
    expect(loops()).toHaveLength(2)
    expect(a!.frequency.value).toBeGreaterThan(low * 2)
    expect(b!.frequency.value).toBeCloseTo(low)
  })
  it('palier écho armé audible dans la boucle', () => {
    unlocked()
    audio.update(state({}, charging(0.6)))
    const fifth = () => ctx.nodes.filter((n): n is FakeGain => n instanceof FakeGain && !n.disconnected).map((g) => g.gain.value)
    expect(Math.max(...fifth())).toBeLessThan(0.7)
    audio.update(state({}, charging(0.6, { echoArmed: true })))
    expect(fifth()).toContain(0.7)
  })
  it('arrêtée et libérée à la fin de la charge, à la pause et en fin de match', () => {
    const cases: Array<[string, () => void]> = [
      ['idle', () => audio.update(state({}, { phase: 'idle' }))],
      ['pause', () => audio.update(state({ paused: true }, charging(0.5)))],
      ['match-over', () => audio.update(state({ phase: 'match-over' }, charging(0.5)))],
      ['event paused', () => audio.onEvent({ type: 'paused' })],
      ['event match-over', () => audio.onEvent({ type: 'match-over', winner: 0 })],
      ['event push', () => audio.onEvent({ type: 'push', player: 0, power: 0.5 })],
      ['event overload', () => audio.onEvent({ type: 'overload', player: 0 })],
      ['event cancel', () => audio.onEvent({ type: 'charge-cancel', player: 0 })],
    ]
    for (const [name, stop] of cases) {
      const c = new FakeAudioContext()
      ctx = c
      audio = createAudio({ createContext: () => c as unknown as AudioContext })
      audio.unlock()
      audio.update(state({}, charging(0.5)))
      expect(loops().length, name).toBe(1)
      stop()
      c.advance(1)
      audio.update(state({ phase: 'round-over' }))
      expect(loops(), name).toHaveLength(0)
    }
  })
})

describe('tic-tac d’écho', () => {
  const ticks = (from: number, remaining: number) => {
    const before = ctx.sources.filter((s) => s.type === 'square').length
    for (let i = 0; i < 200; i++) {
      ctx.advance(0.01)
      audio.update(state({ echo: echo(remaining) }))
    }
    void from
    return ctx.sources.filter((s) => s.type === 'square').length - before
  }
  it('accélère quand l’écho approche', () => {
    unlocked()
    const slow = ticks(0, 1400)
    const fast = ticks(1, 120)
    expect(slow).toBeGreaterThan(2)
    expect(fast).toBeGreaterThan(slow * 2)
  })
  it('se tait sans écho, en pause et hors manche', () => {
    unlocked()
    const run = (s: GameState) => {
      const before = ctx.sources.length
      for (let i = 0; i < 50; i++) {
        ctx.advance(0.02)
        audio.update(s)
      }
      return ctx.sources.length - before
    }
    expect(run(state())).toBe(0)
    expect(run(state({ paused: true, echo: echo(500) }))).toBe(0)
    expect(run(state({ phase: 'round-over', echo: echo(500) }))).toBe(0)
  })
})

describe('pause et fin de match', () => {
  it('suspend() coupe tout, resume() relance sans son résiduel', () => {
    unlocked()
    audio.setArena('vonkoro')
    const ambience = new Set(ctx.liveSources)
    audio.update(state({ echo: echo(500) }, charging(0.7), charging(0.4)))
    audio.onEvent({ type: 'echo-reversed', player: 0, dir: 1 })
    audio.suspend()
    expect(ctx.state).toBe('suspended')
    // plus aucune voix ponctuelle ni boucle de charge ; seule l'ambiance reste branchée
    expect(ctx.liveSources.every((s) => ambience.has(s))).toBe(true)
    audio.resume()
    expect(ctx.state).toBe('running')
    const before = ctx.sources.length
    ctx.advance(0.5)
    audio.update(state())
    expect(ctx.sources.length).toBe(before)
  })
  it('resume() relance un contexte interrompu même après suspend() avant unlock()', () => {
    audio.suspend()
    audio.unlock()
    expect(ctx.state).toBe('suspended')
    audio.resume()
    expect(ctx.state).toBe('running')
  })
})

describe('ambiance par arène', () => {
  const ambienceSignature = (id: 'vonkoro' | 'bassam' | 'ebrie') => {
    const c = new FakeAudioContext()
    const a = createAudio({ createContext: () => c as unknown as AudioContext })
    a.unlock()
    a.setArena(id)
    return c.liveSources.map((s) => `${s.type}:${s.loop}:${s.frequency.value}`).sort().join('|')
  }
  it('trois ambiances différentes, silencieuses avant unlock', () => {
    const sigs = new Set(['vonkoro', 'bassam', 'ebrie'].map((i) => ambienceSignature(i as 'vonkoro')))
    expect(sigs.size).toBe(3)
    audio.setArena('ebrie')
    expect(created).toBe(0)
  })
  it('arène choisie avant unlock démarrée à l’unlock', () => {
    audio.setArena('bassam')
    unlocked()
    expect(ctx.liveSources.length).toBeGreaterThan(0)
  })
  it('changer d’arène libère l’ancienne ambiance', () => {
    unlocked()
    audio.setArena('vonkoro')
    const first = ctx.liveSources.slice()
    audio.setArena('vonkoro')
    expect(ctx.liveSources.length).toBe(first.length)
    audio.setArena('ebrie')
    ctx.advance(5)
    audio.update(state())
    expect(first.every((s) => s.disconnected)).toBe(true)
    expect(ctx.liveSources.length).toBeGreaterThan(0)
  })
  it('les détails d’ambiance (insectes, cloche) restent dans le plafond de voix', () => {
    unlocked()
    audio.setArena('vonkoro')
    for (let i = 0; i < 2000; i++) {
      ctx.advance(0.05)
      audio.update(state())
      expect(ctx.liveSources.length).toBeLessThanOrEqual(MAX_VOICES + 8)
    }
  })
})

describe('voix des champions (Terre vs Eau)', () => {
  const voiceSig = (e: GameEvent) => {
    const c = new FakeAudioContext()
    const a = createAudio({ createContext: () => c as unknown as AudioContext })
    a.unlock()
    a.onEvent(e)
    return c.sources.map((s) => `${s.type}:${s.frequency.calls[0]?.[1] ?? ''}`).join('|')
  }

  it('Terre (0) et Eau (1) ont des voix distinctes sur poussée, surcharge, victoire de manche et de match', () => {
    const pairs: Array<[string, GameEvent, GameEvent]> = [
      ['push-full', { type: 'push', player: 0, power: 1 }, { type: 'push', player: 1, power: 1 }],
      ['push-light', { type: 'push', player: 0, power: 0.15 }, { type: 'push', player: 1, power: 0.15 }],
      ['overload', { type: 'overload', player: 0 }, { type: 'overload', player: 1 }],
      ['round-over', { type: 'round-over', winner: 0, reason: 'edge' }, { type: 'round-over', winner: 1, reason: 'edge' }],
      ['match-over', { type: 'match-over', winner: 0 }, { type: 'match-over', winner: 1 }],
    ]
    for (const [label, e0, e1] of pairs) {
      expect(voiceSig(e0), label).not.toBe(voiceSig(e1))
    }
  })

  it('une victoire inclut aussi le soupir de défaite côté perdant (panoramique opposé)', () => {
    unlocked()
    audio.onEvent({ type: 'round-over', winner: 0, reason: 'time' })
    const pans = ctx.nodes.filter((n): n is FakePanner => n instanceof FakePanner).map((p) => p.pan.value)
    expect(pans.some((p) => p < 0)).toBe(true)
    expect(pans.some((p) => p > 0)).toBe(true)
  })
})

describe('montée musicale (fin de manche serrée et prolongation)', () => {
  const runTension = (s: GameState, steps = 40, dt = 0.05) => {
    const before = ctx.sources.length
    for (let i = 0; i < steps; i++) {
      ctx.advance(dt)
      audio.update(s)
    }
    return ctx.sources.length - before
  }

  it('joue en fin de manche serrée et se tait loin de la fin ou si l’écart est large', () => {
    unlocked()
    expect(runTension(state({ roundRemainingMs: 18000, core: { position: 0, velocity: 0 } }))).toBe(0)
    expect(runTension(state({ roundRemainingMs: 3000, core: { position: 0.8, velocity: 0 } }))).toBe(0)
    expect(runTension(state({ roundRemainingMs: 3000, core: { position: 0.1, velocity: 0 } }))).toBeGreaterThan(4)
  })

  it('joue plus vite en prolongation et se coupe en pause ou fin de manche', () => {
    unlocked()
    const closeCount = runTension(state({ roundRemainingMs: 4000, overtime: false, core: { position: 0.05, velocity: 0 } }), 50, 0.05)
    ctx = unlockedFresh()
    const otCount = runTension(state({ roundRemainingMs: 4000, overtime: true, core: { position: 0.05, velocity: 0 } }), 50, 0.05)
    expect(otCount).toBeGreaterThan(closeCount)
    expect(runTension(state({ paused: true, roundRemainingMs: 2000, overtime: true }))).toBe(0)
    expect(runTension(state({ phase: 'round-over', roundRemainingMs: 2000, overtime: true }))).toBe(0)
  })
})

describe('enveloppes anti-clic et initialisation des bus', () => {
  it('les enveloppes ponctuelles démarrent et ferment à 0', () => {
    unlocked()
    audio.onEvent({ type: 'echo-reversed', player: 0, dir: 1 })
    const envs = ctx.nodes.filter((n): n is FakeGain => n instanceof FakeGain).slice(2)
    expect(envs.length).toBeGreaterThan(0)
    for (const g of envs) {
      expect(g.gain.calls[0]?.[0]).toBe('set')
      expect(g.gain.calls[0]?.[1]).toBe(0)
      const last = g.gain.calls[g.gain.calls.length - 1]
      expect(last?.[0]).toBe('lin')
      expect(last?.[1]).toBe(0)
    }
  })

  it('les bus fx et amb sont initialisés sans transitoire dès unlock()', () => {
    unlocked()
    const [fx, amb] = ctx.nodes.filter((n): n is FakeGain => n instanceof FakeGain)
    expect(fx!.gain.calls[0]?.[0]).toBe('set')
    expect(amb!.gain.calls[0]?.[0]).toBe('set')
    expect(fx!.gain.value).toBeCloseTo(0.64)
    expect(amb!.gain.value).toBeCloseTo(0.15)
  })
})
