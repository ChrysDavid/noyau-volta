// Arbitre en 2D : captures à l'intro, au compte à rebours, en jeu et à la victoire. node tests/e2e/scripts/arbitre.mjs <dist>
import { join } from 'node:path'
import { CAPTURES, URL_APP, duel, launch, quit, ready, save, say, seed, serve, watch } from './lib.mjs'

const [dist] = process.argv.slice(2)
const stop = await serve(dist)
const browser = await launch('2d')
const log = []
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } })
await seed(context, save({ progress: { introSeen: false, cleared: 9 } }))
const page = await context.newPage(); watch(page, log)
const shot = (n) => page.screenshot({ path: join(CAPTURES, `v2-2d-arbitre-${n}.png`) })
try {
  await page.goto(URL_APP); await ready(page)
  await page.locator('.home .main').click(); await page.locator('.film').waitFor()
  for (const s of [2, 4, 5.5, 6.8]) { await page.waitForTimeout(s === 2 ? 2000 : s === 4 ? 2000 : 1400); await shot(`intro-${s}s`); say('intro', s, await page.locator('.film p').innerText().catch(() => '-')) }
  await page.locator('.clock').waitFor({ timeout: 20_000 }); await quit(page)
  for (const [i, arena] of ['vonkoro', 'bassam', 'ebrie'].entries()) {
    await duel(page, i); await page.waitForTimeout(500); await shot(`${arena}-rebours`)
    await page.waitForTimeout(4500); await shot(`${arena}-jeu`)
    const won = () => page.locator('.side.earth .pips i.won').count()
    const t0 = Date.now()
    while ((await won()) < 2 && Date.now() - t0 < 90_000) { await page.keyboard.down('KeyA'); await page.waitForTimeout(1250); await page.keyboard.up('KeyA'); await page.waitForTimeout(280) }
    await page.waitForTimeout(2600); await shot(`${arena}-victoire`)
    say(arena, 'résultat', await page.locator('.layer.end').count())
    await page.locator('.layer.end .btn').last().click(); await page.locator('.home').waitFor(); await ready(page)
  }
} catch (e) { say('PANNE', e.message.split('\n')[0]); await shot('panne') }
say(log.length ? [...new Set(log)].slice(0, 6) : 'console sans erreur')
await browser.close(); await stop()
