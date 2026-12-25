// Mesures du banc de coût : node src/render2d/dev/cout.mjs [ralentissement du processeur]
import { chromium } from '@playwright/test'

const slow = Number(process.argv[2] ?? 1), arena = process.argv[3] ?? 'vonkoro'
const browser = await chromium.launch({ channel: 'chromium', args: ['--mute-audio', '--disable-gpu', '--disable-software-rasterizer', '--disable-3d-apis'] })
try {
  const page = await browser.newPage({ viewport: { width: 1300, height: 900 } })
  page.on('pageerror', (e) => console.log('ERREUR', e.message))
  if (slow > 1) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: slow })
  await page.goto('http://localhost:5183/src/render2d/dev/cout.html?arena=' + arena)
  await page.waitForFunction(() => document.title === 'ok', null, { timeout: 60000 })
  console.log(await page.evaluate(() => window.cout))
} finally {
  await browser.close()
}
