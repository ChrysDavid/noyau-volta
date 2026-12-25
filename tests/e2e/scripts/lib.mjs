// Outils communs aux essais longs du QA. Lancés à la main : node tests/e2e/scripts/<nom>.mjs
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { chromium } from '@playwright/test'

export const ROOT = fileURLToPath(new URL('../../../', import.meta.url))
export const CAPTURES = join(ROOT, 'docs/reports/qa-captures')
export const URL_APP = 'http://localhost:4173/'
export const KEY = 'noyau-volta:save:v1'
export const ARGS = ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist']
export const KEYS = { charge: ['KeyA', 'KeyK'], parry: ['KeyS', 'KeyL'] }

/** Serveur vite preview lancé comme enfant direct : on n'arrête que celui-là. */
export async function serve(dir) {
  // Contrôles lancés ensemble : un seul serveur, démarré à part
  if (process.env.QA_SHARED) return async () => {}
  if (await fetch(URL_APP).then(() => true, () => false)) throw new Error('Le port 4173 est déjà pris')
  const child = spawn(process.execPath, [join(ROOT, 'node_modules/vite/bin/vite.js'), 'preview', '--outDir', dir, '--port', '4173', '--strictPort'], { cwd: ROOT, stdio: 'ignore' })
  for (let i = 0; i < 100; i++) {
    if (await fetch(URL_APP).then((r) => r.ok, () => false)) break
    await new Promise((r) => setTimeout(r, 100))
  }
  return () => new Promise((r) => { if (child.exitCode !== null) return r(); child.once('exit', r); child.kill() })
}

export const NOGL = ['--mute-audio', '--disable-gpu', '--disable-software-rasterizer', '--disable-3d-apis']
export const launch = (mode = '3d') => chromium.launch({ channel: 'chromium', args: mode === '2d' ? NOGL : ARGS })
/** Étire les horodatages des images : le jeu va `k` fois plus vite. */
export const fast = (target, k) => target.addInitScript((n) => { const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (cb) => raf((t) => cb(t * n)) }, k)
export const save = (over = {}) => ({ v: 1, settings: { lang: process.env.QA_LANG ?? 'fr', quality: 'low', ...over.settings }, progress: { cleared: 0, introSeen: true, helpSeen: true, ...over.progress }, scores: [] })
/** Écrit la sauvegarde avant le premier chargement seulement. */
export const seed = (target, data = save()) => target.addInitScript(([k, v]) => { try { if (!localStorage.getItem(k)) localStorage.setItem(k, v) } catch {} }, [KEY, typeof data === 'string' ? data : JSON.stringify(data)])

export function watch(page, log) {
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver/.test(m.text()) && log.push(`${m.type()}: ${m.text().slice(0, 200)}`))
  page.on('pageerror', (e) => log.push('EXCEPTION ' + e.message))
  page.on('requestfailed', (r) => log.push(`ECHEC ${r.url().slice(0, 120)} ${r.failure()?.errorText}`))
  page.on('request', (r) => /^https?:/.test(r.url()) && !r.url().startsWith(URL_APP) && log.push('DISTANT ' + r.url()))
}

export const ready = (page) => page.locator('.cover.gone').waitFor({ state: 'attached', timeout: 60_000 })
export const saved = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), KEY)
export const clock = (page) => page.locator('.clock').innerText()

export async function duel(page, arena = 0) {
  await page.getByRole('button', { name: /À deux|Two players/ }).click()
  await page.locator('.sheet li .btn').nth(arena).click()
  await page.locator('.hud').waitFor()
  await ready(page)
}
export async function quit(page) {
  await page.keyboard.press('Escape')
  await page.locator('.layer .btn').last().click()
  await page.locator('.home').waitFor()
  await ready(page)
}
/** Joue jusqu'à l'écran de résultat : le joueur 0 charge (et pare en solo), l'autre ne fait rien. */
export async function finish(page, limit = 150_000) {
  const end = page.locator('.layer.end')
  const t0 = Date.now()
  let n = 0
  while (!(await end.isVisible())) {
    if (Date.now() - t0 > limit) throw new Error('match non terminé')
    await page.keyboard.down('KeyA'); await page.waitForTimeout(n++ % 3 === 1 ? 1750 : 1150); await page.keyboard.up('KeyA')
    const e = await page.locator('.pad.l .parry').evaluate((el) => (el.dataset.state === 'threat' ? Number(el.style.getPropertyValue('--e')) : 0)).catch(() => 0)
    if (e > 0) { await page.waitForTimeout(Math.max(0, e * 1500 - 170)); await page.keyboard.press('KeyS') }
    else await page.waitForTimeout(250)
  }
  return (await end.innerText()).replace(/\n+/g, ' | ')
}
export const say = (...a) => console.log(...a)
