// Une capture de page du banc : node src/render2d/dev/shot.mjs <sortie.png> <chemin?params> [LxH] [attente ms]
import { chromium } from '@playwright/test'

const [out, path, size = '1920x1080', wait = '0'] = process.argv.slice(2)
const [width, height] = size.split('x').map(Number)
const browser = await chromium.launch({ channel: 'chromium', args: ['--mute-audio', '--disable-gpu', '--disable-software-rasterizer', '--disable-3d-apis'] })
try {
  const page = await browser.newPage({ viewport: { width, height } })
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(m.type(), m.text().slice(0, 800)))
  page.on('pageerror', (e) => console.log('ERREUR', e.message, e.stack?.split('\n').slice(0, 4).join(' | ')))
  await page.goto(`http://localhost:5183/src/render2d/dev/${path}`, { timeout: 90000 })
  await page.waitForFunction(() => document.title === 'ok', null, { timeout: 30000 })
  await page.waitForTimeout(Number(wait))
  await page.screenshot({ path: out, fullPage: size === 'plein' })
} finally {
  await browser.close()
}
