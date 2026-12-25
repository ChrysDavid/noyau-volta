import { describe, expect, it } from 'vitest'
import type { GameEngine, GameEvent, PlayerAction, PlayerId } from '@/contracts'
import { defaultConfig } from '@/contracts/config'
import { createEngine } from '@/game/core'

const ticks = (ms: number) => Math.round(ms / defaultConfig.tickMs)
const act = (player: PlayerId, type: PlayerAction['type']): PlayerAction => ({ player, type })

function run(e: GameEngine, n: number): GameEvent[] {
  const out: GameEvent[] = []
  for (let i = 0; i < n; i++) out.push(...e.step([]))
  return out
}

/** Écho du joueur 1 en route vers le joueur 0. */
function withEcho(): GameEngine {
  const e = createEngine({ ...defaultConfig, countdownMs: 0 })
  e.start()
  e.step([act(1, 'chargeStart')])
  run(e, ticks(1600))
  e.step([act(1, 'chargeRelease')])
  expect(e.state.echo?.target).toBe(0)
  return e
}

/** Pare quand il reste `ms` avant l'impact (négatif : après). */
function parryAt(ms: number): GameEvent[] {
  const e = withEcho()
  run(e, ticks(defaultConfig.echo.delayMs - ms))
  return [...e.step([act(0, 'parry')]), ...run(e, ticks(400))]
}

describe('parade : raison du raté', () => {
  it('trop tôt, trop tard, sans écho', () => {
    const miss = (ms: number) => parryAt(ms).find((x) => x.type === 'parry-miss')
    expect(miss(600)).toMatchObject({ player: 0, timing: 'early' })
    expect(miss(-200)).toMatchObject({ player: 0, timing: 'late' })
    expect(miss(-900)).toMatchObject({ player: 0, timing: 'none' })
  })

  it('appuyer sur le dernier temps du rythme réussit, avec 80 ms de marge de chaque côté', () => {
    const beat = defaultConfig.parry.cueMs.at(-1)!
    for (const off of [-80, 0, 80]) {
      expect(parryAt(beat + off).some((x) => x.type === 'echo-reversed' && x.player === 0)).toBe(true)
    }
  })
})

describe('feinte : garde une partie de la charge', () => {
  const feintThenCharge = (waitMs: number) => {
    const e = createEngine({ ...defaultConfig, countdownMs: 0 })
    e.start()
    e.step([act(0, 'chargeStart')])
    run(e, ticks(1000))
    e.step([act(0, 'parry')])
    run(e, ticks(defaultConfig.feint.signalMs + waitMs))
    e.step([act(0, 'chargeStart')])
    return e.state.players[0].phaseMs
  }

  it('rendue si on recharge à temps, perdue sinon', () => {
    expect(feintThenCharge(100)).toBeGreaterThan(1000 * defaultConfig.feint.keepRatio - 50)
    expect(feintThenCharge(defaultConfig.feint.keepMs + 200)).toBeLessThan(50)
  })

  it('ne passe pas à la manche suivante', () => {
    const e = createEngine({ ...defaultConfig, countdownMs: 0 })
    e.start()
    e.step([act(0, 'chargeStart')])
    run(e, ticks(1000))
    e.step([act(0, 'parry')])
    e.start()
    e.step([act(0, 'chargeStart')])
    expect(e.state.players[0].phaseMs).toBeLessThan(50)
  })
})

describe('parer pendant une charge', () => {
  it('pare aussitôt si un écho arrive, et garde la moitié de la charge', () => {
    const e = withEcho()
    e.step([act(0, 'chargeStart')])
    run(e, ticks(defaultConfig.echo.delayMs - 200))
    const evs = [...e.step([act(0, 'parry')]), ...run(e, ticks(300))]
    expect(evs.map((x) => x.type)).toContain('parry-start')
    expect(evs.map((x) => x.type)).not.toContain('feint')
    expect(evs.map((x) => x.type)).toContain('echo-reversed')
    e.step([act(0, 'chargeStart')])
    expect(e.state.players[0].phaseMs).toBeGreaterThan(1300 * defaultConfig.feint.keepRatio - 50)
  })
})
