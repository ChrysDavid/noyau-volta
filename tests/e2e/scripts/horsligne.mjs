// Hors ligne serveur arrêté et mise à jour : node tests/e2e/scripts/horsligne.mjs <v1> <v2> <profil> <3d|2d>
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from '@playwright/test'
import { ARGS, CAPTURES, NOGL, URL_APP, clock, duel, quit, ready, save, saved, say, seed, serve, watch } from './lib.mjs'

const [v1, v2, profile, mode] = process.argv.slice(2)
rmSync(profile, { recursive: true, force: true })
const log = []
const flush = (t) => { say(`-- console/réseau (${t}) :`, log.length ? [...new Set(log)].slice(0, 8) : 'rien'); log.length = 0 }
const shot = (page, n) => page.screenshot({ path: join(CAPTURES, `v3-${mode}-${n}.png`) })
const open = async () => {
  const context = await chromium.launchPersistentContext(profile, { channel: 'chromium', args: mode === '2d' ? NOGL : ARGS, viewport: { width: 1280, height: 720 }, locale: 'fr-FR' })
  await seed(context, save({ progress: { cleared: 9 } }))
  const page = context.pages()[0]
  watch(page, log)
  return { context, page }
}
const script = (page) => page.evaluate(() => document.querySelector('script[type=module]').getAttribute('src'))
const win = async (page) => {
  const end = page.locator('.layer.end'); const t0 = Date.now()
  while (!(await end.isVisible()) && Date.now() - t0 < 90_000) { await page.keyboard.down('KeyA'); await page.waitForTimeout(1300); await page.keyboard.up('KeyA'); await page.waitForTimeout(280) }
  return (await end.innerText()).replace(/\n+/g, ' | ').slice(0, 40)
}

let stop = await serve(v1)
let { context, page } = await open()
try {
  await page.goto(URL_APP); await ready(page)
  await page.locator('.chip').waitFor({ timeout: 30_000 })
  say('Accueil :', await page.locator('.chip').innerText())
  await page.getByRole('button', { name: 'Réglages' }).click(); await page.locator('.sheet h3').scrollIntoViewIfNeeded()
  say('Panneau :', (await page.locator('.sheet section[aria-labelledby=off-title]').innerText()).replace(/\n+/g, ' | '))
  await shot(page, 'panneau-hors-ligne')
  // Réglages audio, un score et la progression à retrouver après la relance
  await page.locator('.sheet input[type=range]').first().fill(await page.locator('.sheet input[type=range]').first().evaluate((e) => String(Number(e.max) * 0.3)))
  await page.keyboard.press('Escape')
  await duel(page, 0); await page.waitForTimeout(3500); await win(page)
  await page.locator('.layer.end .btn').last().click(); await page.locator('.home').waitFor(); await ready(page)
  const kept = async () => { const d = await saved(page); return JSON.stringify([d.settings.effects, d.settings.ambience, d.progress.cleared, d.scores.length, d.scores[0]?.points]) }
  say('Avant coupure [effets, ambiance, défis, scores, points]', await kept())
  flush('première visite')

  await context.close(); await stop()
  ;({ context, page } = await open())
  await context.setOffline(true)
  await page.goto(URL_APP); await ready(page)
  say('Hors ligne, serveur joignable :', await fetch(URL_APP).then(() => true, () => false), '| 2D', await page.locator('canvas[data-rendu]').count())
  for (const i of [0, 1, 2]) {
    await duel(page, i); await page.waitForTimeout(3500)
    say('arène', i, 'chrono', await clock(page), '|', await win(page), '| 2D', await page.locator('canvas[data-rendu]').count())
    await page.locator('.layer.end .btn').last().click(); await page.locator('.home').waitFor(); await ready(page)
  }
  // Solo, stand, tutoriel hors ligne
  await page.locator('.home .main').click(); await page.locator('.hud').waitFor(); await ready(page); await page.waitForTimeout(3500); say('solo : chrono', await clock(page)); await quit(page)
  await page.getByRole('button', { name: /Tutoriel|Apprendre|jouer en/i }).first().click().catch(() => say('bouton tutoriel introuvable')); await page.waitForTimeout(1500); say('tutoriel : écran', await page.locator('.lesson').count())
  await page.goto(URL_APP + '?render=2d'); await ready(page); say('adresse ?render=2d hors ligne : 2D', await page.locator('canvas[data-rendu]').count())
  await page.goto(URL_APP + '#stand'); await page.reload(); await ready(page); say('adresse #stand hors ligne : stand', await page.locator('.home .low.stand').count())
  await page.goto(URL_APP); await ready(page)
  const d = await saved(page)
  say('Après relance hors ligne [effets, ambiance, défis, scores, points]', JSON.stringify([d.settings.effects, d.settings.ambience, d.progress.cleared, d.scores.length, d.scores[0]?.points]))
  flush('hors ligne')
  await context.close()

  stop = await serve(v2)
  ;({ context, page } = await open())
  await page.goto(URL_APP); await ready(page)
  const before = await script(page)
  await duel(page, 0); await page.waitForTimeout(3000)
  await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update())
  await page.waitForTimeout(5000)
  say('Pendant le match : en attente', await page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration()).waiting), '| script inchangé', before === (await script(page)), '| bouton visible', await page.getByRole('button', { name: /Mettre à jour/ }).count())
  await page.keyboard.press('Escape'); await page.locator('.layer .btn').nth(2).click(); await page.locator('.sheet h3').scrollIntoViewIfNeeded()
  const apply = page.locator('.sheet section[aria-labelledby=off-title] .state').last()
  say('Réglages depuis la pause :', (await apply.innerText()).replace(/\n+/g, ' | '), '| bouton désactivé', await apply.locator('button').isDisabled().catch(() => 'pas de bouton'))
  await shot(page, 'maj-en-match')
  await page.keyboard.press('Escape'); await page.locator('.layer .btn').last().click(); await page.locator('.home').waitFor(); await ready(page)
  await page.waitForTimeout(800); await shot(page, 'maj-accueil')
  say('Accueil : bouton « Mettre à jour »', await page.locator('.notes .btn').innerText().then((t) => t.replace(/\n+/g, ' | '), () => 'absent'), '| script toujours ancien', before === (await script(page)))
  await Promise.all([page.waitForEvent('load', { timeout: 15_000 }), page.locator('.notes .btn').click()])
  await ready(page)
  say('Après clic : nouvelle version', before !== (await script(page)), '| progression', (await saved(page)).progress.cleared)
  await duel(page, 2); await page.waitForTimeout(3500); say('match après mise à jour : chrono', await clock(page))
  flush('mise à jour')
} catch (e) { say('PANNE', e.message.split('\n').slice(0, 3).join(' ')); await shot(page, 'panne'); flush('panne') }
await context.close(); await stop()
