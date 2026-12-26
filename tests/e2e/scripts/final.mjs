// Contrôle final : node tests/e2e/scripts/final.mjs <adresse> <nom> [webgl,2d,tactile,horsligne]
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, devices } from '@playwright/test'
import { ARGS, NOGL, ROOT, duel, finish, ready, save, saved, seed } from './lib.mjs'

const [url, nom, choix = 'webgl,2d,tactile,horsligne'] = process.argv.slice(2)
const dir = join(ROOT, 'docs/reports/captures-final')
mkdirSync(dir, { recursive: true })
const shot = (page, n) => page.screenshot({ path: join(dir, `${nom}-${n}.jpg`), type: 'jpeg', quality: 82 })
const watch = (page) => {
  const log = []
  page.on('pageerror', (e) => log.push('EXCEPTION ' + e.message))
  page.on('console', (m) => m.type() === 'error' && log.push(m.text().slice(0, 160)))
  page.on('request', (r) => /^https?:/.test(r.url()) && !r.url().startsWith(url) && log.push('DISTANT ' + r.url()))
  return log
}
/** Ce qui dessine vraiment : contexte du canvas visible, carte graphique, images par seconde. */
const rendu = (page) => page.evaluate(async () => {
  const c = [...document.querySelectorAll('canvas')].find((e) => getComputedStyle(e).display !== 'none')
  const gl = c.dataset.rendu ? null : c.getContext('webgl2')
  const info = gl?.getExtension('WEBGL_debug_renderer_info')
  const n = await new Promise((ok) => { let k = 0; const t0 = performance.now(); const f = (t) => (k++, t - t0 < 3000 ? requestAnimationFrame(f) : ok(Math.round((k * 1000) / (t - t0)))); requestAnimationFrame(f) })
  return { contexte: gl ? 'WebGL2' : c.getContext('2d') ? 'Canvas 2D' : 'aucun', carte: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL).slice(0, 70) : null, perdu: gl?.isContextLost() ?? null, taille: `${c.width}x${c.height}`, ips: n }
})
const playing = (page) => page.waitForFunction(() => { const t = document.querySelector('.clock')?.textContent?.trim(); return t && t !== '25' }, null, { timeout: 20_000 })
const dit = (test, o) => console.log(JSON.stringify({ test, ...o }))
const data = save({ settings: { quality: 'auto' }, progress: { cleared: 6 } })

const essais = {
  async webgl() {
    const b = await chromium.launch({ channel: 'chromium', args: ARGS }), p = await b.newPage({ viewport: { width: 1280, height: 720 }, locale: 'fr-FR' })
    const log = watch(p)
    await seed(p, data); await p.goto(url); await ready(p)
    const menu = await rendu(p); await shot(p, 'webgl2-accueil')
    const jeu = []
    for (const a of [0, 1, 2]) {
      await duel(p, a); await playing(p); jeu.push(await rendu(p)); await shot(p, `webgl2-arene${a + 1}`)
      if (a < 2) { await p.keyboard.press('Escape'); await p.locator('.layer .btn').last().click(); await p.locator('.home').waitFor(); await ready(p) }
    }
    const fin = await finish(p); await shot(p, 'webgl2-resultat')
    dit('3D WebGL2', { menu, jeu: jeu.map((j) => `${j.contexte} ${j.ips} ips`), fin: fin.slice(0, 70), erreurs: log }); await b.close()
  },
  async '2d'() {
    // Navigateur capable de 3D : c'est bien l'adresse qui force la 2D
    const b = await chromium.launch({ channel: 'chromium', args: ARGS }), p = await b.newPage({ viewport: { width: 1280, height: 720 }, locale: 'fr-FR' })
    const log = watch(p)
    await seed(p, data); await p.goto(url + '?render=2d'); await ready(p)
    await p.locator('.home .main').click(); await p.locator('.hud').waitFor(); await ready(p); await playing(p)
    const r = await rendu(p); await shot(p, '2d-solo')
    const fin = await finish(p); await shot(p, '2d-resultat')
    dit('2D par ?render=2d, solo', { r, fin: fin.slice(0, 70), erreurs: log }); await b.close()
    const b2 = await chromium.launch({ channel: 'chromium', args: NOGL }), q = await b2.newPage({ viewport: { width: 1280, height: 720 }, locale: 'fr-FR' })
    const log2 = watch(q)
    await seed(q, data); await q.goto(url); await ready(q); await duel(q, 0); await playing(q)
    dit('2D automatique sans WebGL', { r: await rendu(q), erreurs: log2 }); await b2.close()
  },
  async tactile() {
    const b = await chromium.launch({ channel: 'chromium', args: ARGS })
    for (const profil of ['Pixel 7 landscape', 'Pixel 7']) {
      const c = await b.newContext({ ...devices[profil], locale: 'fr-FR' }), p = await c.newPage()
      const log = watch(p)
      await seed(p, data); await p.goto(url); await ready(p)
      // Tenu debout, le jeu demande de tourner le téléphone ; une fois tourné, on joue
      const tourner = p.getByText('Tourne ton téléphone'), debout = await tourner.isVisible()
      if (debout) { await shot(p, 'pixel-7-debout'); await p.setViewportSize(devices['Pixel 7 landscape'].viewport); await tourner.waitFor({ state: 'hidden' }) }
      const cdp = await c.newCDPSession(p), doigts = new Map()
      const toucher = async (id, sel) => { const k = await p.locator(sel).boundingBox(); doigts.set(id, { id, x: k.x + k.width / 2, y: k.y + k.height / 2 }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [...doigts.values()] }) }
      const lever = async (id) => { const d = doigts.get(id); doigts.delete(id); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [d] }) }
      const etat = () => p.evaluate(() => ['l', 'r'].map((s) => document.querySelector(`.pad.${s} .charge`)?.dataset.state ?? ''))
      await p.getByRole('button', { name: /À deux/ }).tap(); await p.locator('.sheet li .btn').first().tap(); await p.locator('.hud').waitFor(); await ready(p); await playing(p)
      await toucher(1, '.pad.l .charge'); await toucher(2, '.pad.r .charge'); await p.waitForTimeout(400)
      const ensemble = await etat(); await shot(p, `${profil.replace(/ /g, '-').toLowerCase()}-deux-charges`)
      await lever(2); await p.waitForTimeout(150); const unSeul = await etat()
      await toucher(3, '.pad.l .parry'); await p.waitForTimeout(100); const feinte = await etat(); await lever(3); await lever(1)
      // Match entier au doigt : le joueur de gauche charge pendant que l'autre charge et lâche trop court
      const fin = p.locator('.layer.end'), t0 = Date.now()
      while (!(await fin.isVisible()) && Date.now() - t0 < 100_000) {
        await toucher(1, '.pad.l .charge').catch(() => {}); await toucher(2, '.pad.r .charge').catch(() => {})
        await p.waitForTimeout(120); if (doigts.has(2)) await lever(2); await p.waitForTimeout(1100); if (doigts.has(1)) await lever(1); await p.waitForTimeout(260)
      }
      const texte = (await fin.innerText()).replace(/\n+/g, ' | ').slice(0, 70); await shot(p, `${profil.replace(/ /g, '-').toLowerCase()}-resultat`)
      dit(`tactile simulé ${profil}`, { debout, ensemble, unSeul, feinte, fin: texte, erreurs: log }); await c.close()
    }
    await b.close()
  },
  async horsligne() {
    const profil = mkdtempSync(join(tmpdir(), 'volta-'))
    const ouvrir = async () => { const c = await chromium.launchPersistentContext(profil, { channel: 'chromium', args: ARGS, viewport: { width: 1280, height: 720 }, locale: 'fr-FR' }); await seed(c, data); return { c, p: c.pages()[0] } }
    let { c, p } = await ouvrir()
    await p.goto(url); await ready(p); await p.locator('.chip').waitFor({ timeout: 60_000 })
    const pret = (await p.locator('.chip').innerText()).trim(), cache = await p.evaluate(async () => { let n = 0; for (const k of await caches.keys()) n += (await (await caches.open(k)).keys()).length; return n })
    await shot(p, 'horsligne-1-cache-pret')
    await c.setOffline(true); await p.close(); await c.close()
    ;({ c, p } = await ouvrir())
    const log = watch(p), manquants = []
    c.on('requestfailed', (r) => !r.url().includes('nexiste-pas') && !r.serviceWorker() && manquants.push(r.url().split('/').pop()))
    await c.setOffline(true)
    const reseau = await p.evaluate(() => navigator.onLine)
    await p.goto(url); await ready(p)
    const coupe = await p.evaluate((u) => fetch(u + 'nexiste-pas-' + Date.now()).then((r) => 'réponse ' + r.status, () => 'réseau coupé'), url)
    await shot(p, 'horsligne-2-relance')
    await p.locator('.home .main').click(); await p.locator('.hud').waitFor(); await ready(p); await playing(p)
    const r = await rendu(p); await shot(p, 'horsligne-3-match')
    const fin = await finish(p); await shot(p, 'horsligne-4-resultat')
    const s = await saved(p)
    dit('hors ligne réel, solo', { pret, cache, enLigne: reseau, coupe, r: r.contexte, fin: fin.slice(0, 70), scores: s.scores.length, manquants, erreurs: log })
    await c.close(); rmSync(profil, { recursive: true, force: true })
  },
}
for (const k of choix.split(',')) await essais[k]().catch((e) => dit(k, { PANNE: e.message.split('\n').slice(0, 3).join(' ') }))
