// Bascule vers la 2D et décor bloqué : node tests/e2e/scripts/secours.mjs <dist>
import { join } from 'node:path'
import { CAPTURES, URL_APP, clock, duel, launch, quit, ready, save, say, seed, serve, watch } from './lib.mjs'

const [dist] = process.argv.slice(2)
const stop = await serve(dist)
const browser = await launch()
const log = []
const flush = (t) => { say(`-- console (${t}) :`, log.length ? [...new Set(log)].slice(0, 6) : 'rien'); log.length = 0 }
const run = async (name, fn) => { try { await fn() } catch (e) { say(name, 'PANNE', e.message.split('\n').slice(0, 2).join(' ')) } flush(name) }
async function open(data = save({ progress: { cleared: 9 } }), extra = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, ...extra })
  await seed(context, data)
  const page = await context.newPage()
  watch(page, log)
  return { context, page }
}
const is2d = (page) => page.locator('canvas[data-rendu]').count()
const shot = (page, n) => page.screenshot({ path: join(CAPTURES, `v2-secours-${n}.png`) })
const win = async (page) => {
  const end = page.locator('.layer.end'); const t0 = Date.now()
  while (!(await end.isVisible()) && Date.now() - t0 < 90_000) { await page.keyboard.down('KeyA'); await page.waitForTimeout(1300); await page.keyboard.up('KeyA'); await page.waitForTimeout(280) }
  return (await end.innerText()).replace(/\n+/g, ' | ').slice(0, 40)
}

for (const restore of [true, false]) {
  const label = restore ? 'contexte rendu' : 'contexte perdu'
  await run(label, async () => {
    const { context, page } = await open()
    await page.goto(URL_APP); await ready(page); await duel(page, 1); await page.waitForTimeout(4500)
    await page.keyboard.down('KeyA'); await page.waitForTimeout(500)
    const before = await clock(page)
    await page.evaluate((r) => { const ext = document.querySelector('canvas.view').getContext('webgl2').getExtension('WEBGL_lose_context'); ext.loseContext(); if (r) setTimeout(() => ext.restoreContext(), 500) }, restore)
    await page.keyboard.up('KeyA')
    const t0 = Date.now()
    await page.getByRole('dialog').waitFor({ timeout: 10_000 })
    say(label, ': pause après', ((Date.now() - t0) / 1000).toFixed(1), 's | chrono', before, '->', await clock(page), '| 2D', await is2d(page))
    await shot(page, `${restore ? 'rendu' : 'perdu'}-pause`)
    await page.getByRole('button', { name: 'Reprendre' }).click(); await page.waitForTimeout(1500)
    say('  après reprise : chrono', await clock(page), '| 2D', await is2d(page))
    await shot(page, `${restore ? 'rendu' : 'perdu'}-reprise`)
    say('  match :', await win(page))
    await page.locator('.layer.end .btn').last().click(); await page.locator('.home').waitFor(); await ready(page)
    await duel(page, 2); await page.waitForTimeout(3500)
    say('  match suivant (Ébrié) : chrono', await clock(page), '| 2D', await is2d(page))
    await context.close()
  })
}

for (const [label, pattern] of [['décor Ébrié bloqué', /arena_ebrie.*\.glb/], ['tous les .glb bloqués', /\.glb$/]]) {
  await run(label, async () => {
    const { context, page } = await open(save({ progress: { cleared: 6 } }), { serviceWorkers: 'block' })
    await context.route(pattern, (r) => r.abort())
    const t0 = Date.now()
    await page.goto(URL_APP); await ready(page)
    say(label, ': accueil prêt en', ((Date.now() - t0) / 1000).toFixed(1), 's | 2D', await is2d(page))
    await shot(page, label.startsWith('tous') ? 'tous-glb' : 'glb-ebrie')
    await page.locator('.home .main').click(); await page.locator('.hud').waitFor(); await ready(page); await page.waitForTimeout(3500)
    say('  Jouer (défi 7) : chrono', await clock(page), '| 2D', await is2d(page))
    await quit(page)
    await context.close()
  })
  await run(label + ' en match', async () => {
    const { context, page } = await open(save({ progress: { cleared: 9, } }), { serviceWorkers: 'block' })
    // Accueil intact : seul le décor demandé ensuite manque
    await page.goto(URL_APP); await ready(page)
    await context.route(/arena_ebrie|hull.*\.glb/, (r) => r.abort())
    await context.route(/arena_ebrie.*\.glb/, (r) => r.abort())
    await duel(page, 1); await quit(page)
    say('  (après accueil Ébrié) 2D', await is2d(page))
    await context.close()
  })
}
await browser.close(); await stop()
