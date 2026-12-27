import { expect, test } from '@playwright/test'
import { open, save } from './helpers'

test.beforeEach(({}, info) => test.skip(info.project.name !== 'phone', 'petit téléphone en paysage'))

for (const lang of ['fr', 'en'] as const) {
  test(`petit paysage 568×320 : boutons d’accueil accessibles en ${lang}`, async ({ page }) => {
    await page.setViewportSize({ width: 568, height: 320 })
    await open(page, save({ settings: { lang }, progress: { helpSeen: false } }), '/?render=2d')
    await page.evaluate(() => document.fonts.ready)
    for (const button of await page.locator('.home button').all()) {
      const box = (await button.boundingBox())!
      expect(box.x, await button.innerText()).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width, await button.innerText()).toBeLessThanOrEqual(568)
      expect(box.y).toBeGreaterThanOrEqual(0)
      expect(box.y + box.height).toBeLessThanOrEqual(320)
    }
    await page.getByRole('button', { name: /^(À deux|Two players)/ }).click()
    await expect(page.locator('.sheet')).toBeVisible()
    await page.locator('.sheet header button').click()
    await page.getByRole('button', { name: /^(Parcours|Path)/ }).click()
    await expect(page.locator('.sheet')).toBeVisible()
  })
}
