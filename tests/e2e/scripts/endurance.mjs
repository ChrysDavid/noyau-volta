// 20 matchs enchaînés, temps accéléré côté page (horodatage des images x5) : node tests/e2e/scripts/endurance.mjs <dist> [matchs]
import { URL_APP, duel, launch, quit, ready, save, say, seed, serve, watch } from './lib.mjs'

const [dist, total = '20', mode = '3d'] = process.argv.slice(2)
const stop = await serve(dist)
const browser = await launch(mode)
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } })
await seed(context, save({ progress: { cleared: 9 } }))
await context.addInitScript(() => {
  const raf = window.requestAnimationFrame.bind(window)
  window.requestAnimationFrame = (cb) => raf((t) => cb(t * 5))
  const live = (window.__gl = {})
  for (const kind of ['Buffer', 'Texture', 'Program', 'Shader', 'Framebuffer', 'Renderbuffer', 'VertexArray']) {
    const P = WebGL2RenderingContext.prototype
    const set = new Set()
    Object.defineProperty(live, kind, { get: () => set.size, enumerable: true })
    const make = P['create' + kind], drop = P['delete' + kind]
    P['create' + kind] = function (...a) { const o = make.apply(this, a); set.add(o); return o }
    P['delete' + kind] = function (o) { set.delete(o); return drop.call(this, o) }
  }
})
const page = await context.newPage()
const log = []
watch(page, log)
const cdp = await context.newCDPSession(page)
await cdp.send('Performance.enable')
const measure = async (label) => {
  await cdp.send('HeapProfiler.collectGarbage'); await cdp.send('HeapProfiler.collectGarbage')
  const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]))
  const gl = await page.evaluate(() => ({ ...window.__gl }))
  say(label.padEnd(12), `canvas 2D ${await page.locator('canvas[data-rendu]').count()} | tas ${(m.JSHeapUsedSize / 1e6).toFixed(1)} Mo | noeuds ${m.Nodes} | écouteurs ${m.JSEventListeners} |`, JSON.stringify(gl))
}
await page.goto(URL_APP); await ready(page); await page.waitForTimeout(1500)
await measure('début')
const t0 = Date.now()
let done = 0
try {
  for (; done < +total && Date.now() - t0 < 420_000; done++) {
    if (done % 2 === 0) await duel(page, (done / 2) % 3)
    const end = page.locator('.layer.end')
    const m0 = Date.now()
    while (!(await end.isVisible())) {
      if (Date.now() - m0 > 60_000) throw new Error('match bloqué')
      await page.keyboard.down('KeyA'); await page.waitForTimeout(270); await page.keyboard.up('KeyA'); await page.waitForTimeout(60)
    }
    // Un match sur deux : Rejouer, sinon retour accueil (et changement d'arène)
    if (done % 2 === 0) { await end.locator('.btn.main').click(); await end.waitFor({ state: 'hidden' }) }
    else { await end.locator('.btn').last().click(); await page.locator('.home').waitFor(); await ready(page); await page.waitForTimeout(600) }
    if ((done + 1) % 6 === 0) await measure(`match ${done + 1}`)
  }
} catch (e) { say('PANNE', e.message.slice(0, 200)) }
if (await page.locator('.hud').count()) await quit(page)
await page.waitForTimeout(1000)
await measure('fin')
say('matchs', done, 'en', Math.round((Date.now() - t0) / 1000), 's |', log.length ? [...new Set(log)].slice(0, 8) : 'console sans erreur')
await browser.close(); await stop()
