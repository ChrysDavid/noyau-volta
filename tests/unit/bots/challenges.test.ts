import { describe, expect, it } from 'vitest'
import { challenges } from '@/contracts/config'
import { makeAverageHumanStrategy, makeLongNoParryStrategy, measureVsSingleBot } from './sim-helpers'

describe('Parcours solo des neuf défis (LOGIC-004)', () => {
  it('garde trois défis par arène dans l’ordre vonkoro, bassam, ebrie', () => {
    expect(challenges).toHaveLength(9)
    expect(challenges.slice(0, 3).every((c) => c.arena === 'vonkoro')).toBe(true)
    expect(challenges.slice(3, 6).every((c) => c.arena === 'bassam')).toBe(true)
    expect(challenges.slice(6, 9).every((c) => c.arena === 'ebrie')).toBe(true)
  })

  it('descend progressivement pour humain moyen et limite longues sans parade sur les 9 défis', () => {
    const MATCHES_PER_CHALLENGE = 120
    const humanRates: number[] = []
    const longRates: number[] = []

    for (let i = 0; i < challenges.length; i++) {
      const ch = challenges[i]!
      const hum = measureVsSingleBot(
        makeAverageHumanStrategy,
        ch.profile,
        ch.level,
        MATCHES_PER_CHALLENGE,
        80_000 + i * 500,
      )
      const lng = measureVsSingleBot(
        makeLongNoParryStrategy,
        ch.profile,
        ch.level,
        MATCHES_PER_CHALLENGE,
        90_000 + i * 500,
      )

      humanRates.push(hum.winRate)
      longRates.push(lng.winRate)

      console.log(
        `D${i + 1} (${ch.arena.padEnd(7)} ${ch.profile.padEnd(11)} N${ch.level}) | humain: ${(hum.winRate * 100).toFixed(1).padStart(5)}% (${Math.round(hum.avgDurationSec)}s) | longNoP: ${(lng.winRate * 100).toFixed(1).padStart(5)}% (${Math.round(lng.avgDurationSec)}s)`,
      )

      expect(hum.unfinished, `D${i + 1} humain non terminés`).toBe(0)
      expect(lng.unfinished, `D${i + 1} longNoP non terminés`).toBe(0)
      expect(hum.avgDurationSec, `D${i + 1} humain durée moyenne`).toBeLessThan(80)
      expect(lng.avgDurationSec, `D${i + 1} longNoP durée moyenne`).toBeLessThan(80)
    }

    // Progression globale décroissante pour humain moyen (tolérance 6 points entre voisins, pas de mur)
    expect(humanRates[0]!).toBeGreaterThanOrEqual(0.85)
    expect(humanRates[8]!).toBeLessThanOrEqual(0.45)
    expect(humanRates[0]! - humanRates[8]!).toBeGreaterThanOrEqual(0.45)

    for (let i = 1; i < humanRates.length; i++) {
      const delta = humanRates[i]! - humanRates[i - 1]!
      expect(delta, `D${i} -> D${i + 1} ne remonte pas de plus de 6 pts`).toBeLessThanOrEqual(0.06)
      expect(delta, `D${i} -> D${i + 1} pas de mur brutal (> 25 pts)`).toBeGreaterThanOrEqual(-0.25)
    }

    // Longues sans parade : 45-65 % au défi 1, <= 40 % du défi 3 au défi 5, <= 25 % dès le défi 6
    expect(longRates[0]!, `D1 longues sans parade (${(longRates[0]! * 100).toFixed(1)}%)`).toBeGreaterThanOrEqual(0.45)
    expect(longRates[0]!, `D1 longues sans parade (${(longRates[0]! * 100).toFixed(1)}%)`).toBeLessThanOrEqual(0.65)
    for (let i = 2; i <= 4; i++) {
      expect(longRates[i]!, `D${i + 1} longues sans parade (${(longRates[i]! * 100).toFixed(1)}%)`).toBeLessThanOrEqual(0.4)
    }
    for (let i = 5; i < longRates.length; i++) {
      expect(longRates[i]!, `D${i + 1} longues sans parade (${(longRates[i]! * 100).toFixed(1)}%)`).toBeLessThanOrEqual(0.25)
    }
  })
})
