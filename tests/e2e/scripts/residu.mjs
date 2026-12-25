// États résiduels au redémarrage et réglages audio gardés : node tests/e2e/scripts/residu.mjs <dist> <3d|2d>
import { join } from 'node:path'
import { CAPTURES, URL_APP, duel, launch, quit, ready, save, saved, say, seed, serve, watch } from './lib.mjs'

const [dist, mode] = process.argv.slice(2)
const stop = await serve(dist)
const browser = await launch(mode)
const log = []
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } })
await seed(context, save({ progress: { cleared: 9 } }))
const page = await context.newPage(); watch(page, log)
const hud = () => page.evaluate(() => ({
  chrono: document.querySelector('.clock')?.textContent,
  manches: document.querySelectorAll('.pips i.won').length,
  charge: [...document.querySelectorAll('.pad .charge')].map((e) => `${e.dataset.state || '-'}/${+e.style.getPropertyValue('--p') || 0}`).join(' '),
  parade: [...document.querySelectorAll('.pad .parry')].map((e) => `${e.dataset.state || '-'}/${+e.style.getPropertyValue('--e') || 0}`).join(' '),
  mots: [...document.querySelectorAll('.word')].filter((e) => +getComputedStyle(e).opacity > 0.05).map((e) => e.textContent),
}))
/** Charge longue des deux côtés puis relâche d'un seul : un écho en vol, une charge en cours. */
const mess = async () => {
  await page.keyboard.down('KeyA'); await page.waitForTimeout(1800); await page.keyboard.up('KeyA')
  await page.keyboard.down('KeyK'); await page.waitForTimeout(600)
}
const after = async (label) => {
  await page.waitForTimeout(400); await page.keyboard.up('KeyK')
  say(mode, label, JSON.stringify(await hud()))
  await page.screenshot({ path: join(CAPTURES, `v3-${mode}-residu-${label.replace(/\W+/g, '-')}.png`) })
  await page.waitForTimeout(3200)
  say(mode, '  après le compte à rebours', JSON.stringify(await hud()))
}
try {
  await page.goto(URL_APP); await ready(page)
  await duel(page); await page.waitForTimeout(3200)
  await mess(); say(mode, 'avant', JSON.stringify(await hud()))
  await page.keyboard.press('Escape'); await page.waitForTimeout(400)
  await page.locator('.layer .btn').nth(1).click(); await after('Recommencer')
  await mess(); await quit(page); await duel(page); await after('quitter puis nouveau duel')
  await mess(); await quit(page); await page.screenshot({ path: join(CAPTURES, `v3-${mode}-residu-accueil.png`) }); await duel(page, 1); await after('autre arène')
  await quit(page)
  // Réglages audio
  await page.locator('.home nav .btn >> text=Réglages').click()
  await page.locator('input[type=range]').first().fill('0.35'); await page.locator('input[type=range]').nth(1).fill('0')
  await page.locator('.sw').first().click()
  await page.reload(); await ready(page)
  await page.locator('.home nav .btn >> text=Réglages').click()
  const s = (await saved(page)).settings
  say(mode, 'audio après rechargement : sauvegarde', s.effects, s.ambience, s.muted, '| écran', await page.locator('input[type=range]').first().inputValue(), await page.locator('input[type=range]').nth(1).inputValue(), await page.locator('.sw').first().isChecked())
} catch (e) { say(mode, 'PANNE', e.message.split('\n')[0]) }
say(log.length ? [...new Set(log)].slice(0, 5) : 'console sans erreur')
await browser.close(); await stop()
