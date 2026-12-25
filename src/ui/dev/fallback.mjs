// Vérifie que l'accueil n'est jamais bloqué : sans WebGL, décor bloqué, 2D forcée
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { chromium } from '@playwright/test'
const [dir, only = '', base = 'http://localhost:5181/src/ui/dev/app.html'] = process.argv.slice(2)
mkdirSync(dir, { recursive: true })
const exe = join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1243/chrome-win64/chrome.exe')
const gpu = ['--headless=new', '--mute-audio', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu']
const cases = {
  force2d: { args: gpu, url: base + '?render=2d' },
  sansWebgl: { args: ['--headless=new', '--mute-audio', '--disable-3d-apis'], url: base },
  glbBloque: { args: gpu, url: base, block: /arena_[\w-]+\.glb$/ },
  toutBloque: { args: gpu, url: base, block: /\.(glb|webp)$/ },
}
for (const [name, c] of Object.entries(cases)) {
  if (only && !only.split(',').includes(name)) continue
  const browser = await chromium.launch({ executablePath: exe, headless: false, args: c.args })
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'fr-FR' })).newPage()
  const log = []
  page.on('console', (m) => ['error', 'warning', 'info'].includes(m.type()) && log.push(`${m.type()}: ${m.text().slice(0, 160)}`))
  page.on('pageerror', (e) => log.push('EXCEPTION ' + e.message))
  if (c.block) await page.route(c.block, (r) => r.abort())
  await page.goto(c.url, { timeout: 90000 })
  const t0 = Date.now()
  const ok = await page.locator('.cover.gone').waitFor({ state: 'attached', timeout: 30000 }).then(() => true, () => false)
  await page.waitForTimeout(1200)
  await page.screenshot({ path: join(dir, `secours-${name}.png`) })
  console.log(name, ok ? `accueil prêt en ${Date.now() - t0} ms` : 'ACCUEIL BLOQUE', '| canvas', await page.locator('canvas').count(), '| webgl', await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2')), '\n  ' + [...new Set(log)].slice(0, 6).join('\n  '))
  await browser.close()
}
