import { describe, expect, it } from 'vitest'
import type { BotLevel, BotProfile, GameState, PlayerAction } from '@/contracts'
import { defaultConfig } from '@/contracts/config'
import { createBot } from '@/game/bots'
import { createEngine } from '@/game/core'

const PROFILES: readonly BotProfile[] = ['aggressive', 'defensive', 'echo-master']
const LEVELS: readonly BotLevel[] = [1, 2, 3, 4, 5]
const MAX_MATCH_TICKS = 15_000

type SimStrategy = (state: GameState) => readonly PlayerAction[]
type StrategyFactory = (seed: number) => SimStrategy

function createRng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function makeChargeStrategy(
  ms: number,
  parry: boolean,
  err = 0,
  hesitationMs = 0,
): StrategyFactory {
  const hesitationTicks = Math.round(hesitationMs / defaultConfig.tickMs)
  return (seed: number): SimStrategy => {
    const rng = createRng(seed)
    const sampleGoal = (): number => ms + (rng() * 2 - 1) * err
    const sampleReact = (): number => 150 + (rng() * 2 - 1) * err * 1.3

    let goal = sampleGoal()
    let react = sampleReact()
    let idleTicks = 0
    let lastRound = -1
    let hadChargeInRound = false

    return (s: GameState): readonly PlayerAction[] => {
      if (s.round !== lastRound) {
        lastRound = s.round
        idleTicks = 0
        hadChargeInRound = false
        goal = sampleGoal()
        react = sampleReact()
      }

      const me = s.players[0]
      const e = s.echo
      if (me.phase === 'idle') {
        if (parry && e?.target === 0 && e.remainingMs < 700) {
          return e.remainingMs < react ? [{ player: 0, type: 'parry' }] : []
        }
        if (hadChargeInRound && idleTicks < hesitationTicks) {
          idleTicks += 1
          return []
        }
        idleTicks = 0
        return [{ player: 0, type: 'chargeStart' }]
      }

      idleTicks = 0
      if (me.phase === 'charging') {
        hadChargeInRound = true
        if (me.phaseMs < 20) {
          goal = sampleGoal()
          react = sampleReact()
        }
        if (me.phaseMs >= goal || (parry && e?.target === 0 && e.remainingMs < 420)) {
          return [{ player: 0, type: 'chargeRelease' }]
        }
      }

      return []
    }
  }
}

const makeIdleStrategy: StrategyFactory = () => () => []
const makeSpamParryStrategy: StrategyFactory = () => (s) =>
  s.players[0].phase === 'idle' ? [{ player: 0, type: 'parry' }] : []

interface CellStats {
  winRate: number
  avgDurationSec: number
  unfinished: number
  perProfile: Record<BotProfile, number>
}

function measureCell(
  factory: StrategyFactory,
  level: BotLevel,
  matches: number,
  seedBase: number,
): CellStats {
  let wins = 0
  let totalSec = 0
  let unfinished = 0
  const profileWins: Record<BotProfile, number> = { aggressive: 0, defensive: 0, 'echo-master': 0 }
  const profileCount: Record<BotProfile, number> = { aggressive: 0, defensive: 0, 'echo-master': 0 }

  for (let i = 0; i < matches; i++) {
    const profile = PROFILES[i % PROFILES.length]!
    profileCount[profile] += 1
    const engine = createEngine(defaultConfig)
    const bot = createBot({ player: 1, profile, level, seed: seedBase + i * 77 + 1 })
    const player = factory(seedBase + i * 131 + 17)
    engine.start()

    let ticks = 0
    while (engine.state.phase !== 'match-over' && ticks < MAX_MATCH_TICKS) {
      const actions =
        engine.state.phase === 'playing' ? [...player(engine.state), ...bot.decide(engine.state)] : []
      engine.step(actions)
      ticks += 1
    }

    if (engine.state.phase !== 'match-over') {
      unfinished += 1
    } else if (engine.state.matchWinner === 0) {
      wins += 1
      profileWins[profile] += 1
    }
    totalSec += engine.state.tick / 60
  }

  return {
    winRate: wins / matches,
    avgDurationSec: totalSec / matches,
    unfinished,
    perProfile: {
      aggressive: profileWins.aggressive / Math.max(1, profileCount.aggressive),
      defensive: profileWins.defensive / Math.max(1, profileCount.defensive),
      'echo-master': profileWins['echo-master'] / Math.max(1, profileCount['echo-master']),
    },
  }
}

interface TargetSpec {
  readonly name: string
  readonly factory: StrategyFactory
  readonly seedBase: number
  readonly bounds: Record<BotLevel, readonly [number, number]>
}

const TARGETS: readonly TargetSpec[] = [
  {
    name: 'martèlement 30 ms',
    factory: makeChargeStrategy(30, false, 0, 0),
    seedBase: 10_000,
    bounds: {
      1: [0.6, 0.95],
      2: [0.15, 0.5],
      3: [0, 0.1],
      4: [0, 0.05],
      5: [0, 0.05],
    },
  },
  {
    name: '1500 ms sans parade',
    factory: makeChargeStrategy(1500, false, 0, 0),
    seedBase: 20_000,
    bounds: {
      1: [0.85, 1],
      2: [0.7, 1],
      3: [0.5, 0.8],
      4: [0.25, 0.5],
      5: [0, 0.3],
    },
  },
  {
    name: 'humain moyen (+250 ms)',
    factory: makeChargeStrategy(1650, true, 200, 250),
    seedBase: 30_000,
    bounds: {
      1: [0.9, 1],
      2: [0.75, 1],
      3: [0.55, 0.8],
      4: [0.35, 0.6],
      5: [0.15, 0.4],
    },
  },
]

describe('Stratégies face aux bots (LOGIC-002)', () => {
  const MATCHES_PER_CELL = 60

  for (const spec of TARGETS) {
    it(
      `respecte les bornes pour "${spec.name}" du niveau 1 au niveau 5`,
      () => {
        const results = LEVELS.map((level) => ({
          level,
          stats: measureCell(spec.factory, level, MATCHES_PER_CELL, spec.seedBase + level * 1000),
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
        }
      },
      15_000,
    )
  }

  it('bat systématiquement les joueurs inactifs (rien et spamParry) sur tous les niveaux', () => {
    for (const [name, factory, seedBase] of [
      ['rien', makeIdleStrategy, 40_000],
      ['spamParry', makeSpamParryStrategy, 50_000],
    ] as const) {
      for (const level of LEVELS) {
        const stats = measureCell(factory, level, 15, seedBase + level * 1000)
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
        const opp = makeChargeStrategy(1650, true, 200, 250)(70_000 + i * 89)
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
