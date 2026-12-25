import { describe, expect, it } from 'vitest'
import type { BotLevel, BotProfile, PlayerAction, PlayerId } from '@/contracts'
import { defaultConfig } from '@/contracts/config'
import { createBot } from '@/game/bots'
import { createEngine } from '@/game/core'

const FAST_CONFIG = { ...defaultConfig, countdownMs: 0, roundOverMs: 0 }
const MAX_MATCH_TICKS = 15_000

interface MatchOutcome {
  winner: PlayerId | null
  ticks: number
  contradictions: number
  feints: [number, number]
  parries: [number, number]
  echoes: [number, number]
}

function runBotMatch(
  p0: { profile: BotProfile; level: BotLevel; seed: number },
  p1: { profile: BotProfile; level: BotLevel; seed: number },
): MatchOutcome {
  const engine = createEngine(FAST_CONFIG)
  const b0 = createBot({ player: 0, ...p0 })
  const b1 = createBot({ player: 1, ...p1 })
  engine.start()

  let ticks = 0
  let contradictions = 0
  const feints: [number, number] = [0, 0]
  const parries: [number, number] = [0, 0]
  const echoes: [number, number] = [0, 0]

  while (engine.state.phase !== 'match-over' && ticks < MAX_MATCH_TICKS) {
    let actions: PlayerAction[] = []
    if (engine.state.phase === 'playing') {
      const a0 = b0.decide(engine.state)
      const a1 = b1.decide(engine.state)
      if (a0.length > 1) contradictions += 1
      if (a1.length > 1) contradictions += 1
      actions = [...a0, ...a1]
    }
    const events = engine.step(actions)
    for (const e of events) {
      if (e.type === 'feint') feints[e.player] += 1
      else if (e.type === 'parry-start') parries[e.player] += 1
      else if (e.type === 'echo-scheduled') echoes[e.player] += 1
    }
    ticks += 1
  }

  return {
    winner: engine.state.phase === 'match-over' ? engine.state.matchWinner : null,
    ticks,
    contradictions,
    feints,
    parries,
    echoes,
  }
}

describe('Bots (createBot)', () => {
  it('est strictement déterministe par graine et reset() reproduit la même séquence', () => {
    const runSequence = (seed: number): string[] => {
      const engine = createEngine(FAST_CONFIG)
      const b0 = createBot({ player: 0, profile: 'echo-master', level: 4, seed })
      const b1 = createBot({ player: 1, profile: 'defensive', level: 4, seed: seed + 17 })
      engine.start()
      const log: string[] = []
      for (let i = 0; i < 600 && engine.state.phase !== 'match-over'; i++) {
        const a0 = engine.state.phase === 'playing' ? b0.decide(engine.state) : []
        const a1 = engine.state.phase === 'playing' ? b1.decide(engine.state) : []
        for (const a of [...a0, ...a1]) log.push(`${i}:${a.player}:${a.type}`)
        engine.step([...a0, ...a1])
      }
      return log
    }

    const seqA = runSequence(123456)
    const seqB = runSequence(123456)
    const seqC = runSequence(987654)
    expect(seqA.length).toBeGreaterThan(10)
    expect(seqA).toEqual(seqB)
    expect(seqA).not.toEqual(seqC)

    // Vérifier reset() sur la même instance
    const engine1 = createEngine(FAST_CONFIG)
    const bot = createBot({ player: 0, profile: 'aggressive', level: 3, seed: 42 })
    const opp1 = createBot({ player: 1, profile: 'defensive', level: 3, seed: 99 })
    engine1.start()
    const firstRun: string[] = []
    for (let i = 0; i < 400 && engine1.state.phase !== 'match-over'; i++) {
      const a0 = engine1.state.phase === 'playing' ? bot.decide(engine1.state) : []
      const a1 = engine1.state.phase === 'playing' ? opp1.decide(engine1.state) : []
      for (const a of a0) firstRun.push(`${i}:${a.type}`)
      engine1.step([...a0, ...a1])
    }

    bot.reset()
    opp1.reset()
    engine1.start()
    const secondRun: string[] = []
    for (let i = 0; i < 400 && engine1.state.phase !== 'match-over'; i++) {
      const a0 = engine1.state.phase === 'playing' ? bot.decide(engine1.state) : []
      const a1 = engine1.state.phase === 'playing' ? opp1.decide(engine1.state) : []
      for (const a of a0) secondRun.push(`${i}:${a.type}`)
      engine1.step([...a0, ...a1])
    }
    expect(secondRun).toEqual(firstRun)
  })

  it('ne fait jamais deux actions contradictoires et différencie les trois profils', () => {
    const aggVsDef = runBotMatch(
      { profile: 'aggressive', level: 4, seed: 101 },
      { profile: 'defensive', level: 4, seed: 202 },
    )
    expect(aggVsDef.contradictions).toBe(0)
    expect(aggVsDef.ticks).toBeLessThan(MAX_MATCH_TICKS)

    // Mesurer sur 30 matchs que echo-master pose plus d'échos et feinte plus qu'aggressive
    let aggEchoes = 0
    let emEchoes = 0
    let emFeints = 0
    let defParries = 0
    let aggParries = 0
    for (let i = 0; i < 30; i++) {
      const m1 = runBotMatch(
        { profile: 'aggressive', level: 4, seed: 1000 + i * 2 },
        { profile: 'echo-master', level: 4, seed: 1001 + i * 2 },
      )
      expect(m1.contradictions).toBe(0)
      aggEchoes += m1.echoes[0]
      emEchoes += m1.echoes[1]
      emFeints += m1.feints[1]
      aggParries += m1.parries[0]

      const m2 = runBotMatch(
        { profile: 'defensive', level: 4, seed: 2000 + i * 2 },
        { profile: 'echo-master', level: 4, seed: 2001 + i * 2 },
      )
      defParries += m2.parries[0]
    }
    expect(emEchoes).toBeGreaterThan(aggEchoes)
    expect(emFeints).toBeGreaterThan(0)
    expect(defParries).toBeGreaterThan(aggParries)
  })

  it('pare directement depuis la charge dès le niveau 2 en conservant la charge et feinte sans écho dès le niveau 3', () => {
    const runProbe = (level: BotLevel) => {
      let directParries = 0
      let keptResumes = 0
      let feintsWithEcho = 0
      let feintsWithoutEcho = 0
      for (let i = 0; i < 12; i++) {
        const engine = createEngine(FAST_CONFIG)
        const b0 = createBot({ player: 0, profile: 'echo-master', level: 4, seed: 3000 + level * 100 + i })
        const b1 = createBot({ player: 1, profile: 'echo-master', level, seed: 4000 + level * 100 + i })
        engine.start()
        let hadDirectParry = false
        for (let t = 0; t < MAX_MATCH_TICKS && engine.state.phase !== 'match-over'; t++) {
          const prevP1 = engine.state.players[1]
          const prevEchoTarget = engine.state.echo?.target ?? null
          const a0 = engine.state.phase === 'playing' ? b0.decide(engine.state) : []
          const a1 = engine.state.phase === 'playing' ? b1.decide(engine.state) : []
          const evs = engine.step([...a0, ...a1])
          for (const e of evs) {
            if (e.type === 'parry-start' && e.player === 1 && prevP1.phase === 'charging') {
              directParries += 1
              hadDirectParry = prevP1.phaseMs >= 150
            } else if (e.type === 'charge-start' && e.player === 1 && hadDirectParry) {
              if (engine.state.players[1].phaseMs > 60) keptResumes += 1
              hadDirectParry = false
            } else if (e.type === 'feint' && e.player === 1) {
              if (prevEchoTarget === 1) feintsWithEcho += 1
              else feintsWithoutEcho += 1
            }
          }
        }
      }
      return { directParries, keptResumes, feintsWithEcho, feintsWithoutEcho }
    }

    const l1 = runProbe(1)
    const l2 = runProbe(2)
    const l3 = runProbe(3)

    expect(l1.directParries).toBe(0)
    expect(l1.feintsWithoutEcho + l1.feintsWithEcho).toBe(0)
    expect(l2.directParries).toBeGreaterThan(0)
    expect(l2.keptResumes).toBeGreaterThan(0)
    expect(l2.feintsWithoutEcho + l2.feintsWithEcho).toBe(0)
    expect(l3.directParries).toBeGreaterThan(0)
    expect(l3.keptResumes).toBeGreaterThan(0)
    expect(l3.feintsWithoutEcho).toBeGreaterThan(0)
    expect(l3.feintsWithEcho).toBe(0)
  })

  it.each<BotLevel>([1, 3, 5])(
    'équilibrage niveau %i : 400 matchs par paire, tous finis, aucun profil au-delà de 70 pour cent',
    (level) => {
      const pairs: readonly [BotProfile, BotProfile][] = [
        ['aggressive', 'defensive'],
        ['aggressive', 'echo-master'],
        ['defensive', 'echo-master'],
      ]
      const matchesPerPair = 400

      for (const [profA, profB] of pairs) {
        let winsA = 0
        let winsB = 0
        let draws = 0

        for (let i = 0; i < matchesPerPair; i++) {
          // Alterner les côtés (200 en P0, 200 en P1) pour éviter tout biais
          const swap = i % 2 === 1
          const seed0 = level * 1_000_003 + (i + 1) * 7919 + (swap ? 31 : 17)
          const seed1 = level * 2_000_003 + (i + 1) * 104729 + (swap ? 13 : 29)
          const out = swap
            ? runBotMatch({ profile: profB, level, seed: seed0 }, { profile: profA, level, seed: seed1 })
            : runBotMatch({ profile: profA, level, seed: seed0 }, { profile: profB, level, seed: seed1 })

          expect(out.ticks).toBeLessThan(MAX_MATCH_TICKS)
          expect(out.contradictions).toBe(0)

          if (out.winner === null) {
            draws += 1
          } else if ((!swap && out.winner === 0) || (swap && out.winner === 1)) {
            winsA += 1
          } else {
            winsB += 1
          }
        }

        const rateA = winsA / matchesPerPair
        const rateB = winsB / matchesPerPair
        const label = `[L${level}] ${profA} vs ${profB}: ${winsA} (${(rateA * 100).toFixed(1)}%) / ${winsB} (${(rateB * 100).toFixed(1)}%) / draws=${draws}`
        console.log(label)
        expect(winsA + winsB + draws).toBe(matchesPerPair)
        expect(rateA, label).toBeLessThanOrEqual(0.7)
        expect(rateB, label).toBeLessThanOrEqual(0.7)
      }
    },
  )

  it('un niveau 5 bat nettement un niveau 1', () => {
    const profiles: readonly BotProfile[] = ['aggressive', 'defensive', 'echo-master']
    let winsL5 = 0
    let winsL1 = 0
    let draws = 0
    const total = 120

    for (let i = 0; i < total; i++) {
      const p = profiles[i % profiles.length]!
      const swap = i % 2 === 1
      const seed0 = 50_000 + i * 97
      const seed1 = 90_000 + i * 131
      const out = swap
        ? runBotMatch({ profile: p, level: 1, seed: seed0 }, { profile: p, level: 5, seed: seed1 })
        : runBotMatch({ profile: p, level: 5, seed: seed0 }, { profile: p, level: 1, seed: seed1 })

      expect(out.ticks).toBeLessThan(MAX_MATCH_TICKS)
      if ((!swap && out.winner === 0) || (swap && out.winner === 1)) winsL5 += 1
      else if (out.winner !== null) winsL1 += 1
      else draws += 1
    }

    console.log(`[L5 vs L1] L5=${winsL5} (${((winsL5 / total) * 100).toFixed(1)}%) / L1=${winsL1} (${((winsL1 / total) * 100).toFixed(1)}%) / draws=${draws}`)
    expect(winsL5 / total).toBeGreaterThanOrEqual(0.75)
    expect(winsL5).toBeGreaterThan(winsL1 * 3)
  })
})
