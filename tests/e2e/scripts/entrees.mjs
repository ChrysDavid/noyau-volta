// Cas limites des entrées : node tests/e2e/scripts/entrees.mjs <dist>
import { join } from 'node:path'
import { CAPTURES, URL_APP, clock, duel, launch, ready, save, say, seed, serve, watch } from './lib.mjs'

const [dist] = process.argv.slice(2)
const stop = await serve(dist)
const browser = await launch()
const log = []

async function game(touch, viewport = touch ? { width: 844, height: 390 } : { width: 1280, height: 720 }) {
  const context = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch })
  await seed(context, save())
  const page = await context.newPage()
  watch(page, log)
  await page.goto(URL_APP); await ready(page)
  await duel(page)
  await page.waitForFunction(() => document.querySelector('.clock')?.textContent !== '25', null, { timeout: 20_000 })
  const state = (s = 'l') => page.locator(`.pad.${s} .charge`).evaluate((e) => `${e.dataset.state || 'repos'} p=${e.style.getPropertyValue('--p') || 0}`)
  return { context, page, state }
}
async function fingers(page) {
  const cdp = await page.context().newCDPSession(page)
  const down = new Map()
  const send = (type, points = [...down].map(([id, p]) => ({ id, ...p }))) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points })
  const at = async (sel) => { const b = await page.locator(sel).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 } }
  return {
    cdp,
    async press(id, sel) { down.set(id, await at(sel)); await send('touchStart') },
    async lift(id) { const p = down.get(id); if (!p) return; down.delete(id); await send('touchEnd', [{ id, ...p }]) },
    async cancel() { down.clear(); await send('touchCancel', []) },
  }
}
const run = async (name, fn) => { try { await fn() } catch (e) { say(name, 'PANNE', e.message.split('\n')[0]) } }

await run('clavier', async () => {
  const { context, page, state } = await game(false)
  await page.keyboard.down('KeyA'); await page.waitForTimeout(500)
  await page.keyboard.press('Escape'); await page.waitForTimeout(300)
  await page.getByRole('button', { name: 'Reprendre' }).click(); await page.waitForTimeout(600)
  say('Touche tenue à travers pause puis reprise :', await state())
  await page.keyboard.up('KeyA'); await page.waitForTimeout(400)
  say('  après relâche :', await state())
  await page.keyboard.down('KeyA'); await page.waitForTimeout(600)
  await page.evaluate(() => window.dispatchEvent(new Event('blur'))); await page.waitForTimeout(300)
  say('Perte de focus pendant la charge (événement simulé) : pause', await page.getByRole('dialog').count(), await state())
  await page.keyboard.up('KeyA'); await page.keyboard.press('Escape'); await page.waitForTimeout(400)
  say('  reprise Échap :', await page.getByRole('dialog').count(), await state())

  await page.keyboard.down('KeyA'); await page.waitForTimeout(500)
  // Playwright ne sait pas cacher un onglet en mode sans fenêtre : on simule document.hidden
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')) })
  await page.waitForTimeout(400)
  say('Onglet caché pendant la charge (simulé) : pause', await page.getByRole('dialog').count(), await state())
  const t = await clock(page)
  await page.waitForTimeout(2500)
  await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')) })
  await page.keyboard.up('KeyA')
  say('  chrono', t, '->', await clock(page), '| toujours en pause', await page.getByRole('dialog').count())

  // Réglages depuis la pause, touche changée en plein match
  await page.locator('.layer .btn').nth(2).click(); await page.locator('.sheet').waitFor()
  await page.locator('.key').first().click(); await page.keyboard.press('KeyF')
  await page.keyboard.press('Escape'); await page.waitForTimeout(300)
  say('Réglages depuis la pause, Échap : panneau', await page.locator('.sheet').count(), '| pause conservée', await page.getByRole('dialog').count())
  await page.getByRole('button', { name: 'Reprendre' }).click(); await page.waitForTimeout(300)
  await page.keyboard.down('KeyF'); await page.waitForTimeout(400)
  say('  nouvelle touche F en match :', await state(), '| libellé', await page.locator('.pad.l .charge kbd').innerText())
  await page.keyboard.up('KeyF')
  // Recommencer depuis la pause en tenant la touche
  await page.keyboard.down('KeyF'); await page.keyboard.press('Escape'); await page.waitForTimeout(200)
  await page.getByRole('button', { name: 'Recommencer' }).or(page.locator('.layer .btn').nth(1)).first().click()
  await page.waitForTimeout(3200)
  say('Recommencer touche tenue, après le compte à rebours :', await state(), '| manches', await page.locator('.pips i.won').count())
  await page.keyboard.up('KeyF')
  await context.close()
})

await run('tactile', async () => {
  const { context, page, state } = await game(true)
  const f = await fingers(page)
  await f.press(1, '.pad.l .charge'); await page.waitForTimeout(600)
  await f.cancel(); await page.waitForTimeout(150)
  say('touchCancel pendant la charge :', await state())
  await page.waitForTimeout(400)
  await f.press(1, '.pad.l .charge'); await page.waitForTimeout(500)
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(600)
  say('Rotation portrait pendant la charge : écran « tourner »', await page.locator('.rotate').count(), '| pause', await page.locator('.layer').count())
  await page.screenshot({ path: join(CAPTURES, 'v3-entrees-rotation-portrait.png') })
  await f.lift(1)
  await page.setViewportSize({ width: 844, height: 390 }); await page.waitForTimeout(600)
  say('  retour paysage : écran « tourner »', await page.locator('.rotate').count(), '| pause', await page.locator('.layer').count())
  await page.screenshot({ path: join(CAPTURES, 'v3-entrees-rotation-retour.png') })
  await page.locator('.layer .btn').first().tap(); await page.waitForTimeout(400)
  say('  reprise au doigt :', await state())
  await f.press(2, '.pad.l .charge'); await page.waitForTimeout(500)
  say('  nouvel appui :', await state())
  await page.setViewportSize({ width: 740, height: 360 }); await page.waitForTimeout(600)
  say('Redimensionnement paysage pendant la charge :', await state(), '| pause', await page.locator('.layer').count())
  await f.lift(2); await page.waitForTimeout(400)
  say('  relâche après redimensionnement :', await state())
  await page.setViewportSize({ width: 844, height: 390 }); await page.waitForTimeout(500)
  // Pause au deuxième doigt pendant que le premier tient
  await f.press(3, '.pad.r .charge'); await page.waitForTimeout(300)
  await page.locator('.hud .pause').tap(); await page.waitForTimeout(500)
  say('Bouton pause touché pendant qu’un doigt charge : pause', await page.locator('.layer').count())
  await f.lift(3).catch(() => {})
  if (await page.locator('.layer').count()) { await page.locator('.layer .btn').first().tap(); await page.waitForTimeout(400) }
  // Duel complet au doigt
  const end = page.locator('.layer.end'); const t0 = Date.now()
  while (!(await end.isVisible()) && Date.now() - t0 < 90_000) {
    await f.press(4, '.pad.l .charge').catch(() => {}); await page.waitForTimeout(1300); await f.lift(4); await page.waitForTimeout(260)
  }
  say('Duel complet au doigt :', (await end.innerText()).replace(/\n+/g, ' | ').slice(0, 60))
  await context.close()
})
say(log.length ? [...new Set(log)].slice(0, 10) : 'console sans erreur')
await browser.close(); await stop()
