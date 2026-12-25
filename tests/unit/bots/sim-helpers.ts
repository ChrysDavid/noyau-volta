import type { BotLevel, BotProfile, GameState, PlayerAction, PlayerId } from '@/contracts'
import { defaultConfig, type GameConfig } from '@/contracts/config'
import { createBot } from '@/game/bots'
import { createEngine } from '@/game/core'

export const PROFILES: readonly BotProfile[] = ['aggressive', 'defensive', 'echo-master']
export const LEVELS: readonly BotLevel[] = [1, 2, 3, 4, 5]
export const MAX_MATCH_TICKS = 15_000
export const FAST_CONFIG: GameConfig = { ...defaultConfig, countdownMs: 0, roundOverMs: 0 }

export type SimStrategy = (state: GameState) => readonly PlayerAction[]
export type StrategyFactory = (player: PlayerId, seed: number, cfg?: GameConfig) => SimStrategy

export function createRng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Stratégie à charge fixe ± erreur (compatible avec LOGIC-002 : martèlement 30 ms et humain moyen). */
export function makeChargeStrategy(
  ms: number,
  parry: boolean,
  err = 0,
  hesitationMs = 0,
): StrategyFactory {
  const hesitationTicks = Math.round(hesitationMs / defaultConfig.tickMs)
  return (player: PlayerId, seed: number): SimStrategy => {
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

      const me = s.players[player]
      const e = s.echo
      if (me.phase === 'idle') {
        if (parry && e?.target === player && e.remainingMs < 700) {
          return e.remainingMs < react ? [{ player, type: 'parry' }] : []
        }
        if (hadChargeInRound && idleTicks < hesitationTicks) {
          idleTicks += 1
          return []
        }
        idleTicks = 0
        return [{ player, type: 'chargeStart' }]
      }

      idleTicks = 0
      if (me.phase === 'charging') {
        hadChargeInRound = true
        if (me.phaseMs < 20) {
          goal = sampleGoal()
          react = sampleReact()
        }
        if (me.phaseMs >= goal || (parry && e?.target === player && e.remainingMs < 420)) {
          return [{ player, type: 'chargeRelease' }]
        }
      }

      return []
    }
  }
}

export interface HumanStrategyOptions {
  readonly minMs: number
  readonly maxMs: number
  readonly parry?: boolean
  readonly parryChance?: number
  readonly revParryChance?: number
  readonly parryErrMs?: number
  readonly revParryErrMs?: number
  readonly uniformParryErr?: boolean
  readonly hesitationMs?: number
  readonly feintToParry?: boolean
}

/** Stratégie humaine paramétrée à plage de charge, hésitation et erreur de parade. */
export function makeHumanStrategy(opts: HumanStrategyOptions): StrategyFactory {
  const {
    minMs,
    maxMs,
    parry = false,
    parryChance = 1,
    revParryChance = parryChance,
    parryErrMs = 200,
    revParryErrMs = parryErrMs,
    uniformParryErr = false,
    hesitationMs = 0,
    feintToParry = false,
  } = opts

  return (player: PlayerId, seed: number, cfg: GameConfig = defaultConfig): SimStrategy => {
    const rng = createRng(seed)
    const tickMs = cfg.tickMs
    const hesitationTicks = Math.round(hesitationMs / tickMs)
    const sampleGoal = (): number => minMs + rng() * (maxMs - minMs)

    let goal = sampleGoal()
    let idleTicks = 0
    let lastRound = -1
    let hadCharge = false
    let trackedKey = ''
    let trackedRem = -1
    let willParry = false
    let parryAtMs = 150
    let triedParry = false

    return (s: GameState): readonly PlayerAction[] => {
      if (s.round !== lastRound) {
        lastRound = s.round
        idleTicks = 0
        hadCharge = false
        goal = sampleGoal()
        trackedKey = ''
        trackedRem = -1
        willParry = false
        triedParry = false
      }

      const me = s.players[player]
      const e = s.echo
      if (parry && e && e.target === player) {
        const key = `${e.owner}:${e.target}:${e.reversed ? 1 : 0}:${e.totalMs}`
        if (key !== trackedKey || e.remainingMs > trackedRem + tickMs) {
          trackedKey = key
          triedParry = false
          willParry = rng() < (e.reversed ? revParryChance : parryChance)
          const err = e.reversed ? revParryErrMs : parryErrMs
          const jitter = uniformParryErr ? (rng() * 2 - 1) * err : (rng() - rng()) * err
          parryAtMs = 150 + jitter
        }
        trackedRem = e.remainingMs
      } else {
        trackedKey = ''
        trackedRem = -1
        willParry = false
        triedParry = false
      }

      if (me.phase === 'idle') {
        if (parry && e?.target === player && willParry && !triedParry) {
          const triggerMs = uniformParryErr ? parryAtMs : Math.max(18, parryAtMs)
          if (e.remainingMs <= triggerMs) {
            triedParry = true
            return [{ player, type: 'parry' }]
          }
          const holdMs = uniformParryErr ? 700 : Math.max(380, parryAtMs + cfg.charge.recoveryMs + 100)
          if (e.remainingMs < holdMs) return []
        }
        if (hadCharge && idleTicks < hesitationTicks) {
          idleTicks += 1
          return []
        }
        idleTicks = 0
        return [{ player, type: 'chargeStart' }]
      }

      idleTicks = 0
      if (me.phase === 'charging') {
        hadCharge = true
        if (me.phaseMs < 20) goal = sampleGoal()

        if (parry && e?.target === player && willParry && !triedParry) {
          const targetRem = Math.max(80, Math.min(260, parryAtMs))
          const relNeedMs = uniformParryErr ? 420 : cfg.charge.recoveryMs + targetRem + 20
          if (e.remainingMs <= relNeedMs) {
            // Feinte tactique : garde sa charge et pare directement. Sinon : relâche pour redevenir libre à temps.
            if (!feintToParry) return [{ player, type: 'chargeRelease' }]
            if (e.remainingMs > targetRem) return []
            triedParry = true
            return [{ player, type: 'parry' }]
          }
        }

        if (me.phaseMs >= goal) {
          return [{ player, type: 'chargeRelease' }]
        }
      }

      return []
    }
  }
}

export const makeSpam30Strategy: StrategyFactory = makeChargeStrategy(30, false, 0, 0)
export const makeLongNoParryStrategy: StrategyFactory = makeHumanStrategy({
  minMs: 1500,
  maxMs: 1700,
  parry: false,
  hesitationMs: 0,
})
export const makeBeginnerStrategy: StrategyFactory = makeHumanStrategy({
  minMs: 500,
  maxMs: 1700,
  parry: true,
  parryChance: 0.5,
  parryErrMs: 200,
  uniformParryErr: true,
  hesitationMs: 450,
})
export const makeAverageHumanStrategy: StrategyFactory = makeChargeStrategy(1650, true, 200, 250)
export const makeMedParryHumanStrategy: StrategyFactory = makeHumanStrategy({
  minMs: 600,
  maxMs: 800,
  parry: true,
  parryChance: 1,
  revParryChance: 1,
  parryErrMs: 260,
  revParryErrMs: 260,
  uniformParryErr: true,
  hesitationMs: 250,
  feintToParry: false,
})
export const makeIdleStrategy: StrategyFactory = () => () => []
export const makeSpamParryStrategy: StrategyFactory = (player) => (s) =>
  s.players[player].phase === 'idle' ? [{ player, type: 'parry' }] : []

export interface MatchResult {
  readonly winner: PlayerId | null
  readonly durationSec: number
  readonly unfinished: boolean
  readonly feints: readonly [number, number]
}

export function runMatch(
  p0: SimStrategy,
  p1: SimStrategy,
  cfg: GameConfig = defaultConfig,
): MatchResult {
  const engine = createEngine(cfg)
  engine.start()
  let ticks = 0
  let f0 = 0
  let f1 = 0
  while (engine.state.phase !== 'match-over' && ticks < MAX_MATCH_TICKS) {
    const actions =
      engine.state.phase === 'playing' ? [...p0(engine.state), ...p1(engine.state)] : []
    const events = engine.step(actions)
    for (const e of events) {
      if (e.type === 'feint') {
        if (e.player === 0) f0 += 1
        else f1 += 1
      }
    }
    ticks += 1
  }
  return {
    winner: engine.state.phase === 'match-over' ? engine.state.matchWinner : null,
    durationSec: engine.state.tick / 60,
    unfinished: engine.state.phase !== 'match-over',
    feints: [f0, f1],
  }
}

export interface CellStats {
  readonly winRate: number
  readonly avgDurationSec: number
  readonly unfinished: number
  readonly botFeints: number
  readonly perProfile: Record<BotProfile, number>
}

export function measureVsBots(
  factory: StrategyFactory,
  level: BotLevel,
  matches: number,
  seedBase: number,
  cfg: GameConfig = defaultConfig,
): CellStats {
  let wins = 0
  let totalSec = 0
  let unfinished = 0
  let botFeints = 0
  const profileWins: Record<BotProfile, number> = { aggressive: 0, defensive: 0, 'echo-master': 0 }
  const profileCount: Record<BotProfile, number> = { aggressive: 0, defensive: 0, 'echo-master': 0 }

  for (let i = 0; i < matches; i++) {
    const profile = PROFILES[i % PROFILES.length]!
    profileCount[profile] += 1
    const bot = createBot({ player: 1, profile, level, seed: seedBase + i * 77 + 1 })
    const player = factory(0, seedBase + i * 131 + 17, cfg)
    const res = runMatch(player, (s) => bot.decide(s), cfg)
    if (res.unfinished) unfinished += 1
    else if (res.winner === 0) {
      wins += 1
      profileWins[profile] += 1
    }
    totalSec += res.durationSec
    botFeints += res.feints[1]
  }

  return {
    winRate: wins / matches,
    avgDurationSec: totalSec / matches,
    unfinished,
    botFeints,
    perProfile: {
      aggressive: profileWins.aggressive / Math.max(1, profileCount.aggressive),
      defensive: profileWins.defensive / Math.max(1, profileCount.defensive),
      'echo-master': profileWins['echo-master'] / Math.max(1, profileCount['echo-master']),
    },
  }
}

export function measureVsSingleBot(
  factory: StrategyFactory,
  profile: BotProfile,
  level: BotLevel,
  matches: number,
  seedBase: number,
  cfg: GameConfig = defaultConfig,
): { winRate: number; avgDurationSec: number; unfinished: number } {
  let wins = 0
  let totalSec = 0
  let unfinished = 0
  for (let i = 0; i < matches; i++) {
    const bot = createBot({ player: 1, profile, level, seed: seedBase + i * 77 + 1 })
    const player = factory(0, seedBase + i * 131 + 17, cfg)
    const res = runMatch(player, (s) => bot.decide(s), cfg)
    if (res.unfinished) unfinished += 1
    else if (res.winner === 0) wins += 1
    totalSec += res.durationSec
  }
  return {
    winRate: wins / matches,
    avgDurationSec: totalSec / matches,
    unfinished,
  }
}
