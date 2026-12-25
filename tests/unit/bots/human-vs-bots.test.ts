import { describe, expect, it } from 'vitest'
import type { BotLevel } from '@/contracts'
import { LEVELS, makeAverageHumanStrategy, makeBeginnerStrategy, measureVsBots } from './sim-helpers'

describe('Joueurs simulés humains face aux bots (LOGIC-003)', () => {
  const MATCHES_PER_CELL = 120

  it(
    'respecte les bornes pour le débutant qui varie aux niveaux 1 et 2 (120 matchs/case)',
    () => {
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
    },
    30_000,
  )

  it(
    'respecte les bornes pour humain moyen du niveau 1 au niveau 5 et utilise la feinte dès N3',
    () => {
      const bounds: Record<BotLevel, readonly [number, number]> = {
        1: [0.8, 0.97],
        2: [0.7, 0.88],
        3: [0.5, 0.72],
        4: [0.35, 0.55],
        5: [0.2, 0.4],
      }

      const summary: string[] = []
      for (const level of LEVELS) {
        const stats = measureVsBots(makeAverageHumanStrategy, level, MATCHES_PER_CELL, 30_000 + level * 1000)
        const [minRate, maxRate] = bounds[level]
        const pct = (stats.winRate * 100).toFixed(1)
        const profStr = `A:${Math.round(stats.perProfile.aggressive * 100)}/D:${Math.round(stats.perProfile.defensive * 100)}/E:${Math.round(stats.perProfile['echo-master'] * 100)}`
        summary.push(`N${level} ${pct}% (${profStr}) ${Math.round(stats.avgDurationSec)}s f=${stats.botFeints}`)

        expect(stats.unfinished, `humain moyen N${level} matchs non terminés`).toBe(0)
        expect(stats.avgDurationSec, `humain moyen N${level} durée moyenne`).toBeLessThan(80)
        expect(stats.winRate, `humain moyen N${level} (${pct}%, ${profStr})`).toBeGreaterThanOrEqual(minRate)
        expect(stats.winRate, `humain moyen N${level} (${pct}%, ${profStr})`).toBeLessThanOrEqual(maxRate)
        if (level < 3) {
          expect(stats.botFeints, `humain moyen N${level} pas de feinte avant N3`).toBe(0)
        } else {
          expect(stats.botFeints, `humain moyen N${level} utilise la feinte dès N3`).toBeGreaterThan(0)
        }
      }
      console.log(`${'humain moyen (+250 ms)'.padEnd(24)} | ${summary.join(' | ')}`)
    },
    30_000,
  )
})
