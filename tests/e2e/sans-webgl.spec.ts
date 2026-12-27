import { expect, test } from '@playwright/test'
import { duel, fast, fourFingers, NOGL, open, playing, save, saved, watch, win } from './helpers'

test.use({ launchOptions: NOGL })
// Tourne dans le projet « nogl » s'il existe dans la configuration, sinon dans « desktop »
test.beforeEach(({}, info) => test.skip(info.project.name !== (info.config.projects.some((p) => p.name === 'nogl') ? 'nogl' : 'desktop')))

test('sans WebGL : 2D, duel au stand, score signé enregistré une seule fois', async ({ page }) => {
  const problems = watch(page)
  await fast(page)
  await open(page)
  expect(await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))).toBe(false)
  await expect(page.locator('canvas[data-rendu^="2D"]')).toBeVisible()
  await page.getByRole('button', { name: 'Mode stand' }).click()
  await page.locator('.home .btn.big').click()
  await expect(page.locator('.lesson .skip')).toBeVisible()
  await page.locator('.lesson .skip').click()
  await expect(page.locator('.clock')).toBeVisible()
  const end = await win(page)
  const total = end.locator('.sum .display')
  const label = await total.getAttribute('aria-label')
  expect(label).toBeTruthy()
  expect((await total.innerText()).replace(/\D/g, '')).toBe(label!.replace(/\D/g, ''))
  expect(Number(label!.replace(/\D/g, ''))).toBeGreaterThan(0)
  await end.getByRole('button', { name: /Signer/ }).click()
  await page.locator('#alias').fill('Awa')
  await page.locator('#alias').press('Enter')
  await page.keyboard.press('Escape')
  await end.getByRole('button', { name: /Accueil/ }).click()
  await page.reload()
  const scores = (await saved(page)).scores
  expect(scores.map((s: { alias: string; mode: string; category: string }) => [s.alias, s.mode, s.category])).toEqual([['Awa', 'booth', 'booth-duel']])
  expect(problems).toEqual([])
})

test.describe('tactile', () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true })
  test('sans WebGL : quatre doigts en 2D', async ({ page }) => {
    const problems = watch(page)
    await open(page, save())
    await duel(page)
    await playing(page)
    await fourFingers(page)
    expect(problems).toEqual([])
  })
})
