import { expect, test } from '@playwright/test'
import { open, ready, save, saved } from './helpers'

test.beforeEach(({}, info) => test.skip(info.project.name !== 'phone', 'tutoriel sur écran tactile'))

test('téléphone : apprentissage visible avant le duel et passage explicite', async ({ page }) => {
  await open(page, save({ progress: { helpSeen: false } }))
  await page.getByRole('button', { name: /^À deux/ }).click()
  await page.locator('.sheet li .btn').first().click()
  await ready(page)
  await expect(page.locator('.lesson .coach-title')).toBeVisible()
  await expect(page.locator('.lesson .pad.l .charge')).toBeVisible()
  await expect(page.locator('.lesson .why')).toBeVisible()
  await expect(page.locator('.lesson .skip')).toHaveText('Passer le tutoriel')
  await page.locator('.lesson .skip').click()
  await ready(page)
  await expect(page.locator('.clock')).toBeVisible()
  await expect(page.locator('.pad.r')).toBeVisible()
  expect((await saved(page)).progress.helpSeen).toBe(true)
})

test('rotation verrouillée : consigne claire en portrait puis accès en paysage', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 })
  await open(page, save({ progress: { helpSeen: false } }))
  await expect(page.locator('.rotate')).toBeVisible()
  await expect(page.locator('.rotate')).toContainText('Active la rotation automatique')
  await page.setViewportSize({ width: 915, height: 412 })
  await expect(page.locator('.rotate')).toHaveCount(0)
  await page.getByRole('button', { name: /^Jouer/ }).click()
  await expect(page.locator('.lesson .coach-title')).toBeVisible()
})
