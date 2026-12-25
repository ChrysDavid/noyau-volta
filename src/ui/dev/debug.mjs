// Inspection de la scène : node src/ui/dev/debug.mjs "<expression>" [capture.png] ; window.vus liste scènes et moteur
import { join } from 'node:path'
import { chromium } from '@playwright/test'
const exe = process.env.CHROMIUM ?? join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1243/chrome-win64/chrome.exe')
const browser = await chromium.launch({ executablePath: exe, headless: false, args: ['--headless=new', '--mute-audio', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  page.on('console', (m) => console.log(m.type(), m.text().slice(0, 1200)))
  page.on('pageerror', (e) => console.log('ERREUR', e.message))
  await page.addInitScript(() => {
    window.vus = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => window.vus.push(e.detail))
  })
  await page.goto('http://localhost:5181/src/ui/dev/index.html?arena=vonkoro&quality=medium')
  await page.evaluate(() => window.pret)
  await page.evaluate(() => window.banc.shot('idle'))
  console.log(JSON.stringify(await page.evaluate(process.argv[2]), null, 1))
  if (process.argv[3]) await page.screenshot({ path: process.argv[3] })
} finally {
  await browser.close()
}
