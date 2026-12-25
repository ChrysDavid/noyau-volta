// Vrai jeu, vrai moteur, WebGL réellement absent.
// node src/render2d/dev/play.mjs <dossier> <accueil|intro|tutoriel|solo|duel|arenes|tailles|bascule|mouvement> [LxH] [tactile] [ralentissement]
// mouvement : deux images à 500 ms d'écart sans rien toucher, à comparer avec et sans CALME=1
// bascule : démarre en 3D, coupe le contexte WebGL en plein match et attend la reprise en 2D
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from '@playwright/test'

const [dir, what = 'accueil', size = '1280x720', mode = '', slow = '1'] = process.argv.slice(2)
const URL_JEU = process.env.URL_JEU ?? 'http://localhost:5183/src/render2d/dev/jeu.html'
const KEY = 'noyau-volta:save:v1', KEYS = { charge: ['KeyA', 'KeyK'], parry: ['KeyS', 'KeyL'] }
const [width, height] = size.split('x').map(Number), touch = mode === 'tactile'
mkdirSync(dir, { recursive: true })
const browser = await chromium.launch({ channel: 'chromium', args: ['--mute-audio', ...(what === 'bascule' ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--disable-gpu', '--disable-software-rasterizer', '--disable-3d-apis'])] })
const context = await browser.newContext({ viewport: { width, height }, locale: 'fr-FR', hasTouch: touch, isMobile: touch, deviceScaleFactor: Number(process.env.DPR ?? (touch ? 2 : 1)), reducedMotion: process.env.CALME ? 'reduce' : 'no-preference' })
const page = await context.newPage()
const problems = []
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(`${m.type()}: ${m.text().slice(0, 300)}`))
page.on('pageerror', (e) => problems.push('EXCEPTION ' + e.message + ' ' + e.stack?.split('\n')[1]))
await page.addInitScript(([k, cleared, first]) => {
  if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify({ v: 1, settings: { lang: 'fr' }, progress: { cleared, introSeen: first !== 'intro', helpSeen: first !== 'tutoriel' }, scores: [] }))
  // Cadence réelle, mesurée par la page elle-même
  const f = (window.images = { n: 0, ms: 0, worst: 0, late: 0, last: 0, reset() { this.n = this.ms = this.worst = this.late = this.last = 0 } })
  const loop = (t) => {
    if (f.last) { const d = t - f.last; f.n++; f.ms += d; f.worst = Math.max(f.worst, d); if (d > 34) f.late++ }
    f.last = t
    requestAnimationFrame(loop)
  }
  requestAnimationFrame(loop)
}, [KEY, Number(process.env.GAGNES ?? 0), what])
if (Number(slow) > 1) await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: Number(slow) })
const wait = (ms) => page.waitForTimeout(ms)
const shot = async (n) => {
  if (process.env.SANS_CAPTURE) return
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
  if (what === 'intro') {
    const t0 = Date.now()
    await page.getByRole('button', { name: /^Jouer/ }).click()
    await page.locator('.film').waitFor()
    await page.evaluate(() => window.images.reset())
    for (const [ms, n] of [[900, 'terre'], [2450, 'eau'], [3750, 'large'], [4450, 'descente'], [5900, 'arbitre'], [6950, 'fin']]) {
      await wait(Math.max(0, ms + 120 - (Date.now() - t0)))
      await shot(n)
    }
    console.log('introduction :', await rate(), '|', await page.locator('.film p').innerText({ timeout: 300 }).catch(() => 'terminée'))
    await page.locator('.hud').waitFor()
    await wait(1100)
    await shot('compte')
    console.log('puis le match, chrono', await page.locator('.clock').innerText())
  }
  if (what === 'tutoriel') {
    await page.getByRole('button', { name: /^Jouer/ }).click()
    await page.locator('.pad.l').waitFor()
    await wait(1500)
    const t0 = Date.now(), seen = new Set(), done = () => page.locator('.layer.learned').isVisible()
    await page.evaluate(() => window.images.reset())
    while (!(await done()) && Date.now() - t0 < 60000) {
      const at = await page.evaluate(() => { const c = document.querySelector('.pad.l .charge'), p = document.querySelector('.pad.l .parry'); return { charge: c.classList.contains('cue'), parry: p.dataset.state === 'threat' ? Number(getComputedStyle(p).getPropertyValue('--e')) : 0 } })
      if (at.charge) {
        await down(0, 'charge'); await wait(1650)
        if (!seen.has('charge')) { seen.add('charge'); await shot('charge') }
        await up(0, 'charge'); await wait(450)
        if (seen.has('charge') && !seen.has('echo')) { seen.add('echo'); await shot('echo') }
      } else if (at.parry > 0) {
        await wait(Math.max(0, at.parry * 1500 - 190)); await down(0, 'parry'); await wait(60); await up(0, 'parry')
        if (!seen.has('parade')) { seen.add('parade'); await shot('parade') }
      }
      await wait(40)
    }
    console.log(`tutoriel fini en ${((Date.now() - t0) / 1000).toFixed(0)} s :`, await done(), '|', await rate())
    await wait(1200)
    await shot('fin')
    console.log('PANNEAU', (await page.locator('.layer.learned').innerText({ timeout: 500 }).catch(() => 'absent')).replace(/\n+/g, ' | '))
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
  const canvases = () => page.evaluate(() => [...document.querySelectorAll('canvas')].map((c) => `${c.width}x${c.height}${getComputedStyle(c).display === 'none' ? ' caché' : ' visible'}${c.dataset.rendu ? ' ' + c.dataset.rendu : ''}`).join(' | '))
  const duel = async (i) => {
    await page.getByRole('button', { name: /À deux/ }).click()
    await wait(400)
    await page.locator('.sheet li .btn').nth(i).click()
    await page.locator('.hud').waitFor()
    await wait(3600)
  }
  if (what === 'mouvement') {
    await page.getByRole('button', { name: /À deux/ }).click()
    await wait(400)
    await page.locator('.sheet li .btn').nth(Number(process.env.ARENE ?? 0)).click()
    await page.locator('.hud').waitFor()
    console.log('réglage mouvement réduit :', await page.locator('main.calm').count())
    await wait(1300); await shot('compte-a'); await wait(300); await shot('compte-b')
    await wait(2600); await shot('jeu-a'); await wait(500); await shot('jeu-b')
    await down(0, 'charge'); await wait(1500); await up(0, 'charge'); await wait(90); await shot('poussee')
  }
  if (what === 'tailles') {
    // Une seule page, un seul match : la fenêtre change de taille en cours de partie
    await duel(Number(process.env.ARENE ?? 0))
    for (const s of (process.env.TAILLES ?? '667x375,844x390,1024x768,1920x1080,2560x1080,390x844,800x1200').split(',')) {
      const [w, h] = s.split('x').map(Number)
      if (await over()) { await page.locator('.layer.end .btn.main').click(); await wait(3800) }
      await page.setViewportSize({ width: w, height: h })
      await wait(1500)
      await page.evaluate(() => window.images.reset())
      await down(0, 'charge'); await wait(1560)
      await page.screenshot({ path: join(dir, `t-${s}-arme.png`) })
      await up(0, 'charge'); await wait(420)
      await page.screenshot({ path: join(dir, `t-${s}-echo.png`) })
      console.log(s, await canvases(), '| débordement horizontal', await page.evaluate(() => document.documentElement.scrollWidth > innerWidth))
    }
  }
  if (what === 'bascule') {
    await duel(Number(process.env.ARENE ?? 0))
    const state = async () => `${await canvases()} ; chrono ${await page.locator('.clock').innerText({ timeout: 300 }).catch(() => '?')} ; ${await page.locator('.layer, .wait').first().innerText({ timeout: 300 }).then((x) => x.replace(/\n+/g, ' / ').slice(0, 120)).catch(() => 'aucun panneau')}`
    await down(0, 'charge'); await wait(1300); await up(0, 'charge'); await wait(300)
    console.log('3D :', await state())
    await shot('avant')
    await page.evaluate(() => { const c = document.querySelector('canvas'); (c.getContext('webgl2') ?? c.getContext('webgl')).getExtension('WEBGL_lose_context').loseContext() })
    const t0 = Date.now()
    for (const ms of [600, 2000, 2500, 2500]) { await wait(ms); console.log(`+${((Date.now() - t0) / 1000).toFixed(1)} s :`, await state()) }
    await shot('apres')
    const go = page.getByRole('button', { name: 'Reprendre' })
    if (await go.isVisible().catch(() => false)) { await go.click(); await wait(600) }
    await down(0, 'charge'); await wait(1500); await shot('reprise-arme'); await up(0, 'charge'); await wait(400); await shot('reprise-echo')
    console.log('repris :', await state())
    while (!(await over()) && Date.now() - t0 < 120000) { await down(0, 'charge'); await wait(1300); await up(0, 'charge'); await wait(200) }
    await wait(900)
    await shot('resultat')
    console.log('RESULTAT', await result(), '|', await canvases())
  }
} catch (e) {
  problems.push('SCRIPT ' + String(e.message).slice(0, 600))
  await shot('panne')
} finally {
  console.log(problems.length ? 'PROBLEMES\n' + [...new Set(problems)].join('\n') : 'console sans erreur')
  await browser.close()
}
