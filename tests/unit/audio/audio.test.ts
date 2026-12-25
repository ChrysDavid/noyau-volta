import { beforeEach, describe, expect, it } from 'vitest'
import { MAX_VOICES, createAudio } from '@/audio'
import type { AudioEngine, EchoState, GameEvent, GameState, PlayerId, PlayerPhase, PlayerState } from '@/contracts'
import { defaultConfig } from '@/contracts/config'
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
const echo = (remainingMs: number, totalMs = 1500, over: Partial<EchoState> = {}): EchoState => ({
  owner: 0,
  dir: 1,
  target: 1,
  remainingMs,
  totalMs,
  power: 0.8,
  reversed: false,
  ...over,
})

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
  { type: 'parry-miss', player: 1, timing: 'early' },
  { type: 'parry-miss', player: 1, timing: 'late' },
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
  it('le renversé est prioritaire et plus riche que l’écho déclenché et que chaque parry-miss', () => {
    unlocked()
    audio.onEvent({ type: 'echo-fired', dir: 1, power: 0.8 })
    const fired = ctx.sources.length
    const missCounts: number[] = []
    for (const timing of ['early', 'late', 'none'] as const) {
      ctx = unlockedFresh()
      audio.onEvent({ type: 'parry-miss', player: 0, timing })
      missCounts.push(ctx.sources.length)
    }
    ctx = unlockedFresh()
    audio.onEvent({ type: 'echo-reversed', player: 1, dir: -1 })
    expect(ctx.sources.length).toBeGreaterThan(fired)
    for (const c of missCounts) expect(ctx.sources.length).toBeGreaterThan(c)
  })
  it('parry-miss distingue early (montée coupée), late (descente sourde) et none (souffle neutre)', () => {
    const inspect = (timing: 'early' | 'late' | 'none') => {
      const c = unlockedFresh()
      audio.onEvent({ type: 'parry-miss', player: 0, timing })
      const oscs = c.sources.filter((s) => s.kind === 'osc')
      const f0 = oscs[0]?.frequency.calls.find((k) => k[0] === 'set')?.[1] ?? 0
      const f1 = oscs[0]?.frequency.calls.find((k) => k[0] === 'exp')?.[1] ?? f0
      const hasNoise = c.sources.some((s) => s.kind === 'buffer')
      const maxDur = Math.max(...c.sources.map((s) => (s.stopAt ?? 0) - (s.startedAt ?? 0)))
      return { f0, f1, hasNoise, maxDur, count: c.sources.length }
    }
    const early = inspect('early')
    const late = inspect('late')
    const none = inspect('none')

    // early : montée nette et courte
    expect(early.f1).toBeGreaterThan(early.f0)
    expect(early.maxDur).toBeLessThan(0.18)
    // late : descente grave et courte
    expect(late.f1).toBeLessThan(late.f0)
    expect(late.f0).toBeLessThan(early.f0)
    expect(late.maxDur).toBeLessThan(0.3)
    // none : petit souffle neutre (bruit présent, peu de variation de hauteur)
    expect(none.hasNoise).toBe(true)
    expect(Math.abs(none.f1 - none.f0)).toBeLessThan(50)
    expect(none.maxDur).toBeLessThan(0.2)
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

describe('rythme d’écho en trois temps (cueMs : toc, toc, TING)', () => {
  const cues = [...defaultConfig.parry.cueMs].sort((a, b) => b - a)

  const panOfSource = (s: FakeSource): number | undefined => {
    let n: unknown = s
    for (let i = 0; i < 6 && n; i++) {
      if (n instanceof FakePanner) return n.pan.value
      n = (n as FakeSource).targets[0]
    }
    return undefined
  }

  const oscSignature = (sources: FakeSource[]) =>
    sources.map((s) => `${s.type}:${s.frequency.calls[0]?.[1] ?? ''}:${s.frequency.calls[1]?.[1] ?? ''}`).join('|')

  it('joue toc, toc, TING exactement au passage de chaque seuil de cueMs, jamais deux fois', () => {
    unlocked()
    const beats: Array<{ rem: number; sources: FakeSource[] }> = []

    for (let rem = 1500; rem >= 0; rem -= 16) {
      const before = ctx.sources.length
      ctx.advance(0.016)
      audio.update(state({ tick: Math.round((1500 - rem) / 16) + 1, echo: echo(rem, 1500, { target: 0 }) }))
      // Deuxième appel sur le même état : jamais de doublon
      audio.update(state({ tick: Math.round((1500 - rem) / 16) + 1, echo: echo(rem, 1500, { target: 0 }) }))
      if (ctx.sources.length > before) {
        beats.push({ rem, sources: ctx.sources.slice(before) })
      }
    }

    expect(beats).toHaveLength(cues.length)
    // Chaque temps se déclenche juste au passage de son seuil
    cues.forEach((cue, idx) => {
      expect(beats[idx]!.rem).toBeLessThanOrEqual(cue)
      expect(cue - beats[idx]!.rem).toBeLessThan(20)
    })

    // Les deux premiers (« toc, toc ») sont identiques
    expect(oscSignature(beats[0]!.sources)).toBe(oscSignature(beats[1]!.sources))

    // Le troisième (« TING ») est nettement plus aigu et brillant
    const tocMaxFreq = Math.max(...beats[0]!.sources.map((s) => s.frequency.calls[0]?.[1] ?? 0))
    const tingMaxFreq = Math.max(...beats[2]!.sources.map((s) => s.frequency.calls[0]?.[1] ?? 0))
    expect(tingMaxFreq).toBeGreaterThan(tocMaxFreq * 2)
    expect(beats[2]!.sources.length).toBeGreaterThan(beats[0]!.sources.length)
  })

  it('panoramique dans l’oreille du joueur menacé (0 à gauche, 1 à droite)', () => {
    for (const target of [0, 1] as PlayerId[]) {
      ctx = unlockedFresh()
      audio.update(state({ echo: echo(1200, 1500, { owner: target === 0 ? 1 : 0, target }) }))
      const before = ctx.sources.length
      ctx.advance(0.2)
      audio.update(state({ echo: echo(cues[0]!, 1500, { owner: target === 0 ? 1 : 0, target }) }))
      const added = ctx.sources.slice(before)
      expect(added.length).toBeGreaterThan(0)
      for (const s of added) {
        const pan = panOfSource(s)
        expect(pan).toBeDefined()
        if (target === 0) expect(pan!).toBeLessThan(0)
        else expect(pan!).toBeGreaterThan(0)
      }
    }
  })

  it('un écho renversé (900 ms) ne joue que les temps restants (600 et 200 ms)', () => {
    unlocked()
    const total = defaultConfig.echo.reversedDelayMs
    const expectedCues = cues.filter((c) => c <= total)
    const triggered: number[] = []

    for (let rem = total; rem >= 0; rem -= 16) {
      const before = ctx.sources.length
      ctx.advance(0.016)
      audio.update(
        state({
          tick: Math.round((total - rem) / 16) + 1,
          echo: echo(rem, total, { owner: 0, target: 0, dir: -1, reversed: true }),
        }),
      )
      if (ctx.sources.length > before) triggered.push(rem)
    }

    expect(triggered).toHaveLength(expectedCues.length)
    expectedCues.forEach((cue, i) => {
      expect(triggered[i]).toBeLessThanOrEqual(cue)
      expect(cue - triggered[i]!).toBeLessThan(20)
    })
  })

  it('ne joue rien en pause ni en retard après une reprise, mais reprend sur les temps suivants', () => {
    unlocked()
    audio.update(state({ tick: 1, echo: echo(1200) }))
    const beforePause = ctx.sources.length

    // Pause : rien ne joue même si le temps passe ou touche un seuil
    audio.onEvent({ type: 'paused' })
    audio.update(state({ tick: 2, paused: true, echo: echo(cues[0]!) }))
    audio.update(state({ tick: 3, paused: true, echo: echo(cues[0]! - 50) }))
    expect(ctx.sources.length).toBe(beforePause)

    // Reprise après le seuil déjà passé : pas de rattrapage en retard
    audio.onEvent({ type: 'resumed' })
    ctx.advance(0.016)
    audio.update(state({ tick: 4, paused: false, echo: echo(cues[0]! - 60) }))
    expect(ctx.sources.length).toBe(beforePause)

    // Le seuil suivant (600 ms) joue normalement
    ctx.advance(0.35)
    audio.update(state({ tick: 25, paused: false, echo: echo(cues[1]!) }))
    expect(ctx.sources.length).toBeGreaterThan(beforePause)

    // Reprise après saut important suite à suspend() : pas de rattrapage en retard
    const beforeSuspend = ctx.sources.length
    audio.suspend()
    audio.resume()
    ctx.advance(0.5)
    audio.update(state({ tick: 60, paused: false, echo: echo(50) }))
    expect(ctx.sources.length).toBe(beforeSuspend)
  })

  it('repart à zéro à chaque nouvel écho et à chaque nouveau match, se tait sans écho ni hors manche', () => {
    unlocked()
    // Premier écho
    audio.update(state({ tick: 10, echo: echo(1200) }))
    const b1 = ctx.sources.length
    audio.update(state({ tick: 20, echo: echo(cues[0]!) }))
    expect(ctx.sources.length).toBeGreaterThan(b1)

    // Nouvel écho (fin puis nouveau) : rejoue le premier temps
    audio.update(state({ tick: 30, echo: null }))
    audio.update(state({ tick: 40, echo: echo(1200) }))
    const b2 = ctx.sources.length
    audio.update(state({ tick: 50, echo: echo(cues[0]!) }))
    expect(ctx.sources.length).toBeGreaterThan(b2)

    // Nouveau match (tick repart à zéro) : rejoue même si echo n'est pas passé par null
    audio.update(state({ tick: 1, echo: echo(1200) }))
    const b3 = ctx.sources.length
    audio.update(state({ tick: 5, echo: echo(cues[0]!) }))
    expect(ctx.sources.length).toBeGreaterThan(b3)

    // Silencieux hors playing ou sans écho
    const beforeIdle = ctx.sources.length
    audio.update(state({ phase: 'round-over', echo: echo(cues[0]!) }))
    audio.update(state({ phase: 'playing', echo: null }))
    expect(ctx.sources.length).toBe(beforeIdle)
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
