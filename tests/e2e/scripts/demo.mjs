// Démonstration du stand quand personne ne joue : node tests/e2e/scripts/demo.mjs <dist> <3d|2d>
import { join } from 'node:path'
import { CAPTURES, URL_APP, launch, ready, save, say, seed, serve, watch } from './lib.mjs'

const [dist, mode] = process.argv.slice(2)
const stop = await serve(dist)
const browser = await launch(mode)
const log = []
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } })
await seed(context, save())
const page = await context.newPage(); watch(page, log)
await page.goto(URL_APP + '#stand'); await ready(page)
const t0 = Date.now(); let was = 0; const seen = []
while (Date.now() - t0 < 75_000) {
  const n = await page.locator('.show').count()
  if (n !== was) { seen.push(`${((Date.now() - t0) / 1000).toFixed(0)} s ${n ? 'début' : 'fin'}`); was = n; if (n) { await page.waitForTimeout(3000); await page.screenshot({ path: join(CAPTURES, `v2-${mode}-demo.png`) }) } }
  await page.waitForTimeout(500)
}
say(mode, 'démonstration :', seen.join(', ') || 'jamais')
say(log.length ? [...new Set(log)].slice(0, 5) : 'console sans erreur')
await browser.close(); await stop()
