import { describe, expect, it } from 'vitest'
import type { GameEvent, GameState, PlayerAction, PlayerId } from '@/contracts'
import { defaultConfig, type GameConfig } from '@/contracts/config'
import { createEngine } from '@/game/core'

function makeConfig(overrides: Partial<GameConfig> = {}): GameConfig {
  return {
    ...defaultConfig,
    ...overrides,
    charge: { ...defaultConfig.charge, ...(overrides.charge ?? {}) },
    parry: { ...defaultConfig.parry, ...(overrides.parry ?? {}) },
    feint: { ...defaultConfig.feint, ...(overrides.feint ?? {}) },
    echo: { ...defaultConfig.echo, ...(overrides.echo ?? {}) },
    core: { ...defaultConfig.core, ...(overrides.core ?? {}) },
    passivity: { ...defaultConfig.passivity, ...(overrides.passivity ?? {}) },
  }
}

function advanceToPlaying(engine: ReturnType<typeof createEngine>): GameEvent[] {
  const events: GameEvent[] = []
  let guard = 0
  while (engine.state.phase !== 'playing' && guard < 10_000) {
    events.push(...engine.step([]))
    guard += 1
  }
  expect(engine.state.phase).toBe('playing')
  return events
}

function stepN(engine: ReturnType<typeof createEngine>, n: number, actions: readonly PlayerAction[] = []): GameEvent[] {
  const events: GameEvent[] = []
  for (let i = 0; i < n; i++) {
    events.push(...engine.step(actions))
  }
  return events
}

function createRng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function flipPlayer(p: PlayerId): PlayerId {
  return p === 0 ? 1 : 0
}

function assertMirrorState(a: GameState, b: GameState): void {
  expect(a.tick).toBe(b.tick)
  expect(a.phase).toBe(b.phase)
  expect(a.paused).toBe(b.paused)
  expect(a.phaseRemainingMs).toBe(b.phaseRemainingMs)
  expect(a.round).toBe(b.round)
  expect(a.roundRemainingMs).toBe(b.roundRemainingMs)
  expect(a.overtime).toBe(b.overtime)
  expect(a.core.position).toBe(-b.core.position === 0 ? 0 : -b.core.position)
  expect(a.core.velocity).toBe(-b.core.velocity === 0 ? 0 : -b.core.velocity)
  expect(a.drift).toBe(-b.drift === 0 ? 0 : -b.drift)
  expect(a.lastRoundWinner).toBe(b.lastRoundWinner === null ? null : flipPlayer(b.lastRoundWinner))
  expect(a.matchWinner).toBe(b.matchWinner === null ? null : flipPlayer(b.matchWinner))

  for (const id of [0, 1] as const) {
    const pa = a.players[id]
    const pb = b.players[flipPlayer(id)]
    expect(pa.phase).toBe(pb.phase)
    expect(pa.phaseMs).toBe(pb.phaseMs)
    expect(pa.phaseDurationMs).toBe(pb.phaseDurationMs)
    expect(pa.power).toBe(pb.power)
    expect(pa.echoArmed).toBe(pb.echoArmed)
    expect(pa.passiveMs).toBe(pb.passiveMs)
    expect(pa.roundsWon).toBe(pb.roundsWon)
  }

  if (a.echo === null) {
    expect(b.echo).toBeNull()
  } else {
    expect(b.echo).not.toBeNull()
    expect(a.echo.owner).toBe(flipPlayer(b.echo!.owner))
    expect(a.echo.target).toBe(flipPlayer(b.echo!.target))
    expect(a.echo.dir).toBe(-b.echo!.dir)
    expect(a.echo.remainingMs).toBe(b.echo!.remainingMs)
    expect(a.echo.totalMs).toBe(b.echo!.totalMs)
    expect(a.echo.power).toBe(b.echo!.power)
    expect(a.echo.reversed).toBe(b.echo!.reversed)
  }
}

describe('GameEngine (core)', () => {
  it('step() ne fait rien en idle, match-over ou pause, et countdown émet 3, 2, 1 puis round-start', () => {
    const engine = createEngine()
    expect(engine.state.phase).toBe('idle')
    expect(engine.step([{ player: 0, type: 'chargeStart' }])).toEqual([])
    expect(engine.state.tick).toBe(0)

    engine.start()
    expect(engine.state.phase).toBe('countdown')
    const events = advanceToPlaying(engine)
    const countdowns = events.filter((e) => e.type === 'countdown').map((e) => e.value)
    expect(countdowns).toEqual([3, 2, 1])
    expect(events.at(-1)).toEqual({ type: 'round-start', round: 1 })
  })

  it('seuils exacts 249/250 ms, 1500 ms, 2500 ms (tickMs = 1 et 1000/60)', () => {
    // 1) Précision milliseconde (tickMs = 1)
    const cfg1 = makeConfig({ tickMs: 1, countdownMs: 0 })

    // Relâche à 249 ms -> poussée légère constante
    const e249 = createEngine(cfg1)
    e249.start()
    e249.step([{ player: 0, type: 'chargeStart' }])
    stepN(e249, 248) // phaseMs = 249
    expect(e249.state.players[0].phaseMs).toBe(249)
    const ev249 = e249.step([{ player: 0, type: 'chargeRelease' }])
    const push249 = ev249.find((e) => e.type === 'push')
    expect(push249?.type === 'push' && push249.power).toBeCloseTo(
      cfg1.charge.lightTravel / cfg1.charge.fullTravel,
      10,
    )

    // Relâche à 250 ms (début exact de la rampe) et 251 ms (strictement au-dessus de légère)
    const e250 = createEngine(cfg1)
    e250.start()
    e250.step([{ player: 0, type: 'chargeStart' }])
    stepN(e250, 249) // phaseMs = 250
    expect(e250.state.players[0].phaseMs).toBe(250)
    const ev250 = e250.step([{ player: 0, type: 'chargeRelease' }])
    const push250 = ev250.find((e) => e.type === 'push')
    expect(push250?.type === 'push' && push250.power).toBeCloseTo(
      cfg1.charge.lightTravel / cfg1.charge.fullTravel,
      10,
    )

    const e251 = createEngine(cfg1)
    e251.start()
    e251.step([{ player: 0, type: 'chargeStart' }])
    stepN(e251, 250) // phaseMs = 251
    const ev251 = e251.step([{ player: 0, type: 'chargeRelease' }])
    const push251 = ev251.find((e) => e.type === 'push')
    expect(push251?.type === 'push' && push251.power).toBeGreaterThan(
      cfg1.charge.lightTravel / cfg1.charge.fullTravel,
    )

    // 1499 ms vs 1500 ms (écho armé exactement à 1500 ms)
    const e1500 = createEngine(cfg1)
    e1500.start()
    e1500.step([{ player: 0, type: 'chargeStart' }])
    stepN(e1500, 1498) // phaseMs = 1499
    expect(e1500.state.players[0].phaseMs).toBe(1499)
    expect(e1500.state.players[0].echoArmed).toBe(false)
    expect(e1500.state.players[0].power).toBeLessThan(1)

    const evArm = e1500.step([]) // phaseMs = 1500
    expect(e1500.state.players[0].phaseMs).toBe(1500)
    expect(e1500.state.players[0].echoArmed).toBe(true)
    expect(e1500.state.players[0].power).toBe(1)
    expect(evArm).toContainEqual({ type: 'echo-armed', player: 0 })

    // 2499 ms -> encore chargeable ; 2500 ms -> surcharge exacte
    stepN(e1500, 999) // phaseMs = 2499
    expect(e1500.state.players[0].phase).toBe('charging')
    expect(e1500.state.players[0].phaseMs).toBe(2499)

    const evOverload = e1500.step([]) // 2500 ms -> surcharge
    expect(evOverload).toContainEqual({ type: 'overload', player: 0 })
    expect(e1500.state.players[0].phase).toBe('stunned')
    expect(e1500.state.core.position).toBe(0)
    expect(e1500.state.core.velocity).toBe(0)

    // 2) Seuils exacts à 60 Hz (tickMs = 1000 / 60)
    const e60 = createEngine(makeConfig({ countdownMs: 0 }))
    e60.start()
    e60.step([{ player: 0, type: 'chargeStart' }]) // tick 1
    stepN(e60, 14) // tick 15 -> 250 ms exact
    expect(e60.state.players[0].phaseMs).toBe(250)
    stepN(e60, 74) // tick 89 -> avant 1500 ms
    expect(e60.state.players[0].echoArmed).toBe(false)
    const arm60 = e60.step([]) // tick 90 -> 1500 ms exact
    expect(e60.state.players[0].phaseMs).toBe(1500)
    expect(e60.state.players[0].echoArmed).toBe(true)
    expect(arm60).toContainEqual({ type: 'echo-armed', player: 0 })
    stepN(e60, 59) // tick 149 -> encore en charge
    expect(e60.state.players[0].phase).toBe('charging')
    const over60 = e60.step([]) // tick 150 -> 2500 ms exact -> surcharge
    expect(over60).toContainEqual({ type: 'overload', player: 0 })
    expect(e60.state.players[0].phase).toBe('stunned')
  })

  it('étourdissement dure 1000 ms, ignore les actions et n’applique aucune poussée', () => {
    const engine = createEngine(makeConfig({ countdownMs: 0, passivity: { afterMs: 60_000, driftPerSec: 0 } }))
    engine.start()
    engine.step([{ player: 0, type: 'chargeStart' }])
    stepN(engine, 149) // surcharge au 150e pas
    expect(engine.state.players[0].phase).toBe('stunned')
    expect(engine.state.players[0].phaseDurationMs).toBe(1000)
    expect(engine.state.core.position).toBe(0)
    expect(engine.state.core.velocity).toBe(0)

    // Actions ignorées pendant les 59 premiers pas de stun
    for (let i = 0; i < 59; i++) {
      const ev = engine.step([
        { player: 0, type: 'chargeStart' },
        { player: 0, type: 'parry' },
      ])
      expect(ev.filter((e) => e.type === 'charge-start' || e.type === 'parry-start')).toHaveLength(0)
      expect(engine.state.players[0].phase).toBe('stunned')
    }
    // 60e pas (1000 ms) -> retour en idle
    engine.step([])
    expect(engine.state.players[0].phase).toBe('idle')
    expect(engine.state.core.position).toBe(0)
  })

  it('chargeRelease reçu hors charge est ignoré et récupération 220 ms bloque les actions', () => {
    const engine = createEngine(makeConfig({ countdownMs: 0 }))
    engine.start()

    // chargeRelease en idle -> ignoré
    const evIdle = engine.step([{ player: 0, type: 'chargeRelease' }])
    expect(evIdle).toEqual([])
    expect(engine.state.players[0].phase).toBe('idle')
    expect(engine.state.core.velocity).toBe(0)

    // Poussée légère puis récupération
    engine.step([{ player: 0, type: 'chargeStart' }])
    const evRel = engine.step([{ player: 0, type: 'chargeRelease' }])
    expect(evRel.some((e) => e.type === 'push')).toBe(true)
    expect(engine.state.players[0].phase).toBe('recovering')
    expect(engine.state.players[0].phaseDurationMs).toBe(220)

    // Pendant la récupération (13 ticks à 60 Hz, déjà 1 écoulé), les actions sont ignorées
    for (let i = 0; i < 11; i++) {
      const ev = engine.step([
        { player: 0, type: 'chargeStart' },
        { player: 0, type: 'chargeRelease' },
        { player: 0, type: 'parry' },
      ])
      expect(ev).toEqual([])
      expect(engine.state.players[0].phase).toBe('recovering')
    }
    engine.step([]) // 13e pas -> idle
    expect(engine.state.players[0].phase).toBe('idle')
  })

  it('miroir exact sur des séquences aléatoires à graine (incluant actions simultanées)', () => {
    const rng = createRng(0x51a7c0de)
    const types: PlayerAction['type'][] = ['chargeStart', 'chargeRelease', 'chargeCancel', 'parry']

    for (let trial = 0; trial < 5; trial++) {
      const engA = createEngine(makeConfig({ countdownMs: 0 }))
      const engB = createEngine(makeConfig({ countdownMs: 0 }))
      engA.start()
      engB.start()

      for (let t = 0; t < 1200 && engA.state.phase !== 'match-over'; t++) {
        const actionsA: PlayerAction[] = []
        const actionsB: PlayerAction[] = []

        for (const p of [0, 1] as const) {
          if (rng() < 0.08) {
            const type = types[Math.floor(rng() * types.length)]!
            actionsA.push({ player: p, type })
            actionsB.push({ player: flipPlayer(p), type })
          }
        }
        // Injecter délibérément des actions identiques simultanées
        if (t % 110 === 0) {
          actionsA.push({ player: 0, type: 'chargeStart' }, { player: 1, type: 'chargeStart' })
          actionsB.push({ player: 1, type: 'chargeStart' }, { player: 0, type: 'chargeStart' })
        }
        if (t % 110 === 95) {
          actionsA.push({ player: 0, type: 'chargeRelease' }, { player: 1, type: 'chargeRelease' })
          actionsB.push({ player: 1, type: 'chargeRelease' }, { player: 0, type: 'chargeRelease' })
        }

        engA.step(actionsA)
        engB.step(actionsB)
        assertMirrorState(engA.state, engB.state)
      }
    }
  })

  it('écho : déclenché (45 % de la course), refusé, renversé (900 ms) et dissipé', () => {
    // 1) Écho déclenché
    const eng = createEngine(makeConfig({ countdownMs: 0, roundMs: 60_000 }))
    eng.start()
    eng.step([{ player: 0, type: 'chargeStart' }])
    stepN(eng, 89) // 1500 ms
    const relEv = eng.step([{ player: 0, type: 'chargeRelease' }])
    expect(relEv).toContainEqual({ type: 'echo-scheduled', player: 0, dir: 1 })
    expect(eng.state.echo).toMatchObject({
      owner: 0,
      dir: 1,
      target: 1,
      remainingMs: 1500,
      totalMs: 1500,
      power: 0.45,
      reversed: false,
    })

    // 2) Un second écho demandé pendant qu'un écho attend est refusé (echo-refused) et le 1er est préservé
    // Attendre la récupération (220 ms) + charger 1500 ms mais l'écho initial dure 1500 ms -> utilisons J1 dès le début !
    const engRef = createEngine(makeConfig({ countdownMs: 0, roundMs: 60_000 }))
    engRef.start()
    engRef.step([
      { player: 0, type: 'chargeStart' },
      { player: 1, type: 'chargeStart' },
    ])
    stepN(engRef, 89) // les deux à 1500 ms
    engRef.step([{ player: 0, type: 'chargeRelease' }]) // J0 pose son écho
    expect(engRef.state.echo?.owner).toBe(0)
    const evRef = engRef.step([{ player: 1, type: 'chargeRelease' }]) // J1 demande un écho juste après
    expect(evRef).toContainEqual({ type: 'echo-refused', player: 1 })
    expect(engRef.state.echo?.owner).toBe(0)

    // Suite 1) Laisser l'écho de `eng` se déclencher au 90e pas après la relâche
    stepN(eng, 89)
    expect(eng.state.echo).not.toBeNull()
    const posBeforeEcho = eng.state.core.position
    const firedEv = eng.step([])
    expect(firedEv).toContainEqual({ type: 'echo-fired', dir: 1, power: 0.45 })
    expect(eng.state.echo).toBeNull()
    // Laisser amortir (avec passivité neutralisée : les deux passifs -> drift = 0)
    // Pour vérifier le déplacement total exact sans dérive, configurons passivity élevée
    const engMeasure = createEngine(makeConfig({ countdownMs: 0, roundMs: 60_000, passivity: { afterMs: 60_000, driftPerSec: 0 } }))
    engMeasure.start()
    engMeasure.step([{ player: 0, type: 'chargeStart' }])
    stepN(engMeasure, 89)
    engMeasure.step([{ player: 0, type: 'chargeRelease' }])
    stepN(engMeasure, 240) // 4 secondes après relâche : poussée principale (0.42) + écho (0.45*0.42 = 0.189)
    expect(engMeasure.state.core.position).toBeCloseTo(0.42 + 0.42 * 0.45, 2)
    expect(posBeforeEcho).toBeGreaterThan(0.35)

    // 3) Écho renversé puis dissipé
    const engRev = createEngine(makeConfig({ countdownMs: 0, roundMs: 60_000 }))
    engRev.start()
    engRev.step([{ player: 0, type: 'chargeStart' }])
    stepN(engRev, 89)
    engRev.step([{ player: 0, type: 'chargeRelease' }])
    stepN(engRev, 85) // reste 5 pas avant impact (83 ms < 300 ms)
    const parryStartEv = engRev.step([{ player: 1, type: 'parry' }])
    expect(parryStartEv).toContainEqual({ type: 'parry-start', player: 1 })
    stepN(engRev, 3)
    const revEv = engRev.step([]) // 90e pas : impact pendant parrying de J1 !
    expect(revEv).toContainEqual({ type: 'echo-reversed', player: 1, dir: -1 })
    expect(engRev.state.echo).toMatchObject({
      owner: 0,
      dir: -1,
      target: 0,
      remainingMs: 900,
      totalMs: 900,
      reversed: true,
    })

    // J0 contre-pare l'écho renversé (54 pas = 900 ms)
    stepN(engRev, 48)
    engRev.step([{ player: 0, type: 'parry' }])
    stepN(engRev, 4)
    const dissEv = engRev.step([]) // 54e pas : dissipé !
    expect(dissEv).toContainEqual({ type: 'echo-dissipated', player: 0 })
    expect(engRev.state.echo).toBeNull()
  })

  it('parade juste avant et juste après la fenêtre, récupération 500 ms et ne bloque pas une poussée directe', () => {
    // 1) Juste avant la fenêtre : parade 19 pas avant impact (316.7 ms > 300 ms) -> expire juste avant !
    const engEarly = createEngine(makeConfig({ countdownMs: 0 }))
    engEarly.start()
    engEarly.step([{ player: 0, type: 'chargeStart' }])
    stepN(engEarly, 89)
    engEarly.step([{ player: 0, type: 'chargeRelease' }]) // écho dans 90 pas
    stepN(engEarly, 71) // reste 19 pas
    engEarly.step([{ player: 1, type: 'parry' }]) // pas 1 de parade (reste 18)
    const evBeforeImpact = stepN(engEarly, 17) // pas 18 de parade -> expire et émet parry-miss (reste 1)
    expect(evBeforeImpact).toContainEqual({ type: 'parry-miss', player: 1, timing: 'early' })
    expect(engEarly.state.players[1].phase).toBe('recovering')
    expect(engEarly.state.players[1].phaseDurationMs).toBe(500)
    const evImpactEarly = engEarly.step([]) // 90e pas -> l'écho frappe !
    expect(evImpactEarly).toContainEqual({ type: 'echo-fired', dir: 1, power: 0.45 })

    // Vérifier la durée exacte de récupération de 500 ms (30 pas à 60 Hz, 1 déjà écoulé sur evImpactEarly)
    stepN(engEarly, 28)
    expect(engEarly.state.players[1].phase).toBe('recovering')
    engEarly.step([]) // 30e pas -> idle
    expect(engEarly.state.players[1].phase).toBe('idle')

    // 2) Bord exact de la fenêtre : parade 18 pas avant impact (300 ms exacts) -> réussit !
    const engEdge = createEngine(makeConfig({ countdownMs: 0 }))
    engEdge.start()
    engEdge.step([{ player: 0, type: 'chargeStart' }])
    stepN(engEdge, 89)
    engEdge.step([{ player: 0, type: 'chargeRelease' }]) // écho dans 90 pas
    stepN(engEdge, 72) // reste 18 pas
    engEdge.step([{ player: 1, type: 'parry' }]) // pas 1 de parade (reste 17)
    stepN(engEdge, 16) // pas 17 de parade (reste 1)
    const evEdge = engEdge.step([]) // pas 18 de parade + impact -> réussit !
    expect(evEdge).toContainEqual({ type: 'echo-reversed', player: 1, dir: -1 })
    expect(evEdge.some((e) => e.type === 'parry-miss')).toBe(false)

    // 3) Juste après la fenêtre : parade 1 pas après l'impact -> l'écho a déjà frappé
    const engLate = createEngine(makeConfig({ countdownMs: 0 }))
    engLate.start()
    engLate.step([{ player: 0, type: 'chargeStart' }])
    stepN(engLate, 89)
    engLate.step([{ player: 0, type: 'chargeRelease' }])
    stepN(engLate, 89)
    const evHit = engLate.step([]) // impact au 90e pas
    expect(evHit).toContainEqual({ type: 'echo-fired', dir: 1, power: 0.45 })
    const evLateParry = engLate.step([{ player: 1, type: 'parry' }])
    expect(evLateParry).toContainEqual({ type: 'parry-start', player: 1 })
    expect(engLate.state.echo).toBeNull()

    // 4) La parade ne bloque pas une poussée directe
    const engDirect = createEngine(makeConfig({ countdownMs: 0 }))
    engDirect.start()
    engDirect.step([{ player: 0, type: 'chargeStart' }])
    stepN(engDirect, 30)
    engDirect.step([
      { player: 1, type: 'parry' },
      { player: 0, type: 'chargeRelease' },
    ])
    expect(engDirect.state.core.position).toBeGreaterThan(0)
    expect(engDirect.state.core.velocity).toBeGreaterThan(0)
  })

  it('feinte : parry pendant charge annule la charge, dure 300 ms, sans poussée ni protection', () => {
    const engine = createEngine(makeConfig({ countdownMs: 0 }))
    engine.start()
    engine.step([{ player: 0, type: 'chargeStart' }])
    stepN(engine, 89)
    engine.step([{ player: 0, type: 'chargeRelease' }]) // écho vers J1 dans 90 pas
    stepN(engine, 80)
    engine.step([{ player: 1, type: 'chargeStart' }])
    stepN(engine, 5)
    const feintEv = engine.step([{ player: 1, type: 'parry' }])
    expect(feintEv).toContainEqual({ type: 'feint', player: 1 })
    expect(engine.state.players[1].phase).toBe('feinting')
    expect(engine.state.players[1].phaseDurationMs).toBe(300)
    // Aucune poussée de J1 -> l'écho arrive 3 pas plus tard et n'est PAS bloqué par la feinte
    stepN(engine, 2)
    const echoEv = engine.step([])
    expect(echoEv).toContainEqual({ type: 'echo-fired', dir: 1, power: 0.45 })
    // Durée totale feinte = 18 pas (4 déjà écoulés)
    stepN(engine, 13)
    expect(engine.state.players[1].phase).toBe('feinting')
    engine.step([])
    expect(engine.state.players[1].phase).toBe('idle')
  })

  it('dérive anti-passivité après 3 s, annulée si les deux joueurs sont passifs', () => {
    // 1) Les deux passifs -> drift = 0, position reste 0
    const engBoth = createEngine(makeConfig({ countdownMs: 0 }))
    engBoth.start()
    stepN(engBoth, 240) // 4 secondes
    expect(engBoth.state.players[0].passiveMs).toBeGreaterThanOrEqual(3000)
    expect(engBoth.state.players[1].passiveMs).toBeGreaterThanOrEqual(3000)
    expect(engBoth.state.drift).toBe(0)
    expect(engBoth.state.core.position).toBe(0)

    // 2) Seul J1 est passif (J0 charge et annule régulièrement) -> drift = +1 (vers le bord de J1)
    const engOne = createEngine(makeConfig({ countdownMs: 0 }))
    engOne.start()
    for (let i = 0; i < 240; i++) {
      if (i % 60 === 0) engOne.step([{ player: 0, type: 'chargeStart' }])
      else if (i % 60 === 5) engOne.step([{ player: 0, type: 'chargeCancel' }])
      else engOne.step([])
    }
    expect(engOne.state.players[0].passiveMs).toBeLessThan(3000)
    expect(engOne.state.players[1].passiveMs).toBeGreaterThanOrEqual(3000)
    expect(engOne.state.drift).toBe(1)
    expect(engOne.state.core.position).toBeGreaterThan(0)
  })

  it('bornes et fin au bord, au temps, prolongation, manche nulle, match nul et rematch propre', () => {
    // 1) Fin au bord (+1)
    const engEdge = createEngine(makeConfig({ countdownMs: 0 }))
    engEdge.start()
    let edgeEvents: GameEvent[] = []
    for (let roundPush = 0; roundPush < 5 && engEdge.state.phase === 'playing'; roundPush++) {
      edgeEvents.push(...engEdge.step([{ player: 0, type: 'chargeStart' }]))
      edgeEvents.push(...stepN(engEdge, 89))
      edgeEvents.push(...engEdge.step([{ player: 0, type: 'chargeRelease' }]))
      edgeEvents.push(...stepN(engEdge, 20))
    }
    expect(engEdge.state.core.position).toBe(1)
    expect(engEdge.state.phase).toBe('round-over')
    expect(engEdge.state.players[0].roundsWon).toBe(1)
    expect(edgeEvents).toContainEqual({ type: 'round-over', winner: 0, reason: 'edge' })

    // 2) Fin au temps (position > tieTolerance)
    const engTime = createEngine(makeConfig({ countdownMs: 0, roundMs: 2000 }))
    engTime.start()
    engTime.step([{ player: 0, type: 'chargeStart' }])
    engTime.step([{ player: 0, type: 'chargeRelease' }]) // légère poussée (~0.06 > 0.02)
    const timeEvents = stepN(engTime, 120)
    expect(timeEvents).toContainEqual({ type: 'round-over', winner: 0, reason: 'time' })
    expect(engTime.state.players[0].roundsWon).toBe(1)

    // 3) Prolongation gagnée immédiatement en dépassant overtimeLead
    const engOtLead = createEngine(makeConfig({ countdownMs: 0, roundMs: 500, overtimeMs: 6000 }))
    engOtLead.start()
    const otStartEv = stepN(engOtLead, 30) // 500 ms à position 0 -> overtime
    expect(otStartEv).toContainEqual({ type: 'overtime' })
    expect(engOtLead.state.overtime).toBe(true)
    engOtLead.step([{ player: 1, type: 'chargeStart' }])
    stepN(engOtLead, 60) // ~1 s -> > 0.25 travel
    const otLeadEv = [
      ...engOtLead.step([{ player: 1, type: 'chargeRelease' }]),
      ...stepN(engOtLead, 40),
    ]
    expect(otLeadEv).toContainEqual({ type: 'round-over', winner: 1, reason: 'overtime' })

    // 4) Prolongation gagnée au bout des 6 s (0.02 < |pos| <= 0.2)
    const engOtEnd = createEngine(makeConfig({ countdownMs: 0, roundMs: 500, overtimeMs: 1000 }))
    engOtEnd.start()
    stepN(engOtEnd, 30) // entre en overtime
    engOtEnd.step([{ player: 0, type: 'chargeStart' }])
    engOtEnd.step([{ player: 0, type: 'chargeRelease' }]) // ~0.06 (entre 0.02 et 0.20)
    const otEndEv = stepN(engOtEnd, 60)
    expect(otEndEv).toContainEqual({ type: 'round-over', winner: 0, reason: 'overtime' })

    // 5) Manche nulle puis 2e manche nulle d'affilée -> match nul
    const engNull = createEngine(makeConfig({ countdownMs: 0, roundMs: 500, overtimeMs: 500, roundOverMs: 100 }))
    engNull.start()
    const r1Ev = stepN(engNull, 60) // 30 + 30 pas à pos 0 -> manche nulle
    expect(r1Ev).toContainEqual({ type: 'round-over', winner: null, reason: 'null' })
    expect(engNull.state.phase).toBe('round-over')
    expect(engNull.state.players[0].roundsWon).toBe(0)
    expect(engNull.state.players[1].roundsWon).toBe(0)

    stepN(engNull, 6) // fin round-over -> manche 2 en playing
    expect(engNull.state.round).toBe(2)
    expect(engNull.state.phase).toBe('playing')

    const r2Ev = stepN(engNull, 60) // 2e manche nulle d'affilée -> match nul !
    expect(r2Ev).toContainEqual({ type: 'round-over', winner: null, reason: 'null' })
    expect(r2Ev).toContainEqual({ type: 'match-over', winner: null })
    expect(engNull.state.phase).toBe('match-over')
    expect(engNull.state.matchWinner).toBeNull()

    // step() ne fait plus rien en match-over
    const tickAtOver = engNull.state.tick
    expect(engNull.step([{ player: 0, type: 'chargeStart' }])).toEqual([])
    expect(engNull.state.tick).toBe(tickAtOver)

    // 6) Rematch propre via start()
    engNull.start()
    expect(engNull.state.tick).toBe(0)
    expect(engNull.state.phase).toBe('playing')
    expect(engNull.state.round).toBe(1)
    expect(engNull.state.matchWinner).toBeNull()
    expect(engNull.state.lastRoundWinner).toBeNull()
    expect(engNull.state.core).toEqual({ position: 0, velocity: 0 })
    expect(engNull.state.players[0].roundsWon).toBe(0)
    expect(engNull.state.players[1].roundsWon).toBe(0)
  })

  it('pause() pendant playing annule les charges (sans feinte ni poussée) et fige step()', () => {
    const engine = createEngine(makeConfig({ countdownMs: 0 }))
    engine.start()
    engine.step([
      { player: 0, type: 'chargeStart' },
      { player: 1, type: 'chargeStart' },
    ])
    stepN(engine, 40)
    expect(engine.state.players[0].phase).toBe('charging')
    expect(engine.state.players[1].phase).toBe('charging')

    const tickBefore = engine.state.tick
    engine.pause()
    expect(engine.state.paused).toBe(true)
    expect(engine.state.players[0].phase).toBe('idle')
    expect(engine.state.players[1].phase).toBe('idle')
    expect(engine.state.players[0].power).toBe(0)
    expect(engine.state.core.position).toBe(0)
    expect(engine.state.core.velocity).toBe(0)

    // step() ne fait rien en pause
    expect(engine.step([{ player: 0, type: 'chargeRelease' }])).toEqual([])
    expect(engine.state.tick).toBe(tickBefore)

    engine.resume()
    expect(engine.state.paused).toBe(false)
    // chargeRelease après reprise est ignoré car la charge a été annulée
    const afterResume = engine.step([{ player: 0, type: 'chargeRelease' }])
    expect(afterResume).toEqual([])
    expect(engine.state.core.position).toBe(0)
    expect(engine.state.tick).toBe(tickBefore + 1)
  })
})
