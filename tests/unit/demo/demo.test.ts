import { describe, expect, it } from 'vitest'
import type { GameEvent, GameState } from '@/contracts'
import { defaultConfig } from '@/contracts/config'
import { createDemo, type Demo, type DemoStage } from '@/game/demo'

interface RecordedStep {
  readonly stage: DemoStage
  readonly events: readonly GameEvent[]
  readonly prev: GameState
  readonly state: GameState
  readonly done: boolean
}

function runFullDemo(demo: Demo): RecordedStep[] {
  const trace: RecordedStep[] = []
  const maxSteps = 2000
  while (!demo.done && trace.length < maxSteps) {
    const result = demo.step()
    trace.push({
      stage: result.stage,
      events: result.events,
      prev: demo.prev,
      state: demo.state,
      done: demo.done,
    })
  }
  return trace
}

describe('createDemo', () => {
  it('démarre directement en jeu sans compte à rebours et dure au plus 15 s', () => {
    const demo = createDemo()
    expect(demo.done).toBe(false)
    expect(demo.state.phase).toBe('playing')
    expect(demo.state.tick).toBe(0)
    expect(demo.prev).toEqual(demo.state)

    const trace = runFullDemo(demo)
    expect(demo.done).toBe(true)

    const durationMs = trace.length * defaultConfig.tickMs
    expect(durationMs).toBeGreaterThan(0)
    expect(durationMs).toBeLessThanOrEqual(15_000)

    const allEvents = trace.flatMap((t) => t.events)
    expect(allEvents.some((e) => e.type === 'countdown')).toBe(false)
    expect(allEvents.some((e) => e.type === 'round-over' || e.type === 'match-over')).toBe(false)

    // Une fois terminée, step() n'avance plus l'état
    const finalState = demo.state
    const extra = demo.step()
    expect(extra.events).toEqual([])
    expect(extra.stage).toBe('parry')
    expect(demo.done).toBe(true)
    expect(demo.state).toEqual(finalState)
    expect(demo.prev).toEqual(finalState)
  })

  it('enchaîne les trois étapes dans l ordre exact charge -> echo -> parry', () => {
    const demo = createDemo()
    const trace = runFullDemo(demo)

    const transitions: DemoStage[] = []
    for (const entry of trace) {
      if (transitions.length === 0 || transitions[transitions.length - 1] !== entry.stage) {
        transitions.push(entry.stage)
      }
    }

    expect(transitions).toEqual(['charge', 'echo', 'parry'])

    // Vérifie la continuité prev -> state sur toute la durée
    for (let i = 1; i < trace.length; i += 1) {
      expect(trace[i].prev).toEqual(trace[i - 1].state)
      expect(trace[i].state.tick).toBe(trace[i - 1].state.tick + 1)
    }
  })

  it('émet réellement tous les événements attendus dans chaque étape', () => {
    const demo = createDemo()
    const trace = runFullDemo(demo)

    const byStage: Record<DemoStage, GameEvent[]> = {
      charge: [],
      echo: [],
      parry: [],
    }
    for (const entry of trace) {
      byStage[entry.stage].push(...entry.events)
      expect(Math.abs(entry.state.core.position)).toBeLessThan(1)
    }

    // Étape 'charge' : joueur 0 charge moyennement et pousse sans écho
    expect(byStage.charge).toContainEqual({ type: 'charge-start', player: 0 })
    const chargePushes = byStage.charge.filter(
      (e): e is Extract<GameEvent, { type: 'push' }> => e.type === 'push' && e.player === 0,
    )
    expect(chargePushes).toHaveLength(1)
    const lightPower = defaultConfig.charge.lightTravel / defaultConfig.charge.fullTravel
    expect(chargePushes[0].power).toBeGreaterThan(lightPower)
    expect(chargePushes[0].power).toBeLessThan(1)
    expect(byStage.charge.some((e) => e.type === 'echo-armed' || e.type === 'echo-scheduled')).toBe(false)

    // Étape 'echo' : charge longue, écho armé, programmé et déclenché
    expect(byStage.echo).toContainEqual({ type: 'charge-start', player: 0 })
    expect(byStage.echo).toContainEqual({ type: 'echo-armed', player: 0 })
    expect(byStage.echo).toContainEqual({ type: 'push', player: 0, power: 1 })
    expect(byStage.echo).toContainEqual({ type: 'echo-scheduled', player: 0, dir: 1 })
    expect(byStage.echo).toContainEqual({
      type: 'echo-fired',
      dir: 1,
      power: defaultConfig.echo.ratio,
    })

    // Étape 'parry' : joueur 1 charge longtemps, joueur 0 pare l'écho et le renverse
    expect(byStage.parry).toContainEqual({ type: 'charge-start', player: 1 })
    expect(byStage.parry).toContainEqual({ type: 'echo-armed', player: 1 })
    expect(byStage.parry).toContainEqual({ type: 'push', player: 1, power: 1 })
    expect(byStage.parry).toContainEqual({ type: 'echo-scheduled', player: 1, dir: -1 })
    expect(byStage.parry).toContainEqual({ type: 'parry-start', player: 0 })
    expect(byStage.parry).toContainEqual({ type: 'echo-reversed', player: 0, dir: 1 })
    expect(byStage.parry).toContainEqual({
      type: 'echo-fired',
      dir: 1,
      power: defaultConfig.echo.reversedRatio,
    })

    // Aucun incident non prévu
    const allEvents = trace.flatMap((t) => t.events)
    expect(allEvents.some((e) => e.type === 'overload')).toBe(false)
    expect(allEvents.some((e) => e.type === 'parry-miss')).toBe(false)
    expect(allEvents.some((e) => e.type === 'echo-refused')).toBe(false)
  })

  it('rejoue une séquence rigoureusement identique après reset()', () => {
    const demo = createDemo()
    const firstRun = runFullDemo(demo)

    demo.reset()
    expect(demo.done).toBe(false)
    expect(demo.state.tick).toBe(0)
    expect(demo.state.phase).toBe('playing')
    expect(demo.prev).toEqual(demo.state)

    const secondRun = runFullDemo(demo)
    expect(secondRun).toEqual(firstRun)

    // Reset en milieu de démo
    demo.reset()
    for (let i = 0; i < 150; i += 1) {
      demo.step()
    }
    expect(demo.done).toBe(false)
    demo.reset()
    const thirdRun = runFullDemo(demo)
    expect(thirdRun).toEqual(firstRun)

    // Déterminisme entre deux instances distinctes
    const otherRun = runFullDemo(createDemo())
    expect(otherRun).toEqual(firstRun)
  })
})
