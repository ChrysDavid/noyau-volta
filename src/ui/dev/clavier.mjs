// Parcourt les menus à la touche Tab et vérifie que le focus est visible : node src/ui/dev/clavier.mjs <dossier> [LxH] [adresse]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from '@playwright/test'

const [dir, size = '1280x720', url = 'http://localhost:5181/src/ui/dev/app.html'] = process.argv.slice(2)
mkdirSync(dir, { recursive: true })
const exe = process.env.CHROMIUM ?? join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1243/chrome-win64/chrome.exe')
const browser = await chromium.launch({ executablePath: exe, headless: false, args: ['--headless=new', '--mute-audio', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] })
const [width, height] = size.split('x').map(Number)
const page = await (await browser.newContext({ viewport: { width, height }, locale: 'fr-FR' })).newPage()
const problems = []
page.on('pageerror', (e) => problems.push('EXCEPTION ' + e.message))
await page.addInitScript(() => localStorage.getItem('noyau-volta:save:v1') ?? localStorage.setItem('noyau-volta:save:v1', JSON.stringify({ v: 1, settings: { quality: 'low' }, progress: { cleared: 4, introSeen: true, helpSeen: true }, scores: [{ alias: 'Awa', points: 900, mode: 'solo', at: Date.now() }] })))

/** Tab jusqu'au tour complet : tout est atteint, rien hors de l'écran courant, focus toujours visible. */
const audit = async (name) => {
  await page.waitForTimeout(700)
  const expected = await page.evaluate(() => {
    const box = [...document.querySelectorAll('.sheet, .layer')].at(-1) ?? document.querySelector('.home')
    window.zone = box
    const seen = new Set()
    return [...box.querySelectorAll('button, a[href], input, select, [tabindex]')].filter((e) => {
      if (e.disabled || e.tabIndex < 0 || !e.checkVisibility() || e.closest('[inert]')) return false
      if (e.type !== 'radio') return true
      if (seen.has(e.name)) return false
      seen.add(e.name)
      return true
    }).length
  })
  const reached = new Map(), outside = new Set(), blind = new Set(), hidden = new Set()
  for (let i = 0; i < expected + 4; i++) {
    await page.keyboard.press('Tab')
    const f = await page.evaluate(() => {
      const e = document.activeElement
      if (!e || e === document.body) return null
      const shown = e.type === 'radio' ? e.nextElementSibling : e
      const c = getComputedStyle(shown), r = shown.getBoundingClientRect()
      const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
      e.dataset.tab ??= String(Math.random())
      return { id: e.dataset.tab, label: (e.getAttribute('aria-label') || e.closest('label')?.innerText || e.innerText || e.name || e.tagName).replace(/\s+/g, ' ').slice(0, 40), inside: window.zone.contains(e), ring: c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) >= 2, onTop: !!at && (at === e || shown.contains(at) || at.contains(shown)) && r.top >= 0 && r.bottom <= innerHeight }
    })
    if (!f) continue
    if (!f.inside) outside.add(f.label)
    else reached.set(f.id, f.label)
    if (!f.ring) blind.add(f.label)
    if (!f.onTop) hidden.add(f.label)
  }
  const ok = reached.size === expected && !outside.size && !blind.size && !hidden.size
  console.log(ok ? 'OK  ' : 'RATÉ', name, `${reached.size}/${expected}`, outside.size ? `hors écran courant : ${[...outside].join(', ')}` : '', blind.size ? `focus invisible : ${[...blind].join(', ')}` : '', hidden.size ? `masqué ou hors vue : ${[...hidden].join(', ')}` : '')
  if (!ok) problems.push(name)
  await page.screenshot({ path: join(dir, `tab-${name}.png`) })
}
/** Atteint un bouton au clavier, puis Entrée. */
const enter = async (label) => {
  for (let i = 0; i < 40; i++) {
    if (await page.evaluate((l) => (document.activeElement?.innerText ?? '').trim().startsWith(l), label)) return page.keyboard.press('Enter')
    await page.keyboard.press('Tab')
  }
  problems.push(`${label} : jamais atteint`)
}
try {
  await page.goto(url, { timeout: 90000 })
  await page.locator('.cover.gone').waitFor({ state: 'attached', timeout: 60000 })
  await audit('accueil')
  for (const [name, label] of [['duel', 'À deux'], ['parcours', 'Parcours'], ['reglages', 'Réglages'], ['scores', 'Scores du jour'], ['credits', 'Crédits']]) {
    await enter(label)
    await audit(name)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(300)
    const back = await page.evaluate(() => (document.activeElement?.innerText ?? '').trim().split('\n')[0])
    if (!back.startsWith(label)) { console.log('RATÉ', `retour du focus après ${name} :`, back || 'perdu'); problems.push('focus après ' + name) }
  }
  await enter('Jouer')
  await page.locator('.hud').waitFor()
  await page.waitForTimeout(3000)
  await page.keyboard.press('Escape')
  await audit('pause')
  await enter('Réglages')
  await audit('reglages-en-pause')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  await enter('Reprendre')
  await page.locator('.layer.end').waitFor({ timeout: 100000 })
  await audit('resultat')
} catch (e) {
  problems.push('SCRIPT ' + String(e.message).slice(0, 300))
} finally {
  console.log(problems.length ? 'PROBLEMES ' + problems.join(' | ') : 'aucun problème')
  await browser.close()
}
