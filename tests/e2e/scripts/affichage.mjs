// Captures et contrôles de mise en page : node tests/e2e/scripts/affichage.mjs <dist> [tailles]
import { join } from 'node:path'
import { CAPTURES, URL_APP, duel, launch, quit, ready, save, say, seed, serve } from './lib.mjs'

const [dist, only] = process.argv.slice(2)
const stop = await serve(dist)
const browser = await launch()
const SIZES = [['667x375', true], ['844x390', true], ['1280x720', false], ['1920x1080', false], ['2560x1080', false], ['390x844', true], ['800x1200', false]]

/** Éléments visibles qui sortent de l'écran, textes coupés, et chevauchements entre blocs du HUD. */
const check = (page) => page.evaluate(() => {
  const seen = (e) => { const s = getComputedStyle(e); if (s.visibility === 'hidden') return false; for (let p = e; p; p = p.parentElement) if (+getComputedStyle(p).opacity === 0) return false; return e.getClientRects().length > 0 }
  const name = (e) => (e.className?.baseVal ?? e.className ?? '').toString().split(' ').slice(0, 2).join('.') + ':' + (e.innerText ?? '').replace(/\s+/g, ' ').slice(0, 24)
  const box = document.querySelector('[role=dialog]') ?? document.querySelector('.nv')
  const out = []
  for (const e of box.querySelectorAll('button, h2, p, small, strong, dt, dd, kbd, .clock, .lab, .word')) {
    if (!seen(e) || e.classList.contains('sr') || e.closest('.body')) continue
    const r = e.getBoundingClientRect()
    if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) out.push(`hors écran ${name(e)} ${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)}`)
    if (e.scrollWidth > e.clientWidth + 2 && e.clientWidth > 0 && !e.matches('button')) out.push(`coupé ${name(e)} ${e.scrollWidth}>${e.clientWidth}`)
  }
  const blocks = [...document.querySelectorAll(document.querySelector('[role=dialog]') ? '[role=dialog] .btn, [role=dialog] h2' : '.board, .pause, .pad .act, .home .modes .btn, .home nav .btn, .home .tag')].filter(seen)
  for (let i = 0; i < blocks.length; i++) for (let j = i + 1; j < blocks.length; j++) {
    const a = blocks[i].getBoundingClientRect(), b = blocks[j].getBoundingClientRect()
    const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
    if (w > 2 && h > 2 && !blocks[i].contains(blocks[j])) out.push(`chevauchement ${name(blocks[i])} / ${name(blocks[j])} ${Math.round(w)}x${Math.round(h)}`)
  }
  return out
})

for (const [size, touch] of SIZES.filter((s) => !only || only.split(',').includes(s[0]))) {
  const [width, height] = size.split('x').map(Number)
  for (const lang of ['fr', 'en']) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: 1 })
    await seed(context, save({ settings: { lang }, progress: { cleared: 9 } }))
    const page = await context.newPage()
    const shot = async (n) => {
      const bad = await check(page)
      if (bad.length) say(size, lang, n, bad.slice(0, 8))
      if (lang === 'fr' || ['resultat', 'pause'].includes(n)) await page.screenshot({ path: join(CAPTURES, `aff-${size}-${lang}-${n}.png`) })
    }
    try {
      await page.goto(URL_APP); await ready(page); await page.waitForTimeout(900)
      await shot('accueil')
      if (height > width && touch) continue
      await page.locator('.home nav .btn').first().click(); await page.waitForTimeout(400); await shot('reglages'); await page.keyboard.press('Escape')
      await duel(page, 0); await page.waitForTimeout(3400)
      await page.keyboard.down('KeyA'); await page.keyboard.down('KeyK'); await page.waitForTimeout(1700); await shot('charge')
      await page.keyboard.up('KeyK'); await page.keyboard.up('KeyA'); await page.waitForTimeout(400); await shot('echo')
      await page.keyboard.press('Escape'); await page.waitForTimeout(500); await shot('pause')
      await page.locator('.layer .btn').first().click()
      while (!(await page.locator('.layer.end').isVisible())) { await page.keyboard.down('KeyA'); await page.waitForTimeout(1300); await page.keyboard.up('KeyA'); await page.waitForTimeout(260) }
      await page.waitForTimeout(700); await shot('resultat')
      // Noyau au bord : solo, on laisse le bot pousser
      if (lang === 'fr') {
        await page.locator('.layer.end .btn').last().click(); await page.locator('.home').waitFor(); await ready(page)
        await page.getByRole('button', { name: /^Jouer/ }).click(); await page.locator('.hud').waitFor(); await ready(page); await page.waitForTimeout(8500)
        await shot('solo')
        await quit(page)
      }
    } catch (e) { say(size, lang, 'PANNE', e.message.slice(0, 200)); await page.screenshot({ path: join(CAPTURES, `aff-${size}-${lang}-panne.png`) }) }
    finally { await context.close() }
  }
  say('fait', size)
}
await browser.close(); await stop()
