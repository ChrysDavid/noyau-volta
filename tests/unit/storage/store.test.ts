import { describe, expect, it } from 'vitest'
import { STORAGE_KEY, cleanAlias, createStore, dayKey, type StorageLike } from '@/storage'
import type { ScoreEntry } from '@/contracts'

class FakeStorage implements StorageLike {
  data = new Map<string, string>()
  failWrites = false
  getItem(k: string) {
    return this.data.get(k) ?? null
  }
  setItem(k: string, v: string) {
    if (this.failWrites) throw new Error('QuotaExceededError')
    this.data.set(k, v)
  }
}

const NOON = new Date(2026, 5, 10, 12, 0, 0).getTime()
const DAY = 24 * 3600 * 1000
const entry = (points: number, at = NOON, alias = 'ann'): ScoreEntry => ({ alias, points, mode: 'solo', at })
const make = (storage: StorageLike | null, over: Parameters<typeof createStore>[0] = {}) =>
  createStore({ storage, language: 'fr-FR', prefersReducedMotion: false, now: () => NOON, ...over })

describe('createStore : valeurs par défaut', () => {
  it('langue selon le navigateur : fr sinon en', () => {
    expect(make(new FakeStorage(), { language: 'fr-CA' }).settings.lang).toBe('fr')
    expect(make(new FakeStorage(), { language: 'en-US' }).settings.lang).toBe('en')
    expect(make(new FakeStorage(), { language: 'de' }).settings.lang).toBe('en')
    expect(make(new FakeStorage(), { language: '' }).settings.lang).toBe('en')
  })
  it('mouvement réduit selon prefers-reduced-motion', () => {
    const s = make(new FakeStorage(), { prefersReducedMotion: true })
    expect(s.settings.reducedMotion).toBe(true)
    expect(s.settings.cameraShake).toBe(false)
    expect(make(new FakeStorage()).settings.reducedMotion).toBe(false)
  })
  it('touches par défaut KeyA/KeyS et KeyK/KeyL', () => {
    expect(make(new FakeStorage()).settings.keys).toEqual({ charge: ['KeyA', 'KeyK'], parry: ['KeyS', 'KeyL'] })
  })
})

describe('persistance', () => {
  it('relit ce qui a été écrit, sous une clé versionnée', () => {
    const st = new FakeStorage()
    const a = make(st)
    a.saveSettings({ lang: 'en', effects: 0.3, muted: true, keys: { charge: ['KeyQ', 'KeyP'], parry: ['KeyW', 'KeyO'] } })
    a.saveProgress({ cleared: 4, introSeen: true })
    a.addScore(entry(120))
    expect(STORAGE_KEY).toMatch(/v1$/)
    expect([...st.data.keys()]).toEqual([STORAGE_KEY])
    const b = make(st)
    expect(b.settings).toMatchObject({ lang: 'en', effects: 0.3, muted: true })
    expect(b.settings.keys.charge).toEqual(['KeyQ', 'KeyP'])
    expect(b.progress).toEqual({ cleared: 4, introSeen: true, helpSeen: false })
    expect(b.todayScores().map((s) => s.points)).toEqual([120])
  })
  it('JSON abîmé : valeurs par défaut sans exception', () => {
    for (const bad of ['{oops', 'null', '[]', '42', '"x"', '']) {
      const st = new FakeStorage()
      st.data.set(STORAGE_KEY, bad)
      const s = make(st)
      expect(s.settings.effects).toBe(0.8)
      expect(s.progress.cleared).toBe(0)
      expect(s.todayScores()).toEqual([])
    }
  })
  it('garde les champs valides et ignore les champs manquants ou de mauvais type', () => {
    const st = new FakeStorage()
    st.data.set(
      STORAGE_KEY,
      JSON.stringify({
        v: 1,
        settings: { lang: 'en', effects: 'fort', ambience: 0.2, muted: 'oui', quality: 'ultra', keys: { charge: ['KeyA'], parry: ['KeyX', 'KeyY'] } },
        progress: { cleared: 3.7, introSeen: 'x', helpSeen: true },
        scores: [entry(50), { points: 'beaucoup' }, null, { alias: 'x', points: 10, mode: 'nope', at: NOON }],
      }),
    )
    const s = make(st)
    expect(s.settings.lang).toBe('en')
    expect(s.settings.effects).toBe(0.8)
    expect(s.settings.ambience).toBe(0.2)
    expect(s.settings.muted).toBe(false)
    expect(s.settings.quality).toBe('auto')
    expect(s.settings.keys.charge).toEqual(['KeyA', 'KeyK'])
    expect(s.settings.keys.parry).toEqual(['KeyX', 'KeyY'])
    expect(s.progress).toEqual({ cleared: 3, introSeen: false, helpSeen: true })
    expect(s.todayScores()).toHaveLength(1)
  })
  it('valeurs hors bornes ramenées dans les bornes', () => {
    const st = new FakeStorage()
    st.data.set(STORAGE_KEY, JSON.stringify({ settings: { effects: 7, ambience: -2 }, progress: { cleared: 999 } }))
    const s = make(st)
    expect(s.settings.effects).toBe(1)
    expect(s.settings.ambience).toBe(0)
    expect(s.progress.cleared).toBe(9)
  })
  it('stockage absent, bloquant ou plein : le jeu continue en mémoire', () => {
    const noStorage = make(null)
    noStorage.saveSettings({ effects: 0.1 })
    noStorage.addScore(entry(10))
    expect(noStorage.settings.effects).toBe(0.1)
    expect(noStorage.todayScores()).toHaveLength(1)

    const full = new FakeStorage()
    full.failWrites = true
    const s = make(full)
    expect(() => s.saveProgress({ cleared: 2 })).not.toThrow()
    expect(s.progress.cleared).toBe(2)
    full.failWrites = false
    s.saveProgress({ helpSeen: true })
    expect(make(full).progress).toEqual({ cleared: 2, introSeen: false, helpSeen: true })

    const throwing: StorageLike = {
      getItem() {
        throw new Error('SecurityError')
      },
      setItem() {
        throw new Error('SecurityError')
      },
    }
    const t = make(throwing)
    t.saveSettings({ muted: true })
    expect(t.settings.muted).toBe(true)
  })
  it('un patch invalide est ignoré champ par champ', () => {
    const s = make(new FakeStorage())
    s.saveSettings({ effects: 5, lang: 'zz' as never, muted: true })
    expect(s.settings.effects).toBe(1)
    expect(s.settings.lang).toBe('fr')
    expect(s.settings.muted).toBe(true)
  })
})

describe('classement', () => {
  it('garde les 20 meilleurs, meilleur d’abord', () => {
    const s = make(new FakeStorage())
    for (let i = 0; i < 30; i++) s.addScore(entry(i * 10, NOON + i))
    const top = s.todayScores()
    expect(top).toHaveLength(20)
    expect(top[0]!.points).toBe(290)
    expect(top[19]!.points).toBe(100)
  })
  it('purge les jours passés (au chargement et à la volée)', () => {
    const st = new FakeStorage()
    let t = NOON
    const s = make(st, { now: () => t })
    s.addScore(entry(500, NOON))
    s.addScore(entry(900, NOON - DAY))
    expect(s.todayScores().map((e) => e.points)).toEqual([500])
    t = NOON + DAY
    expect(s.todayScores()).toEqual([])
    expect(JSON.parse(st.data.get(STORAGE_KEY)!).scores).toEqual([])

    st.data.set(STORAGE_KEY, JSON.stringify({ scores: [entry(1, NOON - 2 * DAY), entry(2, NOON)] }))
    expect(make(st).todayScores().map((e) => e.points)).toEqual([2])
  })
  it('jour local : minuit local sépare deux jours', () => {
    const late = new Date(2026, 5, 10, 23, 59, 59).getTime()
    const early = new Date(2026, 5, 11, 0, 0, 1).getTime()
    expect(dayKey(late)).not.toBe(dayKey(early))
  })
  it('alias nettoyé, 12 caractères max', () => {
    expect(cleanAlias('  <b>Chrys</b>\u0000\u200b  ')).toBe('bChrys/b')
    expect(cleanAlias('abcdefghijklmnopqrstuvwxyz')).toBe('abcdefghijkl')
    expect(cleanAlias('a   b\n\tc')).toBe('a b c')
    expect(cleanAlias('😀😀😀😀😀😀😀😀😀😀😀😀😀😀')).toBe('😀'.repeat(12))
    expect(cleanAlias(42)).toBe('')
    const s = make(new FakeStorage())
    s.addScore(entry(5, NOON, '  Très long alias inutile  '))
    expect(s.todayScores()[0]!.alias.length).toBeLessThanOrEqual(12)
  })
  it('score invalide refusé', () => {
    const s = make(new FakeStorage())
    s.addScore({ alias: 'x', points: Number.NaN, mode: 'solo', at: NOON })
    s.addScore({ alias: 'x', points: 3, mode: 'zzz' as never, at: NOON })
    expect(s.todayScores()).toEqual([])
  })
  it('clearScores vide le classement', () => {
    const s = make(new FakeStorage())
    s.addScore(entry(5))
    s.clearScores()
    expect(s.todayScores()).toEqual([])
  })
})

describe('resetAll', () => {
  it('efface tout sauf la langue', () => {
    const st = new FakeStorage()
    const s = make(st)
    s.saveSettings({ lang: 'en', effects: 0.1, keys: { charge: ['KeyQ', 'KeyP'], parry: ['KeyW', 'KeyO'] } })
    s.saveProgress({ cleared: 5, introSeen: true })
    s.addScore(entry(100))
    s.resetAll()
    expect(s.settings.lang).toBe('en')
    expect(s.settings.effects).toBe(0.8)
    expect(s.settings.keys.charge).toEqual(['KeyA', 'KeyK'])
    expect(s.progress).toEqual({ cleared: 0, introSeen: false, helpSeen: false })
    expect(s.todayScores()).toEqual([])
    expect(make(st, { language: 'fr' }).settings.lang).toBe('en')
  })
})

describe('classement par catégorie', () => {
  it('conserve 20 scores PAR catégorie avant lecture, même si une autre est saturée', () => {
    const st = new FakeStorage()
    const s = make(st)
    for (let i = 0; i < 25; i++) s.addScore({ alias: 'Solo', points: 1000 + i, mode: 'solo', category: 'solo-1', at: NOON + i })
    for (let i = 0; i < 23; i++) s.addScore({ alias: 'Stand', points: 5 + i, mode: 'booth', category: 'booth-solo-1', at: NOON + i })
    s.addScore({ alias: 'Duel', points: 50, mode: 'booth', category: 'booth-duel', at: NOON })
    const r = make(st)
    expect(r.todayScores('solo-1').map(e => e.points)).toEqual(Array.from({ length: 20 }, (_, i) => 1024 - i))
    expect(r.todayScores('booth-solo-1').map(e => e.points)).toEqual(Array.from({ length: 20 }, (_, i) => 27 - i))
    expect(r.todayScores('booth-duel')).toHaveLength(1)
    expect(r.todayScores()).toHaveLength(20)
  })
  it('sépare les difficultés des archives, sans inventer le niveau des anciens scores', () => {
    const st = new FakeStorage()
    st.setItem(STORAGE_KEY, JSON.stringify({ v: 1, scores: [
      { alias: 'OldSolo', points: 100, mode: 'solo', at: NOON },
      { alias: 'OldBooth', points: 200, mode: 'booth', at: NOON },
      { alias: 'OldDuel', points: 300, mode: 'duel', at: NOON },
      { alias: 'Wrong', points: 500, mode: 'solo', category: 'booth-solo-1', at: NOON },
    ] }))
    const s = make(st)
    s.addScore({ alias: 'New', points: 120, mode: 'solo', category: 'solo-5', at: NOON })
    expect(s.todayScores('solo-legacy').map(e => e.alias)).toEqual(['Wrong', 'OldSolo'])
    expect(s.todayScores('booth-legacy').map(e => e.alias)).toEqual(['OldBooth'])
    expect(s.todayScores('duel').map(e => e.alias)).toEqual(['OldDuel'])
    expect(s.todayScores('solo-5').map(e => e.alias)).toEqual(['New'])
    expect(s.todayScores('solo-1')).toHaveLength(0)
    expect(s.todayScores('booth-solo-1')).toHaveLength(0)
    expect(make(st, { now: () => NOON + DAY }).todayScores('solo-5')).toHaveLength(0)
  })
  it('garde le départage par ancienneté au sein de la catégorie', () => {
    const s = make(new FakeStorage())
    s.addScore({ alias: 'Late', points: 90, mode: 'solo', category: 'solo-2', at: NOON + 2 })
    s.addScore({ alias: 'Early', points: 90, mode: 'solo', category: 'solo-2', at: NOON + 1 })
    expect(s.todayScores('solo-2').map(e => e.alias)).toEqual(['Early', 'Late'])
  })
})
