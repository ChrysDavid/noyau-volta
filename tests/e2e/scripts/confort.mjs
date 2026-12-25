// Mouvement réduit et menus au clavier : node tests/e2e/scripts/confort.mjs <dist> <3d|2d>
import { join } from 'node:path'
import { CAPTURES, URL_APP, duel, launch, ready, save, saved, say, seed, serve, watch } from './lib.mjs'

const [dist, mode, only = ''] = process.argv.slice(2)
const stop = await serve(dist)
const browser = await launch(mode)
const log = []
const shot = (page, n) => page.screenshot({ path: join(CAPTURES, `v3-${mode}-${n}.png`) })
const run = async (name, fn) => { try { await fn() } catch (e) { say(name, 'PANNE', e.message.split('\n').slice(0, 2).join(' ')) } }

await run('mouvement réduit', async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' })
  // Sans réglage enregistré pour le mouvement : la préférence du système doit s'appliquer
  await seed(context, save({ progress: { introSeen: false, helpSeen: false } }))
  const page = await context.newPage(); watch(page, log)
  await page.goto(URL_APP); await ready(page)
  say('calm', await page.locator('.nv.calm').count())
  await page.locator('.home .main').click(); await page.locator('.film').waitFor(); await page.waitForTimeout(2500); await shot(page, 'calme-intro')
  await page.locator('.lesson').waitFor({ timeout: 20_000 }); say('intro jouée jusqu’au tutoriel')
  await page.locator('.lesson .skip').click(); await page.locator('.clock').waitFor()
  await page.waitForTimeout(3500); await shot(page, 'calme-match')
  const end = page.locator('.layer.end'); const t0 = Date.now()
  while (!(await end.isVisible()) && Date.now() - t0 < 90_000) await page.waitForTimeout(1000)
  await page.waitForTimeout(900); await shot(page, 'calme-resultat')
  say('résultat affiché', await end.count(), '| animations infinies en cours :', await page.evaluate(() => document.getAnimations().filter((a) => a.effect.getTiming().iterations === Infinity && a.playState === 'running').map((a) => a.animationName)))
  await context.close()
})

// Caméra de victoire, avec et sans mouvement réduit : mêmes instants après la dernière manche
for (const motion of ['reduce', 'no-preference']) {
  await run('victoire ' + motion, async () => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, reducedMotion: motion })
    await seed(context, save())
    const page = await context.newPage(); watch(page, log)
    await page.goto(URL_APP); await ready(page)
    say(motion, 'calm', await page.locator('.nv.calm').count())
    await duel(page, 0); await page.waitForTimeout(1200); await shot(page, `${motion}-depart`)
    const won = () => page.locator('.side.earth .pips i.won').count()
    const t0 = Date.now()
    while ((await won()) < 2 && Date.now() - t0 < 90_000) { await page.keyboard.down('KeyA'); await page.waitForTimeout(1200); await page.keyboard.up('KeyA'); for (let i = 0; i < 8 && (await won()) < 2; i++) await page.waitForTimeout(40) }
    for (const [n, wait] of [['a', 250], ['b', 900], ['c', 2200]]) { await page.waitForTimeout(wait); await shot(page, `${motion}-victoire-${n}`) }
    say(motion, 'résultat', await page.locator('.layer.end').count(), '| boucles :', await page.evaluate(() => document.getAnimations().filter((a) => a.effect.getTiming().iterations === Infinity && a.playState === 'running').map((a) => a.animationName)))
    await context.close()
  })
}

if (only !== 'mouvement') await run('clavier', async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  await seed(context, save({ progress: { cleared: 4 } }))
  const page = await context.newPage(); watch(page, log)
  await page.goto(URL_APP); await ready(page)
  const who = () => page.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return 'body'; const s = getComputedStyle(e.matches('input') ? e.nextElementSibling ?? e : e); return (e.getAttribute('aria-label') || e.innerText || e.type || e.tagName).split('\n')[0].slice(0, 18) + (s.outlineStyle === 'none' && !e.matches('input[type=range], .sw') ? ' [SANS CONTOUR]' : '') })
  const tour = async () => { const seen = []; for (let i = 0; i < 40; i++) { await page.keyboard.press('Tab'); const w = await who(); if (seen.includes(w) && i > 2 && w === seen[0]) break; seen.push(w) } return seen }
  say('Accueil, Tab :', (await tour()).join(' > '))
  for (const name of ['À deux', 'Parcours', 'Réglages', 'Tableau|Classement|Scores', 'Crédits']) {
    const b = page.locator('.home button').filter({ hasText: new RegExp(name) }).first()
    if (!(await b.count())) { say(name, 'bouton absent'); continue }
    await b.focus(); const from = await who(); await page.keyboard.press('Enter'); await page.locator('.sheet').waitFor()
    let out = 0
    for (let i = 0; i < 30; i++) { await page.keyboard.press(i % 7 === 6 ? 'Shift+Tab' : 'Tab'); if (!(await page.evaluate(() => !!document.activeElement.closest('.sheet')))) out++ }
    await page.keyboard.press('Escape'); await page.waitForTimeout(250)
    say(name, ': sorties du panneau avec Tab', out, '| Échap ferme', (await page.locator('.sheet').count()) === 0, '| focus', from, '->', await who())
  }
  // Mode stand au clavier, match : pause, réglages, retour
  await page.locator('.home button').filter({ hasText: 'Mode stand' }).focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(500)
  say('Stand, Tab :', (await tour()).join(' > '))
  await page.locator('.home button').filter({ hasText: /Quitter/ }).focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(500)
  await duel(page, 0); await page.waitForTimeout(3000)
  await page.keyboard.press('Escape'); await page.waitForTimeout(800)
  const inPause = []
  for (let i = 0; i < 8; i++) { await page.keyboard.press('Tab'); inPause.push(await who()) }
  say('Pause, Tab :', inPause.join(' > '))
  await page.locator('.layer .btn').nth(2).focus(); await page.keyboard.press('Enter'); await page.locator('.sheet').waitFor()
  await page.keyboard.press('Escape'); await page.waitForTimeout(300)
  say('Réglages depuis la pause, Échap : panneau', await page.locator('.sheet').count(), '| pause', await page.locator('.layer').count(), '| focus', await who())
  await page.keyboard.press('Escape'); await page.waitForTimeout(400)
  say('  second Échap : pause', await page.locator('.layer').count())
  await context.close()
})
say(log.length ? [...new Set(log)].slice(0, 8) : 'console sans erreur')
await browser.close(); await stop()
