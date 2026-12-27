import { expect, test } from '@playwright/test'
import { fast, open, ready, save, saved, win } from './helpers'

test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'recette du stand au clavier et à la souris'))

test('stand : les visiteurs n’effacent pas les scores ni ne quittent la borne par erreur', async ({ page }) => {
  await open(page, save(), '/?render=2d#stand')
  await expect(page.locator('.stand')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Quitter le mode stand' })).toHaveCount(0)
  await page.getByTestId('booth-operator').click()
  await expect(page.locator('.sheet')).toHaveCount(0)
  await page.getByRole('button', { name: 'Scores du jour' }).click()
  await expect(page.locator('.sheet select')).toHaveValue('booth-solo-1')
  await expect(page.getByRole('button', { name: 'Remettre à zéro' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  const control = page.getByTestId('booth-operator')
  await control.focus()
  await page.keyboard.down('Space')
  await expect(page.locator('.sheet')).toBeVisible({ timeout: 3000 })
  await page.keyboard.up('Space')
  await expect(page.getByRole('button', { name: 'Quitter le mode stand' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.sheet')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Quitter le mode stand' })).toHaveCount(0)
})

test('stand : le tutoriel se propose à chaque nouveau visiteur, avec passage explicite', async ({ page }) => {
  await open(page, save(), '/?render=2d#stand')
  await page.locator('.stand .modes .btn.main').click()
  await expect(page.locator('.lesson .skip')).toBeVisible()
  await page.locator('.lesson .skip').click()
  await ready(page)
  await expect(page.locator('.clock')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Réglages' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Quitter le match' }).click()
  await expect(page.locator('.stand')).toBeVisible()
  await page.locator('.stand .modes .btn.main').click()
  await expect(page.locator('.lesson .skip')).toBeVisible()
})

test('stand : un score hors top 20 n’annonce pas une sauvegarde et ne propose pas une signature', async ({ page }) => {
  await fast(page)
  const start = JSON.parse(save())
  start.scores = Array.from({ length: 20 }, (_, i) => ({
    alias: 'Top' + i, points: 100000 - i, mode: 'booth', category: 'booth-duel', at: Date.now() - i,
  }))
  await open(page, JSON.stringify(start), '/?render=2d#stand')
  await page.locator('.stand .modes .btn.big').click()
  await page.locator('.lesson .skip').click()
  await ready(page)
  const end = await win(page)
  await expect(end.locator('.outside')).toContainText('Hors du top 20')
  await expect(end.getByRole('button', { name: 'Signer' })).toHaveCount(0)
  await end.getByRole('button', { name: 'Accueil' }).click()
  expect((await saved(page)).scores).toHaveLength(20)
})
