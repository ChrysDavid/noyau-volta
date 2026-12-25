// PWA sur build réel : node tests/e2e/scripts/pwa.mjs <dist-v1> <dist-v2> <profil-vide>
import { readdirSync, rmSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { chromium } from '@playwright/test'
import { ARGS, CAPTURES, URL_APP, clock, duel, finish, quit, ready, save, saved, say, seed, serve, watch } from './lib.mjs'

const [v1, v2, profile] = process.argv.slice(2)
const tail = process.env.FIN === '1'
if (!tail) rmSync(profile, { recursive: true, force: true })
const log = []
const flush = (t) => { say(`-- console/réseau (${t}) :`, log.length ? '\n' + [...new Set(log)].slice(0, 25).join('\n') : 'rien'); log.length = 0 }
const open = async () => {
  const context = await chromium.launchPersistentContext(profile, { channel: 'chromium', args: ARGS, viewport: { width: 1280, height: 720 }, locale: 'fr-FR' })
  await seed(context, save({ progress: { cleared: 6 } }))
  const page = context.pages()[0]
  watch(page, log)
  return { context, page }
}
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]))
const cacheUrls = (page) => page.evaluate(async () => {
  const out = []
  for (const n of await caches.keys()) for (const r of await (await caches.open(n)).keys()) out.push(r.url.replace(/[?&]__WB_REVISION__=[^&]+/, ''))
  return out
})
const script = (page) => page.evaluate(() => document.querySelector('script[type=module]').getAttribute('src'))

let stop = await serve(tail ? v2 : v1)
let { context, page } = await open()
if (!tail) {
await page.goto(URL_APP); await ready(page)
await page.evaluate(() => navigator.serviceWorker.ready)
await page.waitForTimeout(1500)
const sw = await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return { active: r.active?.state, controller: !!navigator.serviceWorker.controller } })
const cached = (await cacheUrls(page)).map((u) => u.replace(URL_APP, ''))
const list = await page.evaluate(() => fetch('precache-manifest.json').then((r) => r.json()))
const files = walk(v1).map((f) => relative(v1, f).replaceAll('\\', '/'))
say('SW', JSON.stringify(sw), '| liste', list.urls.length, '| cache', cached.length)
say('Dans la liste, absents du cache :', list.urls.filter((u) => !cached.includes(u)))
say('Fichiers du build absents du cache :', files.filter((u) => !cached.includes(u)))
flush('première visite')

// Hors ligne réel : réseau coupé ET serveur arrêté, navigateur relancé sur le même profil
await context.close(); await stop()
;({ context, page } = await open())
await context.setOffline(true)
await page.goto(URL_APP); await ready(page)
say('Accueil hors ligne ok, serveur joignable :', await fetch(URL_APP).then(() => true, () => false))
await page.screenshot({ path: join(CAPTURES, 'pwa-hors-ligne-accueil.png') })
for (const i of [0, 1, 2]) {
  await duel(page, i); await page.waitForTimeout(3500)
  say('Arène', i, 'chrono', await clock(page))
  await page.screenshot({ path: join(CAPTURES, `pwa-hors-ligne-arene-${i}.png`) })
  await quit(page)
}
await duel(page, 0)
say('DUEL', await finish(page))
await page.locator('.layer.end .btn').last().click(); await page.locator('.home').waitFor(); await ready(page)
await page.getByRole('button', { name: /^Jouer/ }).click(); await page.locator('.hud').waitFor()
say('SOLO', await finish(page, 200_000))
say('Progression après solo', (await saved(page)).progress.cleared)
flush('hors ligne')
await context.close()

// Mise à jour : même origine, nouveau build
stop = await serve(v2)
;({ context, page } = await open())
await page.goto(URL_APP); await ready(page)
const before = await script(page)
await duel(page, 0); await page.waitForTimeout(3000)
await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update())
await page.waitForTimeout(4000)
const mid = await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return { waiting: !!r.waiting, active: r.active?.state } })
say('Pendant le match :', JSON.stringify(mid), '| script inchangé', before === (await script(page)), '| hud', await page.locator('.hud').count())
say('Indication de mise à jour dans la page :', await page.getByText(/mise à jour|nouvelle version|actualiser/i).count())
await quit(page)
await page.reload(); await ready(page)
say('Après rechargement simple : nouvelle version', before !== (await script(page)), '| waiting', await page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration()).waiting))
await context.close()
;({ context, page } = await open())
await page.goto(URL_APP); await ready(page)
say('Après fermeture et réouverture : nouvelle version', before !== (await script(page)), '| progression', (await saved(page)).progress.cleared)
flush('mise à jour')

} else { await page.goto(URL_APP); await ready(page); await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForTimeout(3000) }

// Un seul fichier manquant dans le cache (le décor de l'arène d'accueil), hors ligne
await page.evaluate(async () => { for (const n of await caches.keys()) { const c = await caches.open(n); for (const r of await c.keys()) if (/arena_ebrie/.test(r.url)) await c.delete(r) } })
await context.close(); await stop()
;({ context, page } = await open())
await context.setOffline(true)
await page.goto(URL_APP)
await page.waitForTimeout(15_000)
say('Fichier manquant, après 15 s : voile levé', await page.locator('.cover.gone').count(), '| texte', (await page.locator('.nv').innerText()).replace(/\n+/g, ' | ').slice(0, 200))
await page.screenshot({ path: join(CAPTURES, 'pwa-fichier-manquant.png') })
flush('fichier manquant')

// Cache entièrement vidé, hors ligne
await page.evaluate(async () => { for (const n of await caches.keys()) await caches.delete(n) })
const r = await page.reload().then((x) => 'statut ' + x?.status(), (e) => e.message.split('\n')[0])
await page.waitForTimeout(1500)
say('Cache vidé :', r, '| écran', (await page.locator('body').innerText().catch(() => '')).replace(/\n+/g, ' | ').slice(0, 200))
await page.screenshot({ path: join(CAPTURES, 'pwa-cache-vide.png') })
flush('cache vidé')
await context.close()
