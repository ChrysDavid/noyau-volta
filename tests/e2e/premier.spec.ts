import { expect, test } from '@playwright/test'
import { lesson, open, ready, save, saved, watch } from './helpers'

test.describe.configure({ mode: 'parallel' })
test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'premier lancement au clavier'))
const neuf = save({ progress: { introSeen: false, helpSeen: false } })

test('premier lancement : intro et tutoriel passés, puis le match', async ({ page }) => {
  const problems = watch(page)
  await open(page, neuf)
  await page.getByRole('button', { name: /^Jouer/ }).click()
  await page.locator('.film .btn').click()
  await page.locator('.lesson .skip').click()
  await expect(page.locator('.clock')).toBeVisible()
  await expect(page.locator('.lesson')).toHaveCount(0)
  const p = (await saved(page)).progress
  expect([p.introSeen, p.helpSeen]).toEqual([true, true])
  expect(problems).toEqual([])
})

test('tutoriel réussi : enregistré, Jouer lance le premier défi', async ({ page }) => {
  const problems = watch(page)
  await open(page, save({ progress: { helpSeen: false } }))
  await page.getByRole('button', { name: /^Jouer/ }).click()
  await lesson(page)
  expect((await saved(page)).progress.helpSeen).toBe(true)
  await page.locator('.layer .btn.main').click()
  await ready(page)
  await expect(page.locator('.clock')).toBeVisible()
  expect(problems).toEqual([])
})

test('premier duel : le tutoriel précède le duel choisi et ne lance pas un solo', async ({ page }) => {
  await open(page, save({ progress: { helpSeen: false } }))
  await page.getByRole('button', { name: /^À deux/ }).click()
  await page.locator('.sheet li .btn').first().click()
  await expect(page.locator('.lesson')).toBeVisible()
  await expect(page.locator('.coach-title')).toContainText('pousse le noyau')
  await expect(page.locator('.clock')).toHaveCount(0)
  await lesson(page)
  expect((await saved(page)).progress.helpSeen).toBe(true)
  await page.locator('.layer .btn.main').click()
  await ready(page)
  await expect(page.locator('.clock')).toBeVisible()
  await expect(page.locator('.pad.r')).toBeVisible()
})

test('premier parcours : quitter le tutoriel ne le valide pas', async ({ page }) => {
  await open(page, save({ progress: { helpSeen: false } }))
  await page.getByRole('button', { name: /^Parcours/ }).click()
  await page.getByRole('button', { name: 'Jouer le défi 1' }).click()
  await expect(page.locator('.lesson')).toBeVisible()
  await ready(page)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Quitter le tutoriel' }).click()
  await expect(page.locator('.home')).toBeVisible()
  expect((await saved(page)).progress.helpSeen).toBe(false)
  await page.getByRole('button', { name: /^Jouer/ }).click()
  await expect(page.locator('.lesson')).toBeVisible()
  await ready(page)
  await page.locator('.lesson .skip').click()
  await expect(page.locator('.clock')).toBeVisible()
  await expect(page.locator('.pad.r')).toHaveCount(0)
})
