// Après « Rejouer », les manches affichées doivent repasser à zéro : node tests/e2e/scripts/revanche.mjs <dist> <3d|2d>
import { URL_APP, duel, fast, launch, ready, save, say, seed, serve } from './lib.mjs'

const [dist, mode] = process.argv.slice(2)
const stop = await serve(dist)
const browser = await launch(mode)
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } })
await seed(context, save()); await fast(context, 3)
const page = await context.newPage()
await page.goto(URL_APP); await ready(page); await duel(page)
const end = page.locator('.layer.end')
for (let n = 1; n <= 3; n++) {
  while (!(await end.isVisible())) { await page.keyboard.down('KeyA'); await page.waitForTimeout(400); await page.keyboard.up('KeyA'); await page.waitForTimeout(110) }
  await end.locator('.btn.main').click()
  const seen = []
  for (const t of [0, 100, 300, 1000]) { await page.waitForTimeout(t); seen.push(await page.locator('.pips i.won').count()) }
  say(mode, 'revanche', n, ': manches affichées à +0 / +0,1 / +0,4 / +1,4 s =', seen.join(' '))
}
await browser.close(); await stop()
