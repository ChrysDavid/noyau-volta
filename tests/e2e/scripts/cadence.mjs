// Images par seconde, qualité auto, 20 s par arène : node tests/e2e/scripts/cadence.mjs <dist> <3d|2d> [ralentissement] [LxH]
import { execSync } from 'node:child_process'
import { URL_APP, duel, launch, quit, ready, save, say, seed, serve, watch } from './lib.mjs'

const [dist, mode, rate = '1', size = '1920x1080'] = process.argv.slice(2)
const [width, height] = size.split('x').map(Number)
const load = () => execSync('powershell -NoProfile -Command "(Get-CimInstance Win32_Processor).LoadPercentage; (Get-Counter \'\\GPU Engine(*engtype_3D)\\Utilization Percentage\' -ErrorAction SilentlyContinue).CounterSamples | Measure-Object CookedValue -Sum | ForEach-Object { [int]$_.Sum }"').toString().trim().replace(/\s+/g, ' / GPU ')
const stop = await serve(dist)
say('Charge au repos, processeur % / GPU % :', load())
const browser = await launch(mode)
const log = []
const context = await browser.newContext({ viewport: { width, height } })
await seed(context, save({ settings: { quality: 'auto' }, progress: { cleared: 9 } }))
const page = await context.newPage(); watch(page, log)
if (rate !== '1') await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: Number(rate) })
say(mode, size, 'processeur ralenti', rate, 'fois')
await page.goto(URL_APP); await ready(page)
for (const [i, name] of ['vonkoro', 'bassam', 'ebrie'].entries()) {
  await duel(page, i); await page.waitForTimeout(3000)
  await page.evaluate(() => { const d = (window.__f = []); let p = 0; const f = (t) => { if (p) d.push(t - p); p = t; if (window.__f === d) requestAnimationFrame(f) }; requestAnimationFrame(f) })
  const t0 = Date.now(); let mid = ''
  // Les deux joueurs chargent et relâchent : le noyau bouge peu, les effets restent actifs
  while (Date.now() - t0 < 20_000) {
    await page.keyboard.down('KeyA'); await page.keyboard.down('KeyK'); await page.waitForTimeout(1200)
    await page.keyboard.up('KeyA'); await page.keyboard.up('KeyK'); await page.waitForTimeout(400)
    if (!mid && Date.now() - t0 > 9000) mid = load()
  }
  const r = await page.evaluate(() => { const d = window.__f; window.__f = null; const s = [...d].sort((a, b) => a - b); return { fps: (1000 * d.length) / d.reduce((a, b) => a + b, 0), p95: s[Math.floor(s.length * 0.95)], canvas: [...document.querySelectorAll('canvas')].filter((c) => c.getClientRects().length).map((c) => `${c.width}x${c.height} ${c.dataset.rendu ?? '3D'}`) } })
  say(name, `${r.fps.toFixed(1)} images/s | p95 ${r.p95.toFixed(1)} ms | ${r.canvas} | charge pendant ${mid}`)
  await quit(page)
}
say(log.length ? [...new Set(log)].slice(0, 6) : 'console sans erreur')
await browser.close(); await stop()
