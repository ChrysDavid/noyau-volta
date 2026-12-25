import { describe, expect, it } from 'vitest'
import type { BotLevel, BotProfile } from '@/contracts'
import { defaultConfig } from '@/contracts/config'
import { createBot } from '@/game/bots'
import { createEngine } from '@/game/core'
import {
  LEVELS,
  MAX_MATCH_TICKS,
  makeAverageHumanStrategy,
  makeIdleStrategy,
  makeLongNoParryStrategy,
  makeSpam30Strategy,
  makeSpamParryStrategy,
  measureVsBots,
  type StrategyFactory,
} from './sim-helpers'

interface TargetSpec {
  readonly name: string
  readonly factory: StrategyFactory
  readonly seedBase: number
  readonly bounds: Record<BotLevel, readonly [number, number]>
}

const TARGETS: readonly TargetSpec[] = [
  {
    name: 'martèlement 30 ms',
    factory: makeSpam30Strategy,
    seedBase: 10_000,
    bounds: {
      1: [0.35, 0.7],
      2: [0.1, 0.4],
      3: [0, 0.1],
      4: [0, 0.05],
      5: [0, 0.05],
    },
  },
  {
    name: 'longues sans parade',
    factory: makeLongNoParryStrategy,
    seedBase: 20_000,
    bounds: {
      1: [0.45, 0.7],
      2: [0.3, 0.55],
      3: [0.15, 0.4],
      4: [0.05, 0.25],
      5: [0, 0.15],
    },
  },
]

describe('Stratégies basiques face aux bots (LOGIC-003)', () => {
  const MATCHES_PER_CELL = 120

  for (const spec of TARGETS) {
    it(
      `respecte les bornes pour "${spec.name}" du niveau 1 au niveau 5 (120 matchs/case)`,
      () => {
        const results = LEVELS.map((level) => ({
          level,
          stats: measureVsBots(spec.factory, level, MATCHES_PER_CELL, spec.seedBase + level * 1000),
        }))
        const summary = results.map(({ level, stats }) => {
          const pct = (stats.winRate * 100).toFixed(1)
          const profStr = `A:${Math.round(stats.perProfile.aggressive * 100)}/D:${Math.round(stats.perProfile.defensive * 100)}/E:${Math.round(stats.perProfile['echo-master'] * 100)}`
          return `N${level} ${pct}% (${profStr}) ${Math.round(stats.avgDurationSec)}s`
        })
        console.log(`${spec.name.padEnd(24)} | ${summary.join(' | ')}`)

        for (const { level, stats } of results) {
          const [minRate, maxRate] = spec.bounds[level]
          const pct = (stats.winRate * 100).toFixed(1)
          const profStr = `A:${Math.round(stats.perProfile.aggressive * 100)}/D:${Math.round(stats.perProfile.defensive * 100)}/E:${Math.round(stats.perProfile['echo-master'] * 100)}`
          expect(stats.unfinished, `${spec.name} N${level} matchs non terminés`).toBe(0)
          expect(stats.avgDurationSec, `${spec.name} N${level} durée moyenne`).toBeLessThan(80)
          expect(stats.winRate, `${spec.name} N${level} (${pct}%, ${profStr})`).toBeGreaterThanOrEqual(minRate)
          expect(stats.winRate, `${spec.name} N${level} (${pct}%, ${profStr})`).toBeLessThanOrEqual(maxRate)
          if (level < 3) {
            expect(stats.botFeints, `${spec.name} N${level} feintes interdites avant N3`).toBe(0)
          }
        }
      },
      30_000,
    )
  }

  it('bat systématiquement les joueurs inactifs (rien et spamParry) sur tous les niveaux', () => {
    for (const [name, factory, seedBase] of [
      ['rien', makeIdleStrategy, 40_000],
      ['spamParry', makeSpamParryStrategy, 50_000],
    ] as const) {
      for (const level of LEVELS) {
        const stats = measureVsBots(factory, level, 15, seedBase + level * 1000)
        expect(stats.unfinished, `${name} N${level}`).toBe(0)
        expect(stats.avgDurationSec, `${name} N${level}`).toBeLessThan(80)
        expect(stats.winRate, `${name} N${level}`).toBe(0)
      }
    }
  })

  it('garde aggressive reconnaissable avec des charges plus courtes et plus fréquentes', () => {
    const measureCharges = (profile: BotProfile): { avgChargeMs: number; pushesPerMin: number } => {
      let totalPushDurationMs = 0
      let pushCount = 0
      let totalPlayingTicks = 0
      const matches = 18

      for (let i = 0; i < matches; i++) {
        const engine = createEngine({ ...defaultConfig, countdownMs: 0, roundOverMs: 0 })
        const bot = createBot({ player: 1, profile, level: 4, seed: 60_000 + i * 53 })
        const opp = makeAverageHumanStrategy(0, 70_000 + i * 89)
        engine.start()

        let chargingMs = 0
        let ticks = 0
        while (engine.state.phase !== 'match-over' && ticks < MAX_MATCH_TICKS) {
          const prevBot = engine.state.players[1]
          if (prevBot.phase === 'charging') {
            chargingMs = prevBot.phaseMs
          }
          const actions =
            engine.state.phase === 'playing' ? [...opp(engine.state), ...bot.decide(engine.state)] : []
          const events = engine.step(actions)
          if (engine.state.phase === 'playing') totalPlayingTicks += 1
          for (const ev of events) {
            if (ev.type === 'push' && ev.player === 1) {
              pushCount += 1
              totalPushDurationMs += chargingMs
              chargingMs = 0
            }
          }
          ticks += 1
        }
      }

      const minutes = totalPlayingTicks / (60 * 60)
      return {
        avgChargeMs: pushCount > 0 ? totalPushDurationMs / pushCount : 0,
        pushesPerMin: minutes > 0 ? pushCount / minutes : 0,
      }
    }

    const agg = measureCharges('aggressive')
    const def = measureCharges('defensive')
    const em = measureCharges('echo-master')
    console.log(
      `Charges N4 | agg=${Math.round(agg.avgChargeMs)}ms (${agg.pushesPerMin.toFixed(1)}/min) | def=${Math.round(def.avgChargeMs)}ms (${def.pushesPerMin.toFixed(1)}/min) | em=${Math.round(em.avgChargeMs)}ms (${em.pushesPerMin.toFixed(1)}/min)`,
    )

    expect(agg.avgChargeMs).toBeLessThan(def.avgChargeMs)
    expect(agg.avgChargeMs).toBeLessThan(em.avgChargeMs)
    expect(agg.pushesPerMin).toBeGreaterThan(def.pushesPerMin)
    expect(agg.pushesPerMin).toBeGreaterThan(em.pushesPerMin)
  })
})
