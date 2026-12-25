// Captures et contrôles de mise en page : node tests/e2e/scripts/affichage.mjs <dist> <3d|2d> [tailles]
import { join } from 'node:path'
import { CAPTURES, URL_APP, duel, fast, launch, quit, ready, save, say, seed, serve } from './lib.mjs'

const [dist, mode = '3d', only] = process.argv.slice(2)
const stop = await serve(dist)
const browser = await launch(mode)
const SIZES = [['667x375', true], ['844x390', true], ['2560x1080', false], ['390x844', true], ['390x844s', false]]

/** Éléments visibles hors écran ou coupés, et chevauchements entre blocs. */
const check = (page) => page.evaluate(() => {
  const seen = (e) => { for (let p = e; p; p = p.parentElement) { const s = getComputedStyle(p); if (+s.opacity === 0 || s.visibility === 'hidden') return false } return e.getClientRects().length > 0 }
  const name = (e) => (e.className ?? '').toString().split(' ').slice(0, 2).join('.') + ':' + (e.innerText ?? '').replace(/\s+/g, ' ').slice(0, 20)
  const top = document.querySelector('.sheet') ?? document.querySelector('[role=dialog]') ?? document.querySelector('.nv')
  const out = []
  for (const e of top.querySelectorAll('button, h2, p, small, strong, dt, dd, kbd, .clock, .lab, .word, .name, .pts, .chip')) {
    if (!seen(e) || e.classList.contains('sr') || e.closest('.sr')) continue
    const r = e.getBoundingClientRect()
    const scroll = e.closest('.body, .panel')
    if (r.left < -1 || r.right > innerWidth + 1 || (!scroll && (r.top < -1 || r.bottom > innerHeight + 1))) out.push(`hors écran ${name(e)} ${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)}`)
    if (e.scrollWidth > e.clientWidth + 2 && e.clientWidth > 0 && !e.matches('button')) out.push(`coupé ${name(e)} ${e.scrollWidth}>${e.clientWidth}`)
  }
  const sel = top.matches('.nv') ? '.board, .pause, .pad .act, .home .modes .btn, .home nav .btn, .home .tag, .notes, .lesson .head, .lesson .skip' : '.btn, h2'
  const blocks = [...top.querySelectorAll(sel)].filter(seen)
  for (let i = 0; i < blocks.length; i++) for (let j = i + 1; j < blocks.length; j++) {
    const a = blocks[i].getBoundingClientRect(), b = blocks[j].getBoundingClientRect()
    const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
    if (w > 2 && h > 2 && !blocks[i].contains(blocks[j])) out.push(`chevauchement ${name(blocks[i])} / ${name(blocks[j])} ${Math.round(w)}x${Math.round(h)}`)
  }
  for (const panel of document.querySelectorAll('.layer .panel')) if (panel.scrollHeight > panel.clientHeight + 2) out.push(`résultat à faire défiler ${panel.scrollHeight}>${panel.clientHeight}`)
  return out
})

for (const [label, touch] of SIZES.filter((s) => !only || only.split(',').includes(s[0]))) {
  const [width, height] = label.replace('s', '').split('x').map(Number)
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch })
  await seed(context, save({ progress: { cleared: 6 } }))
  await fast(context, 2)
  const page = await context.newPage()
  const shot = async (n) => {
    const bad = await check(page)
    if (bad.length) say(label, n, bad.slice(0, 8))
    await page.screenshot({ path: join(CAPTURES, `v2-${mode}-aff-${label}-${n}.png`) })
  }
  const press = (s) => page.locator(s).click()
  try {
    await page.goto(URL_APP); await ready(page); await page.waitForTimeout(900)
    await shot('accueil')
    if (touch && height > width) { await context.close(); say('fait', label); continue }
    await press('.home nav .btn >> text=Réglages'); await page.waitForTimeout(400); await shot('reglages'); await page.keyboard.press('Escape')
    await page.locator('.home nav .btn >> text=Mode stand').click(); await page.waitForTimeout(900); await shot('stand')
    await page.locator('.home .btn.big').click(); await page.locator('.hud').waitFor(); await ready(page); await page.waitForTimeout(1800)
    await page.keyboard.down('KeyA'); await page.waitForTimeout(800); await shot('match')
    await page.keyboard.up('KeyA')
    const end = page.locator('.layer.end')
    while (!(await end.isVisible())) { await page.keyboard.down('KeyA'); await page.waitForTimeout(650); await page.keyboard.up('KeyA'); await page.waitForTimeout(160) }
    await page.waitForTimeout(900); await shot('resultat')
    await end.getByRole('button', { name: /Signer/ }).click(); await page.waitForTimeout(500); await shot('signature')
    await page.locator('#alias').fill('MMMMMMMMMMMM'); await page.locator('#alias').press('Enter'); await page.waitForTimeout(500); await shot('classement')
    await page.keyboard.press('Escape'); await end.getByRole('button', { name: /Accueil/ }).click(); await ready(page); await page.waitForTimeout(600); await shot('podium')
    await page.locator('.home nav .btn >> text=Quitter').click(); await page.waitForTimeout(500)
    await page.getByRole('button', { name: /Tutoriel|Apprendre/i }).click(); await page.locator('.lesson').waitFor(); await ready(page); await page.waitForTimeout(900); await shot('tutoriel')
    await page.locator('.lesson .skip').click(); await ready(page)
    await page.locator('.home nav .btn >> text=Crédits').click(); await page.getByRole('button', { name: /intro/i }).click(); await page.waitForTimeout(1900); await shot('intro')
  } catch (e) { say(label, 'PANNE', e.message.split('\n').slice(0, 2).join(' ')); await page.screenshot({ path: join(CAPTURES, `v2-${mode}-aff-${label}-panne.png`) }) }
  await context.close()
  say('fait', label)
}
await browser.close(); await stop()
