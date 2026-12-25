// Coût GPU de chaque objet, en le cachant : node src/ui/dev/cost.mjs [arène] [LxH]
import { join } from 'node:path'
import { chromium } from '@playwright/test'

const [arena = 'vonkoro', size = '1920x1080'] = process.argv.slice(2)
const [width, height] = size.split('x').map(Number)
const exe = process.env.CHROMIUM ?? join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1243/chrome-win64/chrome.exe')
const browser = await chromium.launch({ executablePath: exe, headless: false, args: ['--headless=new', '--mute-audio', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-frame-rate-limit', '--disable-gpu-vsync'] })
try {
  const page = await browser.newPage({ viewport: { width, height } })
  page.on('pageerror', (e) => console.log('ERREUR', e.message))
  await page.addInitScript(() => {
    window.vus = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => window.vus.push(e.detail))
  })
  await page.goto(`http://localhost:5181/src/ui/dev/index.html?arena=${arena}&quality=medium`, { timeout: 90000 })
  await page.evaluate(() => window.pret)
  // Avec / sans, en alternance : la dérive de fréquence du GPU s'annule
  const names = await page.evaluate(() => {
    const scene = window.vus.find((s) => s.isScene && s.children.length > 5)
    window.pieces = {}
    const add = (n, o) => o && (window.pieces[n] = o)
    scene.children.forEach((c, i) => {
      const own = (o) => { let k = ''; o.traverse((x) => (k ||= x.name)); return k || o.material?.type || o.type }
      if (c.isGroup && c.children.length && c.children.length < 8) c.children.forEach((o, j) => (o.isMesh || o.isGroup) && add(`${i}.${j} ${own(o)}`, o))
      else if (c.isMesh || c.isGroup) add(`${i} ${own(c)}`, c)
    })
    return Object.keys(window.pieces)
  })
  const force = {}
  const rows = []
  for (const n of names) {
    const d = await page.evaluate(async ([n, f]) => {
      const off = []
      window.pieces[n].traverse((c) => off.push([c, c.layers.mask]))
      const d = []
      for (let k = 0; k < 3; k++) {
        const a = (await window.banc.gpu(f, 24)).ms
        off.forEach(([c]) => (c.layers.mask = 0))
        const b = (await window.banc.gpu(f, 24)).ms
        off.forEach(([c, v]) => (c.layers.mask = v))
        d.push(a - b)
      }
      return d.sort((x, y) => x - y)[1]
    }, [n, force])
    rows.push([+d.toFixed(2), n])
  }
  rows.sort((a, b) => b[0] - a[0])
  for (const r of rows.slice(0, 18)) console.log(r.join('  '))
  console.log('total', (await page.evaluate((f) => window.banc.gpu(f, 60), force)).ms)
} finally {
  await browser.close()
}
