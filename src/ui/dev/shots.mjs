// Captures du banc d'essai : node src/ui/dev/shots.mjs <dossier> <arene|all> <scene,scene> [LxH,LxH] [qualite]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from '@playwright/test'

const [dir, arenas = 'vonkoro', names = 'idle', sizes = '1920x1080', quality = 'medium'] = process.argv.slice(2)
const exe = process.env.CHROMIUM ?? join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1243/chrome-win64/chrome.exe')
const browser = await chromium.launch({ executablePath: exe, headless: false, args: ['--headless=new', '--mute-audio', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] })
mkdirSync(dir, { recursive: true })
try {
  for (const size of sizes.split(',')) {
    const [width, height] = size.split('x').map(Number)
    const page = await browser.newPage({ viewport: { width, height } })
    page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(m.type(), m.text().slice(0, 1500)))
    page.on('pageerror', (e) => console.log('ERREUR', e.message, e.stack?.split('\n').slice(0, 4).join(' | ')))
    const list = arenas === 'all' ? ['vonkoro', 'bassam', 'ebrie'] : arenas.split(',')
    await page.goto(`http://localhost:5181/src/ui/dev/index.html?arena=${list[0]}&quality=${quality}${process.env.PLUS ?? ''}`, { timeout: 90000 })
    await page.evaluate(() => window.pret)
    for (const a of list) {
      await page.evaluate((id) => window.banc.arena(id), a)
      for (const n of names.split(',')) {
        // `intro:3200` : l'introduction à 3,2 s
        await page.evaluate((s) => { if (s.startsWith('intro')) return window.banc.intro(+s.slice(5)); window.banc.film(false); return window.banc.shot(s) }, n.replace(':', ''))
        const path = join(dir, `${a}-${n.replace(':', '')}-${size}.png`)
        await page.screenshot({ path })
        console.log(path, JSON.stringify(await page.evaluate(() => window.banc.renderer.stats())))
      }
    }
    await page.close()
  }
} finally {
  await browser.close()
}
