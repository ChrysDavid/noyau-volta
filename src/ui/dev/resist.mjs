// Fuites au changement d'arène et perte du contexte 3D : node src/ui/dev/resist.mjs <dossier> [fuites,contexte] [url du jeu]
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { chromium } from '@playwright/test'

const [dir, only = 'fuites,contexte', app = 'http://localhost:5181/src/ui/dev/app.html'] = process.argv.slice(2)
mkdirSync(dir, { recursive: true })
const exe = process.env.CHROMIUM ?? join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1243/chrome-win64/chrome.exe')
const browser = await chromium.launch({ executablePath: exe, headless: false, args: ['--headless=new', '--mute-audio', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--js-flags=--expose-gc'] })
const watch = (page) => {
  const log = []
  page.on('pageerror', (e) => log.push('EXCEPTION ' + e.message))
  page.on('console', (m) => ['error', 'warning', 'info'].includes(m.type()) && !/vite|DevTools/.test(m.text()) && log.push(`${m.type()}: ${m.text().slice(0, 160)}`))
  return log
}
try {
  if (only.includes('fuites')) {
    const page = await browser.newPage({ viewport: { width: 960, height: 540 } })
    const log = watch(page)
    await page.goto('http://localhost:5181/src/ui/dev/index.html?quality=medium', { timeout: 90000 })
    await page.evaluate(() => window.pret)
    for (let i = 0; i < 9; i++) {
      const r = await page.evaluate(async (id) => {
        await window.banc.renderer.setArena(id)
        await window.banc.shot('charge')
        window.gc?.()
        const s = window.banc.renderer.stats()
        return `${id} géométries ${s.geometries} textures ${s.textures} mémoire ${(performance.memory.usedJSHeapSize / 1e6).toFixed(0)} Mo`
      }, ['vonkoro', 'bassam', 'ebrie'][i % 3])
      console.log(i + 1, r)
    }
    console.log(log.length ? log.join('\n') : 'console sans erreur')
    await page.close()
  }
  if (only.includes('contexte')) {
    for (const back of [true, false]) {
      const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'fr-FR' })
      const page = await context.newPage()
      const log = watch(page)
      await page.addInitScript(() => localStorage.setItem('noyau-volta:save:v1', JSON.stringify({ v: 1, settings: {}, progress: { cleared: 1, introSeen: true, helpSeen: true }, scores: [] })))
      await page.goto(app, { timeout: 90000 })
      await page.locator('.cover.gone').waitFor({ state: 'attached', timeout: 60000 })
      await page.getByRole('button', { name: /^Jouer/ }).click()
      await page.locator('.hud').waitFor()
      await page.waitForTimeout(4500)
      await page.evaluate((back) => {
        const g = document.querySelector('canvas').getContext('webgl2')
        const x = g.getExtension('WEBGL_lose_context')
        x.loseContext()
        if (back) setTimeout(() => x.restoreContext(), 1200)
      }, back)
      await page.waitForTimeout(700)
      await page.screenshot({ path: join(dir, `contexte-${back ? 'rendu' : 'perdu'}-1.png`) })
      await page.waitForTimeout(6500)
      await page.screenshot({ path: join(dir, `contexte-${back ? 'rendu' : 'perdu'}-2.png`) })
      const clock = () => page.locator('.clock').innerText()
      const a = await clock(), pips = await page.locator('.pips i.won').count(), menu = await page.locator('.layer').count()
      if (menu) await page.getByRole('button', { name: 'Reprendre' }).click()
      await page.waitForTimeout(1600)
      console.log(back ? 'contexte rendu après 1,2 s' : 'contexte jamais rendu', '| canvas', await page.locator('canvas').count(), '| chrono', a, '->', await clock(), '| pause proposée', menu, '| manches perdues', pips)
      console.log(log.length ? [...new Set(log)].join('\n') : 'console sans erreur')
      await context.close()
    }
  }
} finally {
  await browser.close()
}
