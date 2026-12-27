import { expect, test } from '@playwright/test'
import { open, ready, save } from './helpers'

test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'fenêtre de bureau en portrait'))

test('fenêtre 500×900 : le texte du tutoriel ne recouvre pas les commandes', async ({ page }) => {
  await page.setViewportSize({ width: 500, height: 900 })
  await open(page, save({ progress: { helpSeen: false } }), '/?render=2d')
  await page.getByRole('button', { name: 'Tutoriel', exact: true }).click()
  await ready(page)
  await page.evaluate(() => document.fonts.ready)
  const why = (await page.locator('.lesson .why').boundingBox())!
  for (const control of await page.locator('.lesson .act, .lesson .skip').all()) {
    const box = (await control.boundingBox())!
    const overlap = Math.max(0, Math.min(why.x + why.width, box.x + box.width) - Math.max(why.x, box.x)) *
      Math.max(0, Math.min(why.y + why.height, box.y + box.height) - Math.max(why.y, box.y))
    console.log('control', await control.innerText(), 'overlap px²:', overlap)
    expect(overlap, await control.innerText()).toBe(0)
  }
})
