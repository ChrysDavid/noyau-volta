// Hors ligne, navigateur fermé puis relancé : scores, progression et décors. node tests/e2e/scripts/relance.mjs <profil-installé> <3d|2d>
import { join } from 'node:path'
import { chromium } from '@playwright/test'
import { ARGS, CAPTURES, NOGL, URL_APP, duel, ready, saved, say } from './lib.mjs'

const [profile, mode] = process.argv.slice(2)
if (await fetch(URL_APP).then(() => true, () => false)) throw new Error('un serveur répond encore sur 4173')
const log = []
const open = async () => {
  const context = await chromium.launchPersistentContext(profile, { channel: 'chromium', args: mode === '2d' ? NOGL : ARGS, viewport: { width: 1280, height: 720 } })
  await context.setOffline(true)
  const page = context.pages()[0]
  page.on('pageerror', (e) => log.push(e.message)); page.on('console', (m) => m.type() === 'error' && log.push(m.text().slice(0, 150)))
  await page.goto(URL_APP); await ready(page)
  return { context, page }
}
const data = async (page) => { const s = await saved(page); return `progression ${s.progress.cleared} | scores ${s.scores.length} [${s.scores.map((x) => x.alias || '-').join(',')}]` }

let { context, page } = await open()
say(mode, 'avant :', await data(page))
for (const [i, a] of ['vonkoro', 'bassam', 'ebrie'].entries()) {
  await duel(page, i); await page.waitForTimeout(3500); await page.screenshot({ path: join(CAPTURES, `v2-${mode}-horsligne-${a}.png`) })
  const end = page.locator('.layer.end'); const t0 = Date.now()
  while (!(await end.isVisible()) && Date.now() - t0 < 90_000) { await page.keyboard.down('KeyA'); await page.waitForTimeout(1300); await page.keyboard.up('KeyA'); await page.waitForTimeout(280) }
  await page.waitForTimeout(900)
  if (i === 0) { await end.getByRole('button', { name: /Signer/ }).click(); await page.locator('#alias').fill('Relance'); await page.locator('#alias').press('Enter'); await page.keyboard.press('Escape') }
  await end.locator('.btn').last().click(); await page.locator('.home').waitFor(); await ready(page)
}
say(mode, 'après trois duels :', await data(page))
await context.close()
;({ context, page } = await open())
say(mode, 'après fermeture et relance :', await data(page))
await page.locator('.home nav .btn >> text=Scores').click(); await page.waitForTimeout(600); await page.screenshot({ path: join(CAPTURES, `v2-${mode}-horsligne-scores.png`) })
say('erreurs :', log.length ? [...new Set(log)].slice(0, 5) : 'aucune')
await context.close()
