import { describe, expect, it } from 'vitest'
import { defaultConfig } from '@/contracts/config'
import { makeHumanStrategy, runMatch, type StrategyFactory } from './sim-helpers'

interface NamedStrategy {
  readonly id: string
  readonly label: string
  readonly factory: StrategyFactory
}

const STRATEGIES: readonly NamedStrategy[] = [
  {
    id: 'spam30',
    label: 'martèlement 30 ms',
    factory: makeHumanStrategy({ minMs: 30, maxMs: 30, parry: false, hesitationMs: 40 }),
  },
  {
    id: 'med700',
    label: 'moyennes ~700 ms',
    factory: makeHumanStrategy({ minMs: 600, maxMs: 800, parry: false, hesitationMs: 180 }),
  },
  {
    id: 'longNoParry',
    label: 'longues sans parade',
    factory: makeHumanStrategy({ minMs: 1500, maxMs: 1700, parry: false, hesitationMs: 180 }),
  },
  {
    id: 'longParry',
    label: 'longues avec parade',
    factory: makeHumanStrategy({
      minMs: 1500,
      maxMs: 1700,
      parry: true,
      parryChance: 0.88,
      revParryChance: 0.62,
      parryErrMs: 175,
      revParryErrMs: 215,
      hesitationMs: 180,
      feintToParry: false,
    }),
  },
  {
    id: 'feintTactical',
    label: 'feinte tactique',
    factory: makeHumanStrategy({
      minMs: 1500,
      maxMs: 1700,
      parry: true,
      parryChance: 0.88,
      revParryChance: 0.62,
      parryErrMs: 175,
      revParryErrMs: 215,
      hesitationMs: 180,
      feintToParry: true,
    }),
  },
  {
    id: 'medParry',
    label: 'moyennes avec parade',
    factory: makeHumanStrategy({
      minMs: 600,
      maxMs: 800,
      parry: true,
      parryChance: 0.88,
      revParryChance: 0.62,
      parryErrMs: 175,
      revParryErrMs: 215,
      hesitationMs: 180,
      feintToParry: false,
    }),
  },
]

describe('Harnais stratégie contre stratégie (LOGIC-003)', () => {
  it(
    'produit le tableau croisé complet et vérifie la punition des longues sans parade',
    () => {
    const MATCHES_PER_PAIR = 80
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

    const header = `Stratégie            | ${STRATEGIES.map((s) => s.id.slice(0, 7).padEnd(7)).join(' | ')} | Moy`
    console.log(header)
    for (let i = 0; i < n; i++) {
      const oppAvg = rates[i]!.reduce((acc, v, idx) => (idx === i ? acc : acc + v), 0) / (n - 1)
      const cols = rates[i]!.map((v) => `${(v * 100).toFixed(1)}%`.padStart(7)).join(' | ')
      console.log(`${STRATEGIES[i]!.label.padEnd(20)} | ${cols} | ${(oppAvg * 100).toFixed(1)}%`)
    }

    const idx = (id: string) => STRATEGIES.findIndex((s) => s.id === id)
    const iLongNoP = idx('longNoParry')
    const iLongPar = idx('longParry')
    const iFeint = idx('feintTactical')
    const iMedPar = idx('medParry')
    const iMed700 = idx('med700')
    const iSpam = idx('spam30')

    // Tous les matchs se terminent dans la limite de durée
    console.log(`Durée moyenne globale SVS : ${overallAvgDurationSec.toFixed(1)} s`)
    expect(totalUnfinished).toBe(0)
    expect(overallAvgDurationSec).toBeLessThan(80)

    // Cible centrale : longues sans parade perd (< 40 %) contre longues avec parade ET moyennes avec parade
    expect(rates[iLongNoP]![iLongPar]).toBeLessThan(0.4)
    expect(rates[iLongNoP]![iMedPar]).toBeLessThan(0.4)
    expect(rates[iLongNoP]![iFeint]).toBeLessThan(0.4)

    // Avantage conservé contre les stratégies qui ne parent pas
    expect(rates[iLongNoP]![iSpam]).toBeGreaterThan(0.6)
    expect(rates[iLongNoP]![iMed700]).toBeGreaterThan(0.6)
    expect(rates[iMed700]![iSpam]).toBeGreaterThan(0.6)

    // Moyennes sans parade reste à parité face à moyennes avec parade (aucun écho à punir)
    expect(rates[iMed700]![iMedPar]).toBeGreaterThanOrEqual(0.35)
    expect(rates[iMed700]![iMedPar]).toBeLessThanOrEqual(0.65)
    },
    30_000,
  )
})
