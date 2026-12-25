// Mesure sans plafond d'images : node src/ui/dev/bench.mjs [arènes] [qualités] [LxH] [secondes]
// SYNCHRO=1 garde la synchro écran (indispensable pour juger la qualité auto)
import { join } from 'node:path'
import { chromium } from '@playwright/test'

const [arenas = 'vonkoro,bassam,ebrie', qualities = 'low,medium,high', size = '1920x1080', sec = '4'] = process.argv.slice(2)
const [width, height] = size.split('x').map(Number)
const exe = process.env.CHROMIUM ?? join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1243/chrome-win64/chrome.exe')
const browser = await chromium.launch({ executablePath: exe, headless: false, args: ['--headless=new', '--mute-audio', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', ...(process.env.SYNCHRO ? [] : ['--disable-frame-rate-limit', '--disable-gpu-vsync'])] })
try {
  const page = await browser.newPage({ viewport: { width, height } })
  page.on('pageerror', (e) => console.log('ERREUR', e.message))
  for (const arena of arenas.split(',')) {
    await page.goto(`http://localhost:5181/src/ui/dev/index.html?arena=${arena}&quality=medium`, { timeout: 90000 })
    await page.evaluate(() => window.pret)
    for (const q of qualities.split(',')) {
      const r = await page.evaluate(async ([q, s]) => {
        window.banc.quality(q)
        await window.banc.measure(1.2)
        return window.banc.measure(s)
      }, [q, Number(sec)])
      console.log(arena, q, size, JSON.stringify(r))
    }
  }
} finally {
  await browser.close()
}
