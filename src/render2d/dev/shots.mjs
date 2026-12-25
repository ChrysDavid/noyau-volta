// Captures du rendu 2D sans WebGL : node src/render2d/dev/shots.mjs <dossier> <arene|all> <scene,scene|all> [LxH,LxH] [&params]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from '@playwright/test'

const [dir, arenas = 'vonkoro', names = 'idle', sizes = '1280x720', plus = ''] = process.argv.slice(2)
const browser = await chromium.launch({ channel: 'chromium', args: ['--mute-audio', '--disable-gpu', '--disable-software-rasterizer', '--disable-3d-apis'] })
mkdirSync(dir, { recursive: true })
try {
  for (const size of sizes.split(',')) {
    const [width, height] = size.split('x').map(Number)
    const page = await browser.newPage({ viewport: { width, height } })
    page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(m.type(), m.text().slice(0, 800)))
    page.on('pageerror', (e) => console.log('ERREUR', e.message, e.stack?.split('\n').slice(0, 4).join(' | ')))
    for (const a of arenas === 'all' ? ['vonkoro', 'bassam', 'ebrie'] : arenas.split(',')) {
      await page.goto(`http://localhost:5183/src/render2d/dev/banc.html?arena=${a}${plus}`, { timeout: 90000 })
      await page.waitForFunction(() => document.title === 'ok', null, { timeout: 60000 })
      const list = names === 'all' ? await page.evaluate(() => window.banc.scenes) : names.split(',')
      for (const n of list) {
        await page.evaluate((s) => window.banc.shot(s), n)
        await page.screenshot({ path: join(dir, `${a}-${n}-${size}.png`) })
      }
    }
    await page.close()
  }
} finally {
  await browser.close()
}
