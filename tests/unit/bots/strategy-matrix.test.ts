import { describe, expect, it } from 'vitest'
import { defaultConfig } from '@/contracts/config'
import { makeHumanStrategy, runMatch, type StrategyFactory } from './sim-helpers'

interface NamedStrategy {
  readonly id: string
  readonly factory: StrategyFactory
}

const PARRY_OPTS = {
  parry: true,
  parryChance: 0.88,
  revParryChance: 0.62,
  parryErrMs: 175,
  revParryErrMs: 215,
  hesitationMs: 180,
} as const

const STRATEGIES: readonly NamedStrategy[] = [
  { id: 'spam', factory: makeHumanStrategy({ minMs: 30, maxMs: 30, hesitationMs: 40 }) },
  { id: 'med', factory: makeHumanStrategy({ minMs: 600, maxMs: 800, hesitationMs: 180 }) },
  { id: 'long', factory: makeHumanStrategy({ minMs: 1500, maxMs: 1700, hesitationMs: 180 }) },
  { id: 'longP', factory: makeHumanStrategy({ ...PARRY_OPTS, minMs: 1500, maxMs: 1700 }) },
  { id: 'feint', factory: makeHumanStrategy({ ...PARRY_OPTS, minMs: 1500, maxMs: 1700, feintToParry: true }) },
  { id: 'medP', factory: makeHumanStrategy({ ...PARRY_OPTS, minMs: 600, maxMs: 800 }) },
  { id: 'medF', factory: makeHumanStrategy({ ...PARRY_OPTS, minMs: 600, maxMs: 800, feintToParry: true }) },
  { id: 'mix', factory: makeHumanStrategy({ ...PARRY_OPTS, minMs: 500, maxMs: 1700, feintToParry: true }) },
]

describe('Matrice stratégie contre stratégie à huit styles (LOGIC-004)', () => {
  it('équilibre longP, medP, medF et mix entre 30 et 70 pour cent et garde long, med et spam sous 35 pour cent', () => {
    const MATCHES_PER_PAIR = 120
    const n = STRATEGIES.length
    const rates: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0.5))
    let totalUnfinished = 0
    let totalDurationSec = 0
    let totalMatches = 0

    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let scoreA = 0
        for (let k = 0; k < MATCHES_PER_PAIR; k++) {
          const swap = k % 2 === 1
          const seedA = 10_000 + i * 997 + j * 131 + k * 37
          const seedB = 50_000 + i * 131 + j * 997 + k * 53
          const res = swap
            ? runMatch(
                STRATEGIES[j]!.factory(0, seedB, defaultConfig),
                STRATEGIES[i]!.factory(1, seedA, defaultConfig),
                defaultConfig,
              )
            : runMatch(
                STRATEGIES[i]!.factory(0, seedA, defaultConfig),
                STRATEGIES[j]!.factory(1, seedB, defaultConfig),
                defaultConfig,
              )
          if (res.unfinished) totalUnfinished += 1
          totalDurationSec += res.durationSec
          totalMatches += 1
          if ((!swap && res.winner === 0) || (swap && res.winner === 1)) scoreA += 1
          else if (res.winner === null) scoreA += 0.5
        }
        const rateA = scoreA / MATCHES_PER_PAIR
        rates[i]![j] = rateA
        rates[j]![i] = 1 - rateA
      }
    }

    const overallAvgDurationSec = totalDurationSec / Math.max(1, totalMatches)
    const avgs = rates.map((row, i) => row.reduce((acc, v, j) => (j === i ? acc : acc + v), 0) / (n - 1))

    console.log(`Style  | ${STRATEGIES.map((s) => s.id.padStart(5)).join(' | ')} |   Moy`)
    for (let i = 0; i < n; i++) {
      const cols = rates[i]!.map((v) => `${(v * 100).toFixed(0)}%`.padStart(5)).join(' | ')
      console.log(`${STRATEGIES[i]!.id.padEnd(6)} | ${cols} | ${(avgs[i]! * 100).toFixed(1)}%`)
    }
    console.log(`Durée moyenne globale matrice : ${overallAvgDurationSec.toFixed(1)} s`)

    expect(totalUnfinished).toBe(0)
    expect(overallAvgDurationSec).toBeLessThan(80)

    const idx = (id: string) => STRATEGIES.findIndex((s) => s.id === id)

    // longP, medP, medF et mix entre 30 et 70 % l'un contre l'autre
    const balancedIds = ['longP', 'medP', 'medF', 'mix'] as const
    for (let a = 0; a < balancedIds.length; a++) {
      for (let b = a + 1; b < balancedIds.length; b++) {
        const idA = balancedIds[a]!
        const idB = balancedIds[b]!
        const rate = rates[idx(idA)]![idx(idB)]!
        expect(rate, `${idA} vs ${idB} (${(rate * 100).toFixed(1)}%)`).toBeGreaterThanOrEqual(0.3)
        expect(rate, `${idA} vs ${idB} (${(rate * 100).toFixed(1)}%)`).toBeLessThanOrEqual(0.7)
      }
    }

    // long, med et spam sous 35 % de moyenne
    for (const id of ['long', 'med', 'spam'] as const) {
      const avg = avgs[idx(id)]!
      expect(avg, `moyenne ${id} (${(avg * 100).toFixed(1)}%)`).toBeLessThan(0.35)
    }
  })
})
