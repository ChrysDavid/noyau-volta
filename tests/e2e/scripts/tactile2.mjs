// Tactile simulé à deux : doigt qui glisse, écho, signal de parade à droite, portrait. node tests/e2e/scripts/tactile2.mjs <dist> <3d|2d>
import { join } from 'node:path'
import { CAPTURES, URL_APP, duel, launch, ready, save, say, seed, serve, watch } from './lib.mjs'

const [dist, mode = '3d'] = process.argv.slice(2)
const stop = await serve(dist)
const browser = await launch(mode)
const log = []
const context = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true })
await seed(context, save())
const page = await context.newPage(); watch(page, log)
const cdp = await context.newCDPSession(page)
const down = new Map()
const send = (type, points = [...down].map(([id, p]) => ({ id, ...p }))) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points })
const at = async (sel) => { const b = await page.locator(sel).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 } }
const press = async (id, sel) => { down.set(id, await at(sel)); await send('touchStart') }
const lift = async (id) => { const p = down.get(id); if (!p) return; down.delete(id); await send('touchEnd', [{ id, ...p }]) }
const slide = async (id, x, y) => { down.set(id, { x, y }); await send('touchMove') }
const data = (sel) => page.locator(sel).evaluate((e) => e.dataset.state || 'repos')
const until = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 15_000, polling: 'raf' })
try {
  await page.goto(URL_APP); await ready(page); await duel(page); await page.waitForTimeout(3200)
  await press(1, '.pad.l .charge')
  await press(2, '.pad.r .charge')
  await slide(2, 500, 150)
  await until(() => document.querySelector('.pad.l .charge')?.dataset.state === 'armed')
  say(mode, 'doigt droit glissé hors bouton : droite', await data('.pad.r .charge'), '| gauche', await data('.pad.l .charge'))
  // La droite relâche avant de surcharger, puis recharge pendant que l'écho arrive
  await lift(1)
  await lift(2)
  await press(2, '.pad.r .charge')
  await slide(2, 420, 200)
  await until(() => document.querySelector('.pad.r .parry')?.dataset.beat === '3')
  const shot = page.screenshot({ path: join(CAPTURES, `v3-${mode}-tactile-signal-droite.png`) })
  const sig = await page.evaluate(() => {
    const go = document.querySelector('.signal.sea .go'), r = go?.getBoundingClientRect()
    return { etat: document.querySelector('.signal.sea')?.dataset.state, texte: go?.textContent, visible: !!r && r.width > 0 && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, bouton: document.querySelector('.pad.r .parry')?.innerText.replace(/\s+/g, ' ') }
  })
  await press(3, '.pad.r .parry')
  say(mode, 'au 3e temps, à droite :', JSON.stringify(sig))
  const reversed = await until(() => document.querySelector('.pad.l .parry')?.dataset.beat).then(() => true, () => false)
  say(mode, 'parade droite au doigt pendant la charge : écho renversé', reversed, '| charge droite', await data('.pad.r .charge'))
  await shot
  for (const id of [3, 2]) await lift(id)
  await page.waitForTimeout(2500)
  say(mode, 'tout relâché : charges', await data('.pad.l .charge'), await data('.pad.r .charge'))
  // Portrait : écran « tourner », la partie attend
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(700)
  const t = await page.locator('.clock').innerText(); await page.waitForTimeout(1500)
  say(mode, '390×844 : écran tourner', await page.locator('.rotate').count(), '| chrono', t, '->', await page.locator('.clock').innerText())
  await page.screenshot({ path: join(CAPTURES, `v3-${mode}-tactile-portrait.png`) })
  await page.setViewportSize({ width: 844, height: 390 }); await page.waitForTimeout(700)
  say(mode, 'retour 844×390 : écran tourner', await page.locator('.rotate').count(), '| pause', await page.locator('.layer').count())
} catch (e) { say(mode, 'PANNE', e.message.split('\n').slice(0, 2).join(' ')) }
say(mode, 'console', log.length ? [...new Set(log)].slice(0, 5) : 'rien')
await browser.close(); await stop()
