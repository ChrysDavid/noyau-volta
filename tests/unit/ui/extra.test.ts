import { describe, expect, it } from 'vitest'
import { extra, extraEn, extraFr } from '@/i18n/extra'

/** Liste les chemins de clés ; les fonctions sont des feuilles. */
function paths(o: unknown, prefix = ''): string[] {
  if (o === null || typeof o !== 'object') return [prefix]
  return Object.entries(o).flatMap(([k, v]) => (Array.isArray(v) ? [`${prefix}${k}[${v.length}]`] : paths(v, `${prefix}${k}.`)))
}
const leaves = (o: unknown, prefix = ''): [string, unknown][] =>
  o !== null && typeof o === 'object' && !Array.isArray(o) ? Object.entries(o).flatMap(([k, v]) => leaves(v, `${prefix}${k}.`)) : [[prefix, o]]

describe('i18n extra', () => {
  it('mêmes clés en français et en anglais', () => {
    expect(paths(extraEn).sort()).toEqual(paths(extraFr).sort())
  })

  it('même nature (texte ou fonction) pour chaque clé', () => {
    const en = new Map(leaves(extraEn))
    for (const [k, v] of leaves(extraFr)) expect(typeof en.get(k), k).toBe(typeof v)
  })

  it('aucun texte vide', () => {
    for (const lang of ['fr', 'en'] as const)
      for (const [k, v] of leaves(extra[lang])) {
        if (typeof v === 'string') expect(v.trim(), `${lang} ${k}`).not.toBe('')
        if (Array.isArray(v)) for (const s of v) expect(String(s).trim(), `${lang} ${k}`).not.toBe('')
      }
  })

  it('les fonctions renvoient du texte avec leurs paramètres', () => {
    for (const lang of ['fr', 'en'] as const) {
      const x = extra[lang]
      expect(x.scores.row(1, 'Awa', 'Solo', 1200)).toContain('1200')
      expect(x.scores.aliasCount(3, 12)).toContain('12')
      expect(x.booth.backIn(7)).toContain('7')
      expect(x.booth.level(2, 5)).toContain('5')
    }
  })

  it('un nom de mode pour chaque mode de jeu', () => {
    for (const lang of ['fr', 'en'] as const) expect(Object.keys(extra[lang].scores.mode).sort()).toEqual(['booth', 'duel', 'solo'])
  })
})
