// Coût GPU par poste : node src/ui/dev/gpu.mjs [arène] [LxH] ; SYNCHRO=1 garde la synchro écran
import { join } from 'node:path'
import { chromium } from '@playwright/test'

const [arena = 'vonkoro', size = '1920x1080'] = process.argv.slice(2)
const [width, height] = size.split('x').map(Number)
const exe = process.env.CHROMIUM ?? join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1243/chrome-win64/chrome.exe')
const browser = await chromium.launch({ executablePath: exe, headless: false, args: ['--headless=new', '--mute-audio', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', ...(process.env.SYNCHRO ? [] : ['--disable-frame-rate-limit', '--disable-gpu-vsync'])] })
try {
  const page = await browser.newPage({ viewport: { width, height } })
  page.on('pageerror', (e) => console.log('ERREUR', e.message))
  page.on('console', (m) => m.type() === 'error' && console.log('ERREUR', m.text().slice(0, 400)))
  await page.goto(`http://localhost:5181/src/ui/dev/index.html?arena=${arena}&quality=medium`, { timeout: 90000 })
  await page.evaluate(() => window.pret)
  const cases = { base: {}, 'sans reflet': { mirror: 0 }, 'sans ombre': { shadow: 0 }, 'sans halo': { bloom: false }, 'sans herbe': { foliage: 0 }, 'tout coupé': { mirror: 0, shadow: 0, bloom: false, foliage: 0 }, 'base bis': {} }
  for (const [name, force] of Object.entries(cases)) console.log(name.padEnd(14), JSON.stringify(await page.evaluate((f) => window.banc.gpu(f), force)))
} finally {
  await browser.close()
}
