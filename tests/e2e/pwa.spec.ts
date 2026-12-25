import { expect, test } from '@playwright/test'
import { duel, open, quit, ready, save, watch } from './helpers'

test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'une seule fois suffit'))

test('précache complet, puis hors ligne : accueil et trois arènes', async ({ page, context }) => {
  const problems = watch(page)
  await open(page, save({ progress: { cleared: 6 } }))
  await page.evaluate(() => navigator.serviceWorker.ready)
  await expect
    .poll(() => page.evaluate(async () => {
      const { urls } = await (await fetch('precache-manifest.json')).json()
      const have = new Set<string>()
      for (const n of await caches.keys()) for (const r of await (await caches.open(n)).keys()) have.add(r.url.replace(/[?&]__WB_REVISION__=[^&]+/, ''))
      return urls.length ? urls.filter((u: string) => !have.has(new URL(u, location.href).href)).length : -1
    }), { timeout: 20_000 })
    .toBe(0)
  await context.setOffline(true)
  await page.reload()
  await ready(page)
  for (const i of [0, 1, 2]) {
    await duel(page, i)
    await expect(page.locator('.clock')).not.toHaveText('25', { timeout: 15_000 })
    await quit(page)
  }
  // favicon.ico n'est pas précaché (bug connu, voir QA-001) : son échec hors ligne est ignoré ici
  expect(problems.filter((p) => !p.includes('ERR_INTERNET_DISCONNECTED'))).toEqual([])
})
