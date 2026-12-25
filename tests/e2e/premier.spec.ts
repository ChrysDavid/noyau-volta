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
