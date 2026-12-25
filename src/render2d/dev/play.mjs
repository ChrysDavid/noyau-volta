// Vrai jeu, vrai moteur, WebGL réellement absent.
// node src/render2d/dev/play.mjs <dossier> <accueil|solo|duel|arenes|tutoriel> [LxH] [tactile] [ralentissement]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from '@playwright/test'

const [dir, what = 'accueil', size = '1280x720', mode = '', slow = '1'] = process.argv.slice(2)
const URL_JEU = process.env.URL_JEU ?? 'http://localhost:5183/src/render2d/dev/jeu.html'
const KEY = 'noyau-volta:save:v1', KEYS = { charge: ['KeyA', 'KeyK'], parry: ['KeyS', 'KeyL'] }
const [width, height] = size.split('x').map(Number), touch = mode === 'tactile'
mkdirSync(dir, { recursive: true })
const browser = await chromium.launch({ channel: 'chromium', args: ['--mute-audio', '--disable-gpu', '--disable-software-rasterizer', '--disable-3d-apis'] })
const context = await browser.newContext({ viewport: { width, height }, locale: 'fr-FR', hasTouch: touch, isMobile: touch, deviceScaleFactor: Number(process.env.DPR ?? (touch ? 2 : 1)), reducedMotion: process.env.CALME ? 'reduce' : 'no-preference' })
const page = await context.newPage()
const problems = []
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(`${m.type()}: ${m.text().slice(0, 300)}`))
page.on('pageerror', (e) => problems.push('EXCEPTION ' + e.message + ' ' + e.stack?.split('\n')[1]))
await page.addInitScript(([k, cleared]) => {
  if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify({ v: 1, settings: { lang: 'fr' }, progress: { cleared, introSeen: true, helpSeen: true }, scores: [] }))
  // Cadence réelle, mesurée par la page elle-même
  const f = (window.images = { n: 0, ms: 0, worst: 0, late: 0, last: 0, reset() { this.n = this.ms = this.worst = this.late = this.last = 0 } })
  const loop = (t) => {
    if (f.last) { const d = t - f.last; f.n++; f.ms += d; f.worst = Math.max(f.worst, d); if (d > 34) f.late++ }
    f.last = t
    requestAnimationFrame(loop)
  }
  requestAnimationFrame(loop)
}, [KEY, Number(process.env.GAGNES ?? 0)])
if (Number(slow) > 1) await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: Number(slow) })
const wait = (ms) => page.waitForTimeout(ms)
const shot = async (n) => {
  const path = join(dir, `${what}-${n}-${size}${touch ? '-tactile' : ''}.png`)
  await page.screenshot({ path })
  await page.evaluate(() => (window.images.last = 0))
}
const rate = () => page.evaluate(() => { const f = window.images; return `${((f.n * 1000) / f.ms).toFixed(1)} images/s, pire ${f.worst.toFixed(0)} ms, ${f.late} au-delà de 34 ms sur ${f.n}` })
const press = (p, a, type) => (touch
  ? page.locator(`.pad.${p ? 'r' : 'l'} .${a}`).dispatchEvent(type === 'down' ? 'pointerdown' : 'pointerup', { pointerId: 10 + p * 2 + (a === 'parry' ? 1 : 0), pointerType: 'touch', button: 0, isPrimary: true, bubbles: true })
  : page.keyboard[type](KEYS[a][p]))
const down = (p, a) => press(p, a, 'down'), up = (p, a) => press(p, a, 'up')
const over = () => page.locator('.layer.end').isVisible()
const result = async () => (await page.locator('.layer.end').innerText()).replace(/\n+/g, ' | ')

try {
  await page.goto(URL_JEU, { timeout: 90000 })
  await page.locator('.cover.gone').waitFor({ state: 'attached', timeout: 90000 })
  console.log('WebGL présent :', await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2') || !!document.createElement('canvas').getContext('webgl')), '| canvas visibles :', await page.evaluate(() => [...document.querySelectorAll('canvas')].map((c) => `${c.width}x${c.height}${c.style.display === 'none' ? ' caché' : ''}`).join(', ')))
  await wait(1500)
  await page.evaluate(() => window.images.reset())
  if (what === 'accueil') {
    await wait(2500)
    console.log('accueil :', await rate())
    await shot('accueil')
  }
  if (what === 'solo') {
    await page.getByRole('button', { name: /^Jouer/ }).click()
    await page.locator('.hud').waitFor()
    await wait(900)
    await shot('compte')
    let n = 0, paused = false, parries = 0
    const t0 = Date.now(), done = new Set()
    await page.evaluate(() => window.images.reset())
    while (!(await over()) && Date.now() - t0 < 170000) {
      const hold = n++ % 3 === 1 ? 1750 : 1150
      await down(0, 'charge')
      if (n === 2) { await wait(1600); await shot('arme'); await wait(100) } else await wait(hold)
      await up(0, 'charge')
      if (n === 2) { await wait(380); await shot('echo') }
      const e = await page.locator('.pad.l .parry').evaluate((el) => (el.dataset.state === 'threat' ? Number(getComputedStyle(el).getPropertyValue('--e')) : 0)).catch(() => 0)
      if (e > 0) {
        await wait(Math.max(0, e * 1500 - 170)); await down(0, 'parry'); parries++
        if (!done.has('parade')) { done.add('parade'); await wait(60); await shot('parade') }
        await wait(50); await up(0, 'parry')
      }
      if (!paused && Date.now() - t0 > 9000) {
        paused = true
        await page.keyboard.press('Escape'); await wait(400); await shot('pause')
        const a = await page.locator('.clock').innerText(); await wait(700)
        console.log('pause : chrono figé', a === (await page.locator('.clock').innerText()))
        await page.getByRole('button', { name: 'Reprendre' }).click(); await wait(300)
      }
    }
    console.log(`match en ${((Date.now() - t0) / 1000).toFixed(0)} s, ${n} charges, ${parries} parades :`, await rate())
    await wait(900)
    await shot('resultat')
    console.log('RESULTAT', await result())
    console.log('progression', JSON.stringify(await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).progress, KEY)))
    await page.locator('.layer.end .btn.main').click()
    await wait(1200)
    console.log('suite immédiate, chrono', await page.locator('.clock').innerText(), '| fin affichée', await over())
  }
  if (what === 'duel') {
    await page.getByRole('button', { name: /À deux/ }).click()
    await wait(400)
    await page.locator('.sheet li .btn').nth(Number(process.env.ARENE ?? 0)).click()
    await page.locator('.hud').waitFor()
    await wait(3400)
    await page.evaluate(() => window.images.reset())
    let n = 0
    const t0 = Date.now()
    while (!(await over()) && Date.now() - t0 < 170000) {
      // La Terre arme des écarts d'écho, l'Eau pousse plus court et pare une fois sur deux
      await down(0, 'charge'); await wait(500); await down(1, 'charge'); await wait(650)
      if (n === 1) await shot('charges')
      await up(1, 'charge'); await wait(520); await up(0, 'charge'); await wait(160)
      if (n === 0) await shot('echo')
      const e = await page.locator('.pad.r .parry').evaluate((el) => (el.dataset.state === 'threat' ? Number(getComputedStyle(el).getPropertyValue('--e')) : 0)).catch(() => 0)
      if (e > 0 && n % 2) { await wait(Math.max(0, e * 1500 - 180)); await down(1, 'parry'); await wait(70); await up(1, 'parry') }
      n++
    }
    console.log(`duel en ${((Date.now() - t0) / 1000).toFixed(0)} s :`, await rate())
    await wait(900)
    await shot('resultat')
    console.log('RESULTAT', await result())
    await page.locator('.layer.end .btn.main').click()
    await wait(1200)
    console.log('revanche immédiate, chrono', await page.locator('.clock').innerText(), '| fin affichée', await over())
  }
  if (what === 'arenes') {
    for (const [i, name] of ['vonkoro', 'bassam', 'ebrie'].entries()) {
      await page.getByRole('button', { name: /À deux/ }).click()
      await wait(400)
      await page.locator('.sheet li .btn').nth(i).click()
      await page.locator('.hud').waitFor()
      await wait(4000)
      await page.evaluate(() => window.images.reset())
      await down(0, 'charge'); await wait(1700); await shot(name); await up(0, 'charge')
      await wait(1800)
      console.log(name, await rate())
      await page.keyboard.press('Escape'); await wait(400)
      await page.locator('.layer .btn').last().click()
      await page.locator('.home').waitFor()
      await wait(900)
    }
  }
} catch (e) {
  problems.push('SCRIPT ' + String(e.message).slice(0, 600))
  await shot('panne')
} finally {
  console.log(problems.length ? 'PROBLEMES\n' + [...new Set(problems)].join('\n') : 'console sans erreur')
  await browser.close()
}
