import { describe, expect, it } from 'vitest'
import { BOOTH_ARENAS, BOOTH_IDLE_MS, BOOTH_MAX_LEVEL, cleanAlias, createBooth } from '@/ui/booth'

describe('booth', () => {
  it('lance un match immédiat en mode stand, sans défi solo', () => {
    const b = createBooth()
    const s = b.start('solo', 0)
    expect(s.mode).toBe('booth')
    expect(s.challenge).toBeUndefined()
    expect(s.bot?.level).toBe(1)
    expect(b.state.inMatch).toBe(true)
  })

  it('duel : pas de robot', () => {
    expect(createBooth().start('duel', 0).bot).toBeUndefined()
  })

  it('change d’arène à chaque match', () => {
    const b = createBooth()
    const arenas = [0, 1, 2, 3].map(() => {
      const a = b.start('duel', 0).arena
      b.finish(null, 0)
      return a
    })
    expect(arenas).toEqual([BOOTH_ARENAS[0], BOOTH_ARENAS[1], BOOTH_ARENAS[2], BOOTH_ARENAS[0]])
  })

  it('monte d’un niveau après une victoire, au plus 5', () => {
    const b = createBooth()
    for (let i = 1; i <= 8; i++) {
      expect(b.start('solo', 0).bot?.level).toBe(Math.min(i, BOOTH_MAX_LEVEL))
      b.finish(0, 0)
    }
    expect(b.state.level).toBe(5)
  })

  it('garde le niveau après une défaite, un nul ou un duel', () => {
    const b = createBooth()
    b.start('solo', 0)
    b.finish(1, 0)
    expect(b.state.level).toBe(1)
    b.start('solo', 0)
    b.finish(null, 0)
    expect(b.state.level).toBe(1)
    b.start('solo', 0)
    b.finish(0, 0)
    expect(b.state.level).toBe(2)
    b.start('duel', 0)
    b.finish(0, 0)
    expect(b.state.level).toBe(2)
  })

  it('compte une fin de match une seule fois', () => {
    const b = createBooth()
    b.start('solo', 0)
    b.finish(0, 0)
    b.finish(0, 0)
    expect(b.state.level).toBe(2)
  })

  it('revient à l’accueil après 20 s sans action et remet le niveau 1', () => {
    const b = createBooth()
    b.start('solo', 0)
    b.finish(0, 1000)
    expect(b.idleRemainingMs(1000)).toBe(BOOTH_IDLE_MS)
    expect(b.tick(1000 + BOOTH_IDLE_MS - 1)).toBe(false)
    expect(b.tick(1000 + BOOTH_IDLE_MS)).toBe(true)
    expect(b.state.level).toBe(1)
    expect(b.idleRemainingMs(50_000)).toBeNull()
    expect(b.tick(90_000)).toBe(false)
  })

  it('une action repousse le retour à l’accueil', () => {
    const b = createBooth()
    b.start('solo', 0)
    b.finish(1, 0)
    b.touch(15_000)
    expect(b.tick(20_000)).toBe(false)
    expect(b.idleRemainingMs(25_000)).toBe(10_000)
    expect(b.tick(35_000)).toBe(true)
  })

  it('pas de compte à rebours pendant un match, ni après un retour à l’accueil', () => {
    const b = createBooth()
    expect(b.idleRemainingMs(0)).toBeNull()
    b.start('duel', 0)
    expect(b.tick(999_999)).toBe(false)
    b.finish(0, 0)
    b.start('duel', 5000)
    expect(b.idleRemainingMs(5000)).toBeNull()
  })
})

describe('cleanAlias', () => {
  it('coupe à 12 caractères et simplifie les espaces', () => {
    expect(cleanAlias('  Awa   Koné  ')).toBe('Awa Koné')
    expect(cleanAlias('abcdefghijklmnop')).toBe('abcdefghijkl')
    expect(cleanAlias('a\nb\tc')).toBe('a b c')
    expect(cleanAlias('   ')).toBe('')
  })
})
