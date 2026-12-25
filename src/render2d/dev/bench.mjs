// Cadence du vrai jeu en 2D sans WebGL, sans capture pendant la mesure.
// node src/render2d/dev/bench.mjs [LxH] [ralentissement] [dpr] [secondes] [arene 0..2] ; GPU=1 garde la carte graphique mais coupe WebGL
import { chromium } from '@playwright/test'

const [size = '1280x720', slow = '1', dpr = '1', seconds = '12', arena = '0'] = process.argv.slice(2)
const [width, height] = size.split('x').map(Number)
const args = ['--mute-audio', '--disable-3d-apis', ...(process.env.GPU ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--disable-gpu', '--disable-software-rasterizer'])]
const browser = await chromium.launch({ channel: 'chromium', args })
try {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: Number(dpr), locale: 'fr-FR' })
  const page = await context.newPage()
  page.on('pageerror', (e) => console.log('EXCEPTION', e.message))
  await page.addInitScript((q) => localStorage.setItem('noyau-volta:save:v1', JSON.stringify({ v: 1, settings: { lang: 'fr', ...(q ? { quality: q } : {}) }, progress: { cleared: 6, introSeen: true, helpSeen: true }, scores: [] })), process.env.QUALITE)
  // LOGICIEL=1 : tous les canvas 2D au processeur, même avec une carte graphique
  if (process.env.LOGICIEL) await page.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, o) { return get.call(this, k, k === '2d' ? { ...o, willReadFrequently: true } : o) } })
  await page.goto(process.env.URL_JEU ?? 'http://localhost:5183/src/render2d/dev/jeu.html', { timeout: 90000 })
  await page.locator('.cover.gone').waitFor({ state: 'attached', timeout: 90000 })
  if (Number(slow) > 1) await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: Number(slow) })
  const sample = (ms) => page.evaluate((ms) => new Promise((done) => {
    const d = []
    let last = 0
    const t0 = performance.now()
    const loop = (t) => {
      if (last) d.push(t - last)
      last = t
      if (performance.now() - t0 < ms) requestAnimationFrame(loop)
      else {
        d.sort((a, b) => a - b)
        const at = (q) => Math.round(d[Math.floor(d.length * q)] * 10) / 10
        done(`${((d.length * 1000) / d.reduce((a, b) => a + b, 0)).toFixed(1)} images/s, médiane ${at(0.5)} ms, 95 % sous ${at(0.95)} ms, pire ${at(0.9999)} ms`)
      }
    }
    requestAnimationFrame(loop)
  }), ms)
  const mode = () => page.evaluate(() => [...document.querySelectorAll('canvas')].map((c) => c.dataset.rendu ? `${c.width}x${c.height} ${c.dataset.rendu}` : '').join(''))
  console.log(`${size} dpr ${dpr} processeur /${slow}${process.env.GPU ? ' carte graphique' : ''}`)
  // SANS=1 : mêmes calculs mais aucun tracé, pour isoler le coût de l'interface et de la copie à l'écran
  if (process.env.SANS) await page.evaluate(() => { for (const k of ['fill', 'stroke', 'drawImage', 'fillText']) CanvasRenderingContext2D.prototype[k] = () => {} })
  console.log('  accueil   ', await sample(4000), '|', await mode())
  await page.getByRole('button', { name: /À deux/ }).click()
  await page.waitForTimeout(400)
  await page.locator('.sheet li .btn').nth(Number(arena)).click()
  await page.locator('.hud').waitFor()
  await page.waitForTimeout(3600)
  let on = true
  const keys = (async () => {
    while (on) {
      await page.keyboard.down('KeyA'); await page.waitForTimeout(500); await page.keyboard.down('KeyK'); await page.waitForTimeout(1150)
      await page.keyboard.up('KeyA'); await page.waitForTimeout(500); await page.keyboard.up('KeyK'); await page.waitForTimeout(300)
    }
  })()
  for (let i = 0; i < Number(seconds) / 6; i++) console.log('  match     ', await sample(6000), '|', await mode())
  on = false
  await keys
} finally {
  await browser.close()
}
