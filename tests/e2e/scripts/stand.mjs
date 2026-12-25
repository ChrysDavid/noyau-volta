// Mode stand, trois personnes de suite : node tests/e2e/scripts/stand.mjs <dist>
import { join } from 'node:path'
import { CAPTURES, URL_APP, fast, launch, ready, save, saved, say, seed, serve, watch } from './lib.mjs'

const [dist] = process.argv.slice(2)
const stop = await serve(dist)
const browser = await launch()
const log = []
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } })
await seed(context, save({ progress: { cleared: 2 } }))
const page = await context.newPage()
watch(page, log)
const shot = (n) => page.screenshot({ path: join(CAPTURES, `v3-stand-${n}.png`) })
const scores = async () => (await saved(page)).scores.map((s) => `${s.alias || '(sans nom)'}:${s.points}:${s.mode}`)
const end = page.locator('.layer.end')
const win = async () => {
  const t0 = Date.now()
  while (!(await end.isVisible()) && Date.now() - t0 < 90_000) { await page.keyboard.down('KeyA'); await page.waitForTimeout(1300); await page.keyboard.up('KeyA'); await page.waitForTimeout(280) }
  await page.waitForTimeout(800)
}
const home = () => page.locator('.home .low.stand')
const waitHome = async () => { const t0 = Date.now(); await home().waitFor({ timeout: 40_000 }); await ready(page); return ((Date.now() - t0) / 1000).toFixed(1) }
const duelBooth = async () => { await page.locator('.home .btn.big').click(); await page.locator('.hud').waitFor(); await ready(page) }

try {
  await page.goto(URL_APP); await ready(page)
  await page.getByRole('button', { name: 'Mode stand' }).click()
  await page.waitForTimeout(800); await shot('accueil')

  // 1 : signe puis s'en va
  await duelBooth(); await win(); await shot('resultat')
  const t1 = Date.now()
  await end.getByRole('button', { name: /Signer/ }).click(); await page.locator('#alias').fill('Awa'); await shot('signature'); await page.locator('#alias').press('Enter')
  say('P1 signé, classement', await scores())
  await page.keyboard.press('Escape')
  await page.waitForTimeout(12_000); say('P1 compte à rebours affiché :', await page.locator('.back').innerText().catch(() => '-')); await shot('retour')
  say('P1 retour seul', await waitHome(), 's après +12 s | total', ((Date.now() - t1) / 1000).toFixed(1), 's |', await scores())

  // 2 : ne signe pas
  await duelBooth(); await win()
  const t2 = Date.now()
  say('P2 résultat, classement avant retour', await scores())
  await waitHome(); say('P2 retour seul en', ((Date.now() - t2) / 1000).toFixed(1), 's |', await scores())
  await shot('podium')

  // 3 : ouvre la signature et ne fait rien
  await duelBooth(); await win()
  await end.getByRole('button', { name: /Signer/ }).click()
  say('P3 champ au stand :', JSON.stringify(await page.locator('#alias').inputValue()))
  const t3 = Date.now()
  await waitHome(); say('P3 retour seul (panneau ouvert) en', ((Date.now() - t3) / 1000).toFixed(1), 's | panneau', await page.locator('.sheet').count(), '|', await scores())
  const t0d = Date.now()
  const shown = await page.locator('.show').waitFor({ timeout: 45_000 }).then(() => true, () => false)
  say('Démonstration :', shown, 'après', ((Date.now() - t0d) / 1000).toFixed(1), 's'); await shot('demo')
  await page.keyboard.press('ShiftLeft'); await page.waitForTimeout(600)
  say('  une touche l’arrête :', (await page.locator('.show').count()) === 0)

  // Solo : une victoire monte le niveau, le retour le remet à 1 ; rechargement sur le résultat
  await page.locator('.home .main').click(); await page.locator('.hud').waitFor(); await ready(page)
  say('Solo stand : adversaire', await page.locator('.side.sea small').innerText())
  await fast(context, 1)
  let n = 0
  while (!(await end.isVisible())) {
    await page.keyboard.down('KeyA'); await page.waitForTimeout(n++ % 3 === 1 ? 1750 : 1150); await page.keyboard.up('KeyA'); await page.waitForTimeout(400)
    const e = await page.locator('.pad.l .parry').evaluate((el) => (el.dataset.state === 'threat' ? Number(el.style.getPropertyValue('--e')) : 0)).catch(() => 0)
    if (e > 0) { await page.waitForTimeout(Math.max(0, e * 1500 - 170)); await page.keyboard.press('KeyS') }
  }
  await page.waitForTimeout(800)
  const txt = (await end.innerText()).replace(/\n+/g, ' | ')
  say('Résultat solo :', txt.slice(0, 120))
  await page.locator('.layer .btn.main').click(); await end.waitFor({ state: 'hidden' }); await ready(page)
  say('Joueur suivant sans attendre : adversaire', await page.locator('.side.sea small').innerText(), '| classement', await scores())
  await page.keyboard.press('Escape'); await page.locator('.layer .btn').last().click(); await home().waitFor(); await ready(page)

  await duelBooth(); await win()
  const before = await scores()
  await page.reload(); await ready(page)
  say('Rechargement sur un résultat non signé : avant', before.length, 'après', (await scores()).length, '| encore au stand', await home().count())
  say('Progression solo intacte :', (await saved(page)).progress.cleared)
  // Partie abandonnée
  await duelBooth()
  const t4 = Date.now(); await waitHome(); say('Partie abandonnée : retour en', ((Date.now() - t4) / 1000).toFixed(1), 's')
  // 4 : abandonne en plein match, au milieu d'une charge
  await duelBooth(); await page.waitForTimeout(3500); await page.keyboard.down('KeyA'); await page.waitForTimeout(600); await page.keyboard.up('KeyA')
  const t5 = Date.now(); await waitHome(); say('P4 abandon en plein match : retour en', ((Date.now() - t5) / 1000).toFixed(1), 's | restes', await page.evaluate(() => [...document.querySelectorAll('.hud, .word, .layer')].filter((e) => e.checkVisibility() && (!e.matches('.word') || (e.textContent && e.getAnimations().some((a) => a.playState === 'running')))).map((e) => e.className + ' « ' + e.textContent.trim().slice(0, 30) + ' »')))
  // 5 : ouvre le tutoriel et s'en va
  await page.getByRole('button', { name: 'Tutoriel', exact: true }).click()
  await page.locator('.lesson').waitFor({ timeout: 8000 })
  const t6 = Date.now()
  await waitHome(); say('P5 abandon pendant le tutoriel : retour en', ((Date.now() - t6) / 1000).toFixed(1), 's | tutoriel restant', await page.locator('.lesson').count())
  await duelBooth(); await page.waitForTimeout(3500)
  say('Joueur suivant : manches', await page.locator('.pips i.won').count(), '| chrono', await page.locator('.clock').innerText(), '| tutoriel', await page.locator('.lesson').count())
} catch (e) { say('PANNE', e.message.split('\n').slice(0, 3).join(' ')); await shot('panne') }
say(log.length ? [...new Set(log)].slice(0, 8) : 'console sans erreur')
await browser.close(); await stop()
