// node src/art/sky/bake-sky.mjs [arene] [brouillon] : cuit les panoramas dans src/art/models.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from 'playwright'

const here = dirname(fileURLToPath(import.meta.url))
const raw = join(here, '..', 'blender', '_raw')
mkdirSync(raw, { recursive: true })
const skies = JSON.parse(readFileSync(join(here, 'skies.json'), 'utf8'))
const [only, draft] = process.argv.slice(2)
const exe = process.env.CHROMIUM ?? join(process.env.LOCALAPPDATA ?? '', 'ms-playwright/chromium-1243/chrome-win64/chrome.exe')
const b = await chromium.launch({ executablePath: exe, args: ['--headless=new', '--mute-audio', '--use-angle=d3d11', '--ignore-gpu-blocklist'] })
const p = await b.newPage()
p.on('pageerror', (e) => console.log('ERREUR', e.message))
p.on('console', (m) => m.type() === 'error' && console.log(m.text()))
await p.goto(pathToFileURL(join(here, 'bake-sky.html')).href)
await p.waitForFunction('window.ready')
const save = (f, d) => writeFileSync(join(raw, f), Buffer.from(d.split(',')[1], 'base64'))
for (const [id, s] of Object.entries(skies)) {
  if (only && only !== 'all' && only !== id) continue
  const t = Date.now()
  const k = draft ? 0.25 : 1
  // Devant : ce que la camera voit, net. Env : sphere complete, pour la lumiere et les reflets.
  save(`sky_${id}_front.png`, await p.evaluate(([s, w, h]) => window.bake(s, [-65, 65, -5, 27.5], w, h), [s, 4096 * k, 1024 * k]))
  if (!draft) save(`sky_${id}_env.png`, await p.evaluate(([s]) => window.bake(s, [-180, 180, -90, 90], 1024, 512), [s]))
  console.log(id, ((Date.now() - t) / 1000).toFixed(1) + ' s')
}
await b.close()
