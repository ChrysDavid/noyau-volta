import { expect, type Page } from '@playwright/test'

export const KEY = 'noyau-volta:save:v1'

export const save = (over: { settings?: object; progress?: object } = {}) =>
  JSON.stringify({ v: 1, settings: { lang: 'fr', quality: 'low', ...over.settings }, progress: { cleared: 0, introSeen: true, helpSeen: true, ...over.progress }, scores: [] })

/** Erreurs de page et requêtes hors origine, à vérifier vides en fin de test. */
export function watch(page: Page): string[] {
  const problems: string[] = []
  page.on('pageerror', (e) => problems.push('EXCEPTION ' + e.message))
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
  page.on('request', (r) => /^https?:/.test(r.url()) && !r.url().startsWith('http://localhost:4173/') && problems.push('DISTANT ' + r.url()))
  return problems
}

export const ready = (page: Page) => page.locator('.cover.gone').waitFor({ state: 'attached', timeout: 45_000 })
export const saved = (page: Page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), KEY)

/** Ouvre le jeu ; la sauvegarde n'est posée que si aucune n'existe. */
export async function open(page: Page, data: string = save()) {
  await page.addInitScript(([k, v]) => { if (!localStorage.getItem(k!)) localStorage.setItem(k!, v!) }, [KEY, data])
  await page.goto('/')
  await ready(page)
}

export async function duel(page: Page, arena = 0) {
  await page.getByRole('button', { name: /À deux|Two players/ }).click()
  await page.locator('.sheet li .btn').nth(arena).click()
  await expect(page.locator('.hud')).toBeVisible()
  await ready(page)
}

export async function quit(page: Page) {
  await page.keyboard.press('Escape')
  await page.locator('.layer .btn').last().click()
  await expect(page.locator('.home')).toBeVisible()
  await ready(page)
}

export const chargeState = (page: Page, side: 'l' | 'r') => page.locator(`.pad.${side} .charge`).evaluate((el) => (el as HTMLElement).dataset.state ?? '')
/** Attend la fin du compte à rebours : le chrono commence à descendre. */
export const playing = (page: Page) => expect(page.locator('.clock')).not.toHaveText('25', { timeout: 15_000 })
