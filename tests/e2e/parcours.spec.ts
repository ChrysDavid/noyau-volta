import { expect, test } from '@playwright/test'
import { chargeState, duel, fast, KEY, open, playing, quit, ready, save, saved, watch, win } from './helpers'

test.describe.configure({ mode: 'parallel' })
test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'parcours clavier'))

test('duel complet, Rejouer, retour accueil', async ({ page }) => {
  const problems = watch(page)
  await fast(page)
  await open(page)
  await duel(page)
  const end = await win(page)
  await expect(end.locator('h2')).toContainText('Terre')
  await end.getByRole('button', { name: 'Rejouer' }).click()
  await expect(end).toBeHidden()
  await expect(page.locator('.pips i.won')).toHaveCount(0)
  await quit(page)
  expect(problems).toEqual([])
})

test('solo : pause fige le chrono, reprise, retour', async ({ page }) => {
  const problems = watch(page)
  await open(page)
  await page.getByRole('button', { name: /^Jouer/ }).click()
  await playing(page)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeVisible()
  const frozen = await page.locator('.clock').innerText()
  await page.waitForTimeout(1500)
  await expect(page.locator('.clock')).toHaveText(frozen)
  await page.getByRole('button', { name: 'Reprendre' }).click()
  await expect(page.locator('.clock')).not.toHaveText(frozen, { timeout: 4000 })
  await quit(page)
  expect(problems).toEqual([])
})

test('langue, volumes et touche changée : appliqués et gardés après fermeture', async ({ page, context }) => {
  await open(page)
  await page.locator('.home nav .btn').first().click()
  await page.locator('input[type=range]').first().fill('0.3')
  await page.locator('input[type=range]').nth(1).fill('0.2')
  await page.locator('.key').first().click()
  await page.keyboard.press('KeyF')
  await page.locator('.seg label').filter({ hasText: 'English' }).click()
  await expect(page.locator('.sheet h2')).toHaveText('Settings')
  await page.close()

  const next = await context.newPage()
  await next.goto('/')
  await ready(next)
  const s = (await saved(next)).settings
  expect([s.lang, s.effects, s.ambience, s.keys.charge[0]]).toEqual(['en', 0.3, 0.2, 'KeyF'])
  await duel(next)
  await playing(next)
  await next.keyboard.down('KeyA')
  await next.waitForTimeout(350)
  expect(await chargeState(next, 'l')).toBe('')
  await next.keyboard.up('KeyA')
  await next.keyboard.down('KeyF')
  await expect.poll(() => chargeState(next, 'l')).not.toBe('')
  await next.keyboard.up('KeyF')
})

test('sauvegarde abîmée (JSON coupé, puis types faux) : le jeu démarre', async ({ page }) => {
  const problems = watch(page)
  await open(page, '{"v":1,"settings":{')
  await expect(page.locator('.home .main')).toBeVisible()
  await page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ v: 1, settings: { lang: 7, effects: 'fort', keys: { charge: [1], parry: null } }, progress: { cleared: 'x', introSeen: true, helpSeen: true }, scores: 'non' })), KEY)
  await page.reload()
  await ready(page)
  await duel(page)
  expect(problems).toEqual([])
})

test('touche maintenue pendant le compte à rebours : la charge démarre avec la manche', async ({ page }) => {
  // Jeu au ralenti : le compte à rebours dure encore quand la touche descend, même sur un PC chargé
  await fast(page, 0.4)
  await open(page, save())
  await duel(page)
  await page.keyboard.down('KeyA')
  expect(await chargeState(page, 'l')).toBe('')
  await expect.poll(() => chargeState(page, 'l'), { timeout: 8000, intervals: [50] }).not.toBe('')
  await page.keyboard.up('KeyA')
})
