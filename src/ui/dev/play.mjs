// Joue le vrai jeu et capture les écrans : node src/ui/dev/play.mjs <dossier> <accueil|menus|reglages|arenes|solo|duel> <LxH> [tactile] [url]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from '@playwright/test'

const [dir, what = 'accueil', size = '1920x1080', mode = '', url = 'http://localhost:5181/src/ui/dev/app.html'] = process.argv.slice(2)
const exe = process.env.CHROMIUM ?? join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1243/chrome-win64/chrome.exe')
const browser = await chromium.launch({ executablePath: exe, headless: false, args: ['--headless=new', '--mute-audio', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] })
mkdirSync(dir, { recursive: true })
const [width, height] = size.split('x').map(Number)
const touch = mode === 'tactile'
const context = await browser.newContext({ viewport: { width, height }, locale: process.env.LANGUE ?? 'fr-FR', hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1 })
const page = await context.newPage()
if (process.env.GAGNES) await page.addInitScript((n) => localStorage.getItem('noyau-volta:save:v1') ?? localStorage.setItem('noyau-volta:save:v1', JSON.stringify({ v: 1, settings: {}, progress: { cleared: n, introSeen: true, helpSeen: true }, scores: [] })), Number(process.env.GAGNES))
const problems = []
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(`${m.type()}: ${m.text().slice(0, 300)}`))
page.on('pageerror', (e) => problems.push('EXCEPTION ' + e.message))
page.on('requestfailed', (r) => problems.push('REQUETE ' + r.url()))
const shot = async (n) => {
  const path = join(dir, `${what}-${n}-${size}${touch ? '-tactile' : ''}.png`)
  await page.screenshot({ path })
  console.log(path)
}
const wait = (ms) => page.waitForTimeout(ms)
/** Appui tenu, au clavier ou au doigt. */
const down = (p, a) => (touch ? page.locator(`.pad.${p ? 'r' : 'l'} .${a}`).dispatchEvent('pointerdown', { pointerId: 10 + p * 2 + (a === 'parry' ? 1 : 0), pointerType: 'touch', button: 0, isPrimary: true, bubbles: true }) : page.keyboard.down({ charge: ['KeyA', 'KeyK'], parry: ['KeyS', 'KeyL'] }[a][p]))
const up = (p, a) => (touch ? page.locator(`.pad.${p ? 'r' : 'l'} .${a}`).dispatchEvent('pointerup', { pointerId: 10 + p * 2 + (a === 'parry' ? 1 : 0), pointerType: 'touch', button: 0, isPrimary: true, bubbles: true }) : page.keyboard.up({ charge: ['KeyA', 'KeyK'], parry: ['KeyS', 'KeyL'] }[a][p]))
const over = () => page.locator('.layer.end').isVisible()

try {
  await page.goto(url, { timeout: 90000 })
  await page.locator('.cover.gone').waitFor({ state: 'attached', timeout: 90000 })
  await wait(1200)
  if (what === 'accueil') await shot('accueil')
  if (what === 'menus') {
    for (const [n, name] of [['À deux', 'duel'], ['Parcours', 'parcours'], ['Réglages', 'reglages'], ['Crédits', 'credits']]) {
      await page.getByRole('button', { name: n }).first().click()
      await wait(450)
      await shot(name)
      await page.keyboard.press('Escape')
      await wait(200)
      if (await page.locator('.sheet').count()) problems.push(`panneau ${name} encore ouvert après Échap`)
    }
  }
  if (what === 'reglages') {
    // Chaque réglage est actionné, puis relu dans la sauvegarde
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('noyau-volta:save:v1') ?? '{}'))
    const check = (name, ok, got) => { console.log(ok ? 'OK ' : 'RATE', name, JSON.stringify(got)); if (!ok) problems.push('REGLAGE ' + name) }
    const openSettings = async () => { await page.locator('.home nav .btn').first().click(); await page.locator('.sheet').waitFor() }
    const radio = (n) => page.locator('.seg label').filter({ hasText: n }).click()
    await openSettings()
    await radio('English'); await wait(200)
    let title = await page.locator('.sheet h2').innerText()
    check('langue anglaise', title === 'Settings' && (await page.evaluate(() => document.documentElement.lang)) === 'en', title)
    await radio('Français'); await wait(200)
    title = await page.locator('.sheet h2').innerText()
    check('langue française', title === 'Réglages', title)
    await page.locator('input[type=range]').first().fill('0.3')
    await page.locator('input[type=range]').nth(1).fill('0.2')
    const sw = page.locator('.sw')
    for (let i = 0; i < 3; i++) await sw.nth(i).click()
    await radio('Haute'); await wait(300)
    let v = (await saved()).settings
    check('volumes', v?.effects === 0.3 && v?.ambience === 0.2, [v?.effects, v?.ambience])
    check('son coupé, mouvements réduits, secousses', v?.muted === true && v?.reducedMotion === true && v?.cameraShake === false, [v?.muted, v?.reducedMotion, v?.cameraShake])
    check('qualité', v?.quality === 'high', v?.quality)
    await page.locator('.key').first().click(); await page.keyboard.press('KeyF'); await wait(200)
    v = (await saved()).settings
    check('touche changée', v?.keys?.charge?.[0] === 'KeyF', v?.keys)
    await shot('changes')
    await page.reload(); await page.locator('.cover.gone').waitFor({ state: 'attached', timeout: 90000 }); await wait(800)
    v = (await saved()).settings
    check('conservé après rechargement', v?.keys?.charge?.[0] === 'KeyF' && v?.quality === 'high', [v?.keys?.charge, v?.quality])
    await page.getByRole('button', { name: /À deux/ }).click(); await wait(300)
    await page.locator('.sheet .btn[data-first]').click(); await page.locator('.hud').waitFor(); await wait(3200)
    const state = () => page.locator('.pad.l .charge').evaluate((el) => el.dataset.state ?? '')
    await page.keyboard.down('KeyA'); await wait(350); const old = await state(); await page.keyboard.up('KeyA'); await wait(200)
    await page.keyboard.down('KeyF'); await wait(350); const now = await state(); await page.keyboard.up('KeyF')
    check('nouvelle touche en match, ancienne inactive', old === '' && now === 'on', [old, now])
    await page.keyboard.press('Escape'); await wait(400); await page.locator('.layer .btn').last().click(); await page.locator('.home').waitFor(); await wait(600)
    await openSettings()
    await page.getByRole('button', { name: /touches d.origine/ }).click(); await wait(200)
    v = (await saved()).settings
    check('touches d’origine', v?.keys?.charge?.[0] === 'KeyA', v?.keys)
    await page.getByRole('button', { name: /Effacer progression/ }).click(); await wait(200)
    const asks = await page.locator('.ask').count()
    await page.locator('.ask .btn').first().click(); await wait(150)
    const kept = (await saved()).progress?.cleared
    const start = Number(process.env.GAGNES ?? 0)
    if (!start) problems.push('lancer avec GAGNES=5, sinon le test d’effacement ne prouve rien')
    check('effacement : confirmation demandée, refus respecté', asks === 1 && kept === start, [asks, kept])
    await page.getByRole('button', { name: /Effacer progression/ }).click(); await page.locator('.ask .btn').nth(1).click(); await wait(200)
    const gone = (await saved()).progress?.cleared
    check('effacement confirmé', start > 0 && gone === 0, [start, gone])
    await page.keyboard.press('Escape'); await wait(250)
    const focus = await page.evaluate(() => document.activeElement?.textContent)
    check('Échap ferme après effacement et rend le focus', (await page.locator('.sheet').count()) === 0 && focus === 'Réglages', focus)
    await page.locator('.home nav .btn').nth(2).click(); await wait(250)
    const play = await page.locator('.home .main b').innerText()
    check('bouton de langue de l’accueil', play === 'Play', play)
  }
  if (what === 'arenes') {
    // Chaque arène se charge, se joue quelques secondes et se quitte sans erreur
    for (const [i, name] of ['vonkoro', 'bassam', 'ebrie'].entries()) {
      await page.getByRole('button', { name: /À deux|Two players/ }).click()
      await wait(400)
      await page.locator('.sheet .btn').filter({ has: page.locator('.display') }).nth(i).click()
      await page.locator('.hud').waitFor()
      await wait(4200)
      await down(0, 'charge'); await wait(900)
      await shot(name)
      await up(0, 'charge'); await wait(300)
      await page.keyboard.press('Escape'); await wait(400)
      await page.locator('.layer .btn').last().click()
      await page.locator('.home').waitFor()
      await wait(1500)
    }
  }
  if (what === 'solo') {
    await page.getByRole('button', { name: /^Jouer/ }).click()
    await page.locator('.hud').waitFor()
    await wait(1500)
    await shot('depart')
    let n = 0, shotCharge = false, shotEcho = false, paused = false
    const t0 = Date.now()
    while (!(await over()) && Date.now() - t0 < 150000) {
      await down(0, 'charge')
      const hold = n++ % 3 === 1 ? 1750 : 1150
      if (!shotCharge && n > 1) { await wait(900); await shot('charge'); shotCharge = true; await wait(hold - 900) } else await wait(hold)
      await up(0, 'charge')
      if (hold > 1500 && !shotEcho) { await wait(420); await shot('echo'); shotEcho = true }
      const e = await page.locator('.pad.l .parry').evaluate((el) => (el.dataset.state === 'threat' ? Number(getComputedStyle(el).getPropertyValue('--e')) : 0))
      if (e > 0) { await wait(Math.max(0, e * 1500 - 170)); await down(0, 'parry'); await wait(60); await up(0, 'parry') }
      if (!paused && Date.now() - t0 > 12000) {
        paused = true
        await page.keyboard.press('Escape'); await wait(400); await shot('pause')
        await page.getByRole('button', { name: 'Reprendre' }).click(); await wait(300)
      }
    }
    await wait(700)
    await shot('resultat')
    console.log('RESULTAT', (await page.locator('.layer.end').innerText()).replace(/\n+/g, ' | '))
    await page.getByRole('button', { name: 'Rejouer' }).click()
    await wait(1200)
    if (await over()) problems.push('Rejouer ne relance pas le match')
    console.log('REJOUER ok, chrono', await page.locator('.clock').innerText())
  }
  if (what === 'duel') {
    await page.getByRole('button', { name: /À deux/ }).click()
    await wait(300)
    await page.locator('.sheet .btn[data-first]').click()
    await page.locator('.hud').waitFor()
    await wait(3000)
    let n = 0
    const t0 = Date.now()
    while (!(await over()) && Date.now() - t0 < 120000) {
      await down(1, 'charge'); await wait(300); await down(0, 'charge'); await wait(700)
      if (n === 1) await shot('charge')
      await up(0, 'charge'); await wait(700); await up(1, 'charge'); await wait(150)
      if (n === 0) await shot('echo')
      n++
    }
    await wait(700)
    await shot('resultat')
    console.log('RESULTAT', (await page.locator('.layer.end').innerText()).replace(/\n+/g, ' | '))
  }
} catch (e) {
  problems.push('SCRIPT ' + String(e.message).slice(0, 600))
  await shot('panne')
} finally {
  console.log(problems.length ? 'PROBLEMES\n' + [...new Set(problems)].join('\n') : 'console sans erreur')
  await browser.close()
}
