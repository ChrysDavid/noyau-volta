// Troisième battement à l'écran contre l'instant prévu : node tests/e2e/scripts/mesure-parade.mjs <dist> <3d|2d> [essais]
import { URL_APP, duel, launch, ready, say, seed, serve } from './lib.mjs'

const [dist, mode = '3d', n = '6'] = process.argv.slice(2)
const stop = await serve(dist)
const browser = await launch(mode)
const rows = []
for (let i = 0; i < Number(n); i++) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  await seed(context)
  const page = await context.newPage()
  await page.goto(URL_APP); await ready(page); await page.getByRole('button', { name: /À deux/ }).click(); await page.waitForTimeout(800); await page.locator('.sheet li .btn').first().click({ force: true }); await page.locator('.hud').waitFor(); await ready(page)
  await page.waitForTimeout(3200)
  await page.evaluate(() => {
    const t = (window.t = {})
    addEventListener('keyup', (e) => e.code === 'KeyA' && (t.up = performance.now()), true)
    let last = ''
    const look = () => {
      const beat = document.querySelector('.pad.r .parry')?.dataset.beat ?? ''
      // Instant de l'image qui montrera le changement : le rAF suivant
      if (beat !== last) { const k = beat || (last === '3' ? 'fin' : ''); last = beat; if (k) requestAnimationFrame(() => (t[k] ??= performance.now())) }
      requestAnimationFrame(look)
    }
    look()
  })
  await page.keyboard.down('KeyA'); await page.waitForTimeout(1750); await page.keyboard.up('KeyA')
  await page.waitForTimeout(2600)
  const t = await page.evaluate(() => window.t)
  const d = (a, b) => (t[a] && t[b] ? Math.round(t[b] - t[a]) : null)
  rows.push({ lacher_b1: d('up', '1'), b1_b2: d('1', '2'), b2_b3: d('2', '3'), lacher_b3: d('up', '3'), b3_impact: d('3', 'fin') })
  await context.close()
}
say(mode, 'prévu : lâcher→1er 500, 1er→2e 400, 2e→3e 400, lâcher→3e 1300, 3e→choc 200 (ms)')
for (const k of Object.keys(rows[0])) {
  const v = rows.map((r) => r[k]).filter((x) => x !== null)
  say(k, 'médiane', v.sort((a, b) => a - b)[v.length >> 1], 'min', v[0], 'max', v.at(-1), `(${v.length}/${rows.length})`)
}
await browser.close(); await stop()
