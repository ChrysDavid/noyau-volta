import { describe, expect, it } from 'vitest'
import type { BotLevel } from '@/contracts'
import {
  LEVELS,
  makeAverageHumanStrategy,
  makeBeginnerStrategy,
  makeMedParryHumanStrategy,
  measureVsBots,
} from './sim-helpers'

describe('Joueurs simulés humains face aux bots (LOGIC-004)', () => {
  const MATCHES_PER_CELL = 120

  it('respecte les bornes pour le débutant qui varie aux niveaux 1 et 2 (120 matchs/case)', () => {
    const bounds: Partial<Record<BotLevel, readonly [number, number]>> = {
      1: [0.65, 0.88],
      2: [0.45, 0.7],
    }

    const summary: string[] = []
    for (const level of [1, 2] as const) {
      const stats = measureVsBots(makeBeginnerStrategy, level, MATCHES_PER_CELL, 70_000 + level * 1000)
      const [minRate, maxRate] = bounds[level]!
      const pct = (stats.winRate * 100).toFixed(1)
      const profStr = `A:${Math.round(stats.perProfile.aggressive * 100)}/D:${Math.round(stats.perProfile.defensive * 100)}/E:${Math.round(stats.perProfile['echo-master'] * 100)}`
      summary.push(`N${level} ${pct}% (${profStr}) ${Math.round(stats.avgDurationSec)}s`)

      expect(stats.unfinished, `débutant N${level} matchs non terminés`).toBe(0)
      expect(stats.avgDurationSec, `débutant N${level} durée moyenne`).toBeLessThan(80)
      expect(stats.botFeints, `débutant N${level} feintes avant N3`).toBe(0)
      expect(stats.winRate, `débutant N${level} (${pct}%, ${profStr})`).toBeGreaterThanOrEqual(minRate)
      expect(stats.winRate, `débutant N${level} (${pct}%, ${profStr})`).toBeLessThanOrEqual(maxRate)
    }
    console.log(`${'débutant qui varie'.padEnd(24)} | ${summary.join(' | ')}`)
  })

  it('respecte les bornes pour humain moyen et garde moyennes avec parade à moins de 20 pts à chaque niveau', () => {
    const bounds: Record<BotLevel, readonly [number, number]> = {
      1: [0.8, 0.97],
      2: [0.7, 0.88],
      3: [0.5, 0.72],
      4: [0.35, 0.55],
      5: [0.2, 0.4],
    }

    const humSummary: string[] = []
    const medSummary: string[] = []
    for (const level of LEVELS) {
      const hum = measureVsBots(makeAverageHumanStrategy, level, MATCHES_PER_CELL, 30_000 + level * 1000)
      const med = measureVsBots(makeMedParryHumanStrategy, level, MATCHES_PER_CELL, 35_000 + level * 1000)
      const [minRate, maxRate] = bounds[level]
      const humPct = (hum.winRate * 100).toFixed(1)
      const medPct = (med.winRate * 100).toFixed(1)
      const diffPts = (med.winRate - hum.winRate) * 100
      const humProf = `A:${Math.round(hum.perProfile.aggressive * 100)}/D:${Math.round(hum.perProfile.defensive * 100)}/E:${Math.round(hum.perProfile['echo-master'] * 100)}`
      const medProf = `A:${Math.round(med.perProfile.aggressive * 100)}/D:${Math.round(med.perProfile.defensive * 100)}/E:${Math.round(med.perProfile['echo-master'] * 100)}`

      humSummary.push(`N${level} ${humPct}% (${humProf}) ${Math.round(hum.avgDurationSec)}s f=${hum.botFeints}`)
      medSummary.push(`N${level} ${medPct}% (${medProf}) Δ=${diffPts >= 0 ? '+' : ''}${diffPts.toFixed(1)}`)

      expect(hum.unfinished, `humain moyen N${level} matchs non terminés`).toBe(0)
      expect(hum.avgDurationSec, `humain moyen N${level} durée moyenne`).toBeLessThan(80)
      expect(hum.winRate, `humain moyen N${level} (${humPct}%, ${humProf})`).toBeGreaterThanOrEqual(minRate)
      expect(hum.winRate, `humain moyen N${level} (${humPct}%, ${humProf})`).toBeLessThanOrEqual(maxRate)

      expect(med.unfinished, `moyennes avec parade N${level} matchs non terminés`).toBe(0)
      expect(med.avgDurationSec, `moyennes avec parade N${level} durée moyenne`).toBeLessThan(80)
      expect(
        Math.abs(med.winRate - hum.winRate),
        `écart moyennes avec parade vs humain moyen N${level} (${medPct}% vs ${humPct}%, Δ=${diffPts.toFixed(1)} pts)`,
      ).toBeLessThan(0.2)

      if (level < 3) {
        expect(hum.botFeints, `humain moyen N${level} pas de feinte avant N3`).toBe(0)
        expect(med.botFeints, `moyennes avec parade N${level} pas de feinte avant N3`).toBe(0)
      } else {
        expect(hum.botFeints, `humain moyen N${level} utilise la feinte dès N3`).toBeGreaterThan(0)
        expect(med.botFeints, `moyennes avec parade N${level} utilise la feinte dès N3`).toBeGreaterThan(0)
      }
    }
    console.log(`${'humain moyen (+250 ms)'.padEnd(24)} | ${humSummary.join(' | ')}`)
    console.log(`${'moyennes avec parade'.padEnd(24)} | ${medSummary.join(' | ')}`)
  })
})
