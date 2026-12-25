// Ouvre le vrai jeu avec une sauvegarde donnée, joue des clics, capture : node src/ui/dev/vue.mjs <fichier.png> <LxH> <url#ancre> [clics séparés par |]
// Un clic est un nom de bouton ou un sélecteur css: . Variables : SAUVE (json fusionné à la sauvegarde), LANGUE, TACTILE, CALME, ATTENTE (ms).
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { chromium } from '@playwright/test'

const [path, size = '1280x720', url = '', clicks = ''] = process.argv.slice(2)
const exe = process.env.CHROMIUM ?? join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1243/chrome-win64/chrome.exe')
const [width, height] = size.split('x').map(Number)
const touch = !!process.env.TACTILE, lang = process.env.LANGUE ?? 'fr'
const browser = await chromium.launch({ executablePath: exe, args: ['--headless=new', '--mute-audio', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] })
try {
  const page = await (await browser.newContext({ viewport: { width, height }, locale: lang === 'en' ? 'en-GB' : 'fr-FR', hasTouch: touch, isMobile: touch })).newPage()
  page.on('pageerror', (e) => console.log('EXCEPTION', e.message))
  await page.addInitScript(([lang, calm, more]) => {
    const base = { v: 1, settings: { lang, reducedMotion: calm, quality: 'medium' }, progress: { cleared: 2, introSeen: true, helpSeen: true }, scores: [] }, extra = JSON.parse(more)
    if (extra.scores) extra.scores = extra.scores.map(([alias, points, mode], i) => ({ alias, points, mode, at: Date.now() - 1000 * (i + 1) }))
    localStorage.setItem('noyau-volta:save:v1', JSON.stringify({ ...base, ...extra }))
  }, [lang, !!process.env.CALME, process.env.SAUVE ?? '{}'])
  await page.goto(`http://localhost:5181/src/ui/dev/app.html${url}`, { timeout: 90000 })
  await page.locator('.cover.gone').waitFor({ state: 'attached', timeout: 90000 })
  for (const c of clicks.split('|').filter(Boolean)) {
    if (/^\d+$/.test(c)) await page.waitForTimeout(+c)
    else await (c.startsWith('css:') ? page.locator(c.slice(4)) : page.getByRole('button', { name: c })).first().click()
  }
  await page.waitForTimeout(+(process.env.ATTENTE ?? 900))
  mkdirSync(dirname(path), { recursive: true })
  await page.screenshot({ path })
  const cut = await page.evaluate(() => [...document.querySelectorAll('button, p, h2, small, span, b, dd, dt')].filter((e) => e.checkVisibility() && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible').map((e) => `${e.className}:${e.textContent.slice(0, 24)}`))
  console.log(path, cut.length ? `COUPÉ ${cut.join(' ; ')}` : 'rien de coupé')
} finally {
  await browser.close()
}
