import { expect, test } from '@playwright/test'
import { open, ready, playing, save } from './helpers'

test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'horloge réelle, duel local au stand'))

test('stand : la signature reste accessible même après une fin de manche sans action récente', async ({ page }) => {
  test.setTimeout(100_000)
  await open(page, save(), '/?render=2d#stand')
  await page.locator('.stand .modes .btn.big').click()
  await page.locator('.lesson .skip').click()
  await ready(page)
  await playing(page)
  const firstWin = page.locator('.side.earth .pips i.won').first()
  const deadline = Date.now() + 30_000
  while (!(await firstWin.isVisible())) {
    if (Date.now() > deadline) throw Error('première manche non gagnée')
    await page.keyboard.down('KeyA')
    await page.waitForTimeout(1200)
    await page.keyboard.up('KeyA')
    await page.waitForTimeout(320)
  }
  // Attendre la manche 2 puis prendre l’avance à 16 secondes restantes.
  await expect(page.locator('.clock')).toHaveText('25', { timeout: 10_000 })
  await expect(page.locator('.clock')).toHaveText('16', { timeout: 14_000 })
  await page.keyboard.down('KeyA')
  await page.waitForTimeout(700)
  await page.keyboard.up('KeyA')
  const lastInputAt = Date.now()
  const result = page.locator('.layer.end')
  await expect(result).toBeVisible({ timeout: 22_000 })
  const resultAt = Date.now()
  console.log('last input → visible result:', resultAt - lastInputAt)
  await expect(result).toContainText('Terre')
  await expect(result.getByRole('button', { name: /Signer/ })).toBeVisible()
  // Ne pas bouger la souris / ne pas envoyer une touche, jusqu'à ce que le
  // délai global d'inactivité de 20 s soit nécessairement dépassé.
  await page.waitForTimeout(9000)
  await expect(result).toBeVisible({ timeout: 500 })
  await expect(result.getByRole('button', { name: /Signer/ })).toBeVisible({ timeout: 500 })
  // Le vrai délai du résultat expire sans interaction.
  await expect(page.locator('.stand')).toBeVisible({ timeout: 13_000 })
  const visibleMs = Date.now() - resultAt
  console.log('result visible:', visibleMs)
  expect(visibleMs).toBeGreaterThanOrEqual(19_000)
  expect(visibleMs).toBeLessThanOrEqual(22_500)
})
