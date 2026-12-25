// Six parades trop tôt, six trop tard, puis une réussite : node tests/e2e/scripts/tuto-parade.mjs <dist> <3d|2d>
import { join } from 'node:path'
import { CAPTURES, URL_APP, launch, ready, save, saved, say, seed, serve, watch } from './lib.mjs'

const [dist, mode = '3d'] = process.argv.slice(2)
const stop = await serve(dist)
const browser = await launch(mode)
const log = []
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } })
await seed(context, save({ progress: { helpSeen: false } }))
const page = await context.newPage()
watch(page, log)
try {
  await page.goto(URL_APP); await ready(page)
  await page.locator('.home .main').click(); await page.locator('.lesson').waitFor(); await ready(page)
  // Le joueur réagit à l'écran : il suit le signe ; à la parade, `window.plan` choisit quand appuyer
  await page.evaluate(() => {
    const w = window
    w.plan = null; w.said = []
    const key = (type, code) => dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }))
    const tap = () => { key('keydown', 'KeyS'); setTimeout(() => key('keyup', 'KeyS'), 60) }
    let held = 0, lastBeat = '', lastSay = '', lastMove = ''
    const look = () => {
      const q = (s) => document.querySelector(s)
      const step = q('.steps li.now')?.textContent ?? '', parry = /Par/i.test(step)
      const move = q('.lesson .sign')?.dataset.move
      if (!parry && !held && move === 'down') { key('keydown', 'KeyA'); held = performance.now() }
      else if (held && (parry || (move !== 'down' && move !== 'held') || (move === 'down' && performance.now() - held > 700))) { key('keyup', 'KeyA'); held = 0 }
      const text = [q('.lesson .say')?.textContent, q('.lesson .cheer')?.textContent, q('.signal.earth .verdict')?.firstChild?.textContent].map((t) => t?.trim() ?? '').join(' | ')
      if (parry && text !== lastSay) { lastSay = text; w.said.push(text) }
      const beat = q('.pad.l .parry')?.dataset.beat ?? ''
      if (parry) {
        if (w.plan === 'tot' && beat === '1' && lastBeat !== '1') { w.plan = null; w.pressed = performance.now(); tap() }
        if (w.plan === 'tard' && !beat && lastBeat === '3') { w.plan = null; w.pressed = performance.now(); tap() }
        // Réussite : 200 ms de réaction après « Maintenant ! » serait hors fenêtre si le signe mentait
        if (w.plan === 'juste' && move === 'tap' && lastMove !== 'tap') { w.plan = null; setTimeout(tap, 120) }
      }
      lastBeat = beat; lastMove = move
      requestAnimationFrame(look)
    }
    look()
  })
  await page.waitForFunction(() => /Par/i.test(document.querySelector('.steps li.now')?.textContent ?? ''), null, { timeout: 60_000 })
  for (const [kind, want] of [['tot', /tôt/i], ['tard', /tard/i]]) {
    for (let i = 1; i <= 6; i++) {
      await page.evaluate((k) => { window.said.length = 0; window.pressed = 0; window.plan = k }, kind)
      await page.waitForFunction(() => window.pressed, null, { timeout: 30_000, polling: 100 })
      await page.waitForTimeout(1700)
      const said = await page.evaluate(() => window.said.slice())
      const done = await page.locator('.layer.learned').count()
      const skip = await page.locator('.lesson .skip').getAttribute('class').catch(() => '')
      say(mode, kind, i, want.test(said.join(' ')) ? 'message juste' : 'MESSAGE ABSENT', done ? '| VALIDÉ À TORT' : '| non validé', /offer/.test(skip) ? '| Passer proposé' : '', '|', JSON.stringify(said))
      if (i === 6) await page.screenshot({ path: join(CAPTURES, `v3-${mode}-tuto-6-${kind}.png`) })
    }
  }
  for (let i = 1; i <= 5 && !(await page.locator('.layer.learned').count()); i++) {
    await page.evaluate(() => { window.said.length = 0; window.plan = 'juste' })
    await page.waitForTimeout(4000)
    say(mode, 'réussite, essai', i, await page.locator('.layer.learned').count() ? 'VALIDÉ' : 'raté', JSON.stringify(await page.evaluate(() => window.said)))
  }
  say('helpSeen', (await saved(page)).progress.helpSeen)
} catch (e) { say('PANNE', e.message.split('\n').slice(0, 3).join(' ')) }
say(mode, 'console', log.length ? [...new Set(log)].slice(0, 6) : 'rien')
await browser.close(); await stop()
