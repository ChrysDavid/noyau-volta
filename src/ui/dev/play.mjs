// Joue le vrai jeu et capture les écrans : node src/ui/dev/play.mjs <dossier> <accueil|menus|reglages|arenes|intro|tutoriel|scores|stand|depart|manche|solo|duel> <LxH> [tactile] [url]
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
if (process.env.SCORES) await page.addInitScript((n) => {
  if (localStorage.getItem('noyau-volta:save:v1')) return
  const names = ['Awa', 'Kofi', 'Mariam', '', 'Yao', 'Nadège', 'Ibrahim', 'Adjoua', '', 'Serge']
  const scores = names.slice(0, n).map((alias, i) => ({ alias, points: [3420, 2890, 2450, 2100, 1980, 1620, 1240, 900, 640, 500][i], mode: ['booth', 'solo', 'duel'][i % 3], at: Date.now() - (i + 1) * 60000 }))
  localStorage.setItem('noyau-volta:save:v1', JSON.stringify({ v: 1, settings: {}, progress: { cleared: 4, introSeen: true, helpSeen: true }, scores }))
}, Number(process.env.SCORES))
if (process.env.GAGNES) await page.addInitScript(([n, q]) => localStorage.getItem('noyau-volta:save:v1') ?? localStorage.setItem('noyau-volta:save:v1', JSON.stringify({ v: 1, settings: q ? { quality: q } : {}, progress: { cleared: n, introSeen: true, helpSeen: true }, scores: [] })), [Number(process.env.GAGNES), process.env.QUALITE])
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
    for (const [n, name] of [['À deux', 'duel'], ['Parcours', 'parcours'], ['Scores du jour', 'scores'], ['Réglages', 'reglages'], ['Crédits', 'credits']]) {
      await page.getByRole('button', { name: n }).first().click()
      await wait(450)
      await shot(name)
      if (name === 'reglages') { await page.locator('.sheet .body').evaluate((e) => e.scrollTo(0, e.scrollHeight)); await wait(200); await shot(name + '-bas') }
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
    await page.locator('.home nav .btn').last().click(); await wait(250)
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
  if (what === 'intro') {
    // Premier lancement complet : l'introduction s'enchaîne seule avec le tutoriel
    await page.getByRole('button', { name: /^Jouer|^Play/ }).click()
    const t0 = Date.now()
    const shots = (process.env.INSTANTS ?? '600,3000,5400').split(',').map(Number)
    for (const ms of shots) { await wait(Math.max(0, ms - (Date.now() - t0))); await shot(String(ms).padStart(4, '0')) }
    await page.locator('.lesson').waitFor({ timeout: 15000 })
    console.log('introduction puis tutoriel en', ((Date.now() - t0) / 1000).toFixed(1), 's')
    await wait(400); await shot('tutoriel')
  }
  if (what === 'tutoriel') {
    // Joue le tutoriel en lisant seulement ce qui est affiché, comme un joueur
    const t0 = Date.now()
    await page.getByRole('button', { name: /^Jouer|^Play/ }).click()
    await page.locator('.film').waitFor()
    await wait(300)
    await page.locator('.film .btn').click()
    await page.locator('.lesson').waitFor()
    const read = () => page.evaluate(() => {
      const s = document.querySelector('.sign'), w = document.querySelector('.words')
      return { move: s?.dataset.move, threat: Number(getComputedStyle(s ?? document.body).getPropertyValue('--e') || 0), words: w?.textContent, end: !!document.querySelector('.layer') }
    })
    let held = false, last = '', n = 0, missed = !process.env.RATER
    while (Date.now() - t0 < 60000) {
      const r = await read()
      if (r.end) break
      if (r.words !== last) {
        last = r.words
        console.log(`${((Date.now() - t0) / 1000).toFixed(1)} s  ${r.move}  « ${r.words} »  ${r.words.trim().split(/\s+/).length} mots`)
        // Une capture prend jusqu'à une seconde : jamais pendant un geste minuté, sauf si CLICHE le demande
        n++
        if ((process.env.CLICHE ?? 'down,ok,still').split(',').includes(r.move) && !(r.threat > 0 && !process.env.CLICHE)) { await wait(120); await shot(`${String(n).padStart(2, '0')}-${r.move}`) }
      }
      if (r.move === 'down' && !held) { await wait(250); await down(0, 'charge'); held = true; if (!missed) { missed = true; await wait(300); await up(0, 'charge'); held = false } }
      if (r.move === 'up' && held) { await wait(120); await up(0, 'charge'); held = false }
      if (r.move === 'tap') { await down(0, 'parry'); await wait(60); await up(0, 'parry'); await wait(200) }
      await wait(16)
    }
    await wait(900)
    await shot('fin')
    console.log('FIN', (await page.locator('.layer').innerText()).replace(/\n+/g, ' | '), `en ${((Date.now() - t0) / 1000).toFixed(1)} s`)
    console.log('sauvegarde', JSON.stringify(await page.evaluate(() => JSON.parse(localStorage.getItem('noyau-volta:save:v1') ?? '{}').progress)))
    await page.locator('.layer .btn.main').click()
    await page.locator('.clock').waitFor()
    await wait(1500)
    await shot('match')
  }
  if (what === 'scores') {
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('noyau-volta:save:v1') ?? '{}').scores ?? [])
    const before = (await saved()).length
    const check = (name, ok, got) => { console.log(ok ? 'OK ' : 'RATE', name, JSON.stringify(got)); if (!ok) problems.push(name) }
    const finish = async () => { const t0 = Date.now(); while (!(await over()) && Date.now() - t0 < 120000) { await down(0, 'charge'); await wait(1300); await up(0, 'charge'); await wait(60) } await wait(1300) }
    await page.getByRole('button', { name: /Scores du jour/ }).click(); await wait(500); await shot('liste'); await page.keyboard.press('Escape'); await wait(300)
    await page.getByRole('button', { name: /À deux/ }).click(); await wait(300); await page.locator('.sheet li .btn').first().click(); await page.locator('.hud').waitFor()
    await finish(); await shot('resultat')
    await page.locator('.points .btn').click(); await wait(500); await shot('signer')
    await page.locator('#alias').fill(''); await page.keyboard.type('Kalsa'); await wait(150); await shot('saisie')
    check('les touches de jeu s’écrivent dans l’alias', (await page.locator('#alias').inputValue()) === 'Kalsa', await page.locator('#alias').inputValue())
    await page.keyboard.press('Enter'); await wait(500); await shot('signe')
    let list = await saved()
    check('un seul score ajouté, avec alias', list.length === before + 1 && list.filter((e) => e.alias === 'Kalsa').length === 1, list.length)
    await page.keyboard.press('Escape'); await wait(400); await shot('retour')
    check('focus sur le bouton principal après signature', await page.evaluate(() => document.activeElement?.classList.contains('main')), await page.evaluate(() => document.activeElement?.textContent))
    await page.locator('.layer .btn.main').click(); await wait(500)
    check('rejouer après signature n’ajoute rien', (await saved()).length === before + 1, (await saved()).length)
    await finish()
    await page.locator('.layer .btn.main').click(); await wait(500)
    list = await saved()
    check('rejouer sans signer garde le score sans alias', list.length === before + 2 && list.some((e) => !e.alias && Date.now() - e.at < 5000), list.length)
    await finish()
    await page.locator('.layer .btn').last().click(); await page.locator('.home').waitFor(); await wait(400)
    check('quitter sans signer garde le score', (await saved()).length === before + 3, (await saved()).length)
  }
  if (what === 'stand') {
    await page.getByRole('button', { name: 'Mode stand' }).click(); await wait(900); await shot('accueil')
    const t0 = Date.now()
    await page.locator('.show').waitFor({ timeout: 25000 }); console.log('démonstration après', ((Date.now() - t0) / 1000).toFixed(1), 's')
    for (const k of ['charge', 'echo', 'parry']) { await page.locator('.show .words').filter({ hasText: { charge: 'relâche', echo: 'revient', parry: 'Pare' }[k] }).waitFor({ timeout: 9000 }); await wait(k === 'charge' ? 500 : 2300); await shot('demo-' + k) }
    await page.locator('.show').waitFor({ state: 'detached', timeout: 15000 }); console.log('retour au titre après', ((Date.now() - t0) / 1000).toFixed(1), 's')
    await page.getByRole('button', { name: /Un joueur/ }).click(); await page.locator('.hud').waitFor()
    const end = async () => { const t = Date.now(); while (!(await over()) && Date.now() - t < 120000) { await down(0, 'charge'); await wait(1250); await up(0, 'charge'); await wait(60) } }
    await end(); await wait(900); await shot('resultat')
    console.log('RESULTAT', (await page.locator('.layer.end').innerText()).replace(/\n+/g, ' | '))
    await page.locator('.layer .btn.main').click(); await wait(1500); console.log('match suivant : arène', await page.evaluate(() => document.querySelector('.hud .sea small')?.textContent))
    await end(); await wait(12500); await shot('retour-proche')
    const t1 = Date.now(); await page.locator('.home').waitFor({ timeout: 25000 }); console.log('retour à l’accueil seul,', ((Date.now() - t1) / 1000 + 13.4).toFixed(0), 's environ après la fin')
    await wait(900); await shot('accueil-suivant')
    console.log('scores', JSON.stringify(await page.evaluate(() => JSON.parse(localStorage.getItem('noyau-volta:save:v1') ?? '{}').scores)))
    await page.getByRole('button', { name: 'Quitter le mode stand' }).click(); await wait(500); console.log('adresse', page.url())
  }
  if (what === 'depart') {
    // Le compte à rebours et la première seconde, cadrés avec le vrai affichage
    await page.getByRole('button', { name: /^Jouer|^Play/ }).click()
    await page.locator('.hud').waitFor()
    for (const ms of (process.env.INSTANTS ?? '900,1100,1500').split(',')) { await wait(Number(ms)); await shot('t' + ms) }
  }
  if (what === 'manche') {
    // Fin de manche avec le vrai affichage : perdue sans rien faire, puis gagnée
    await page.getByRole('button', { name: /^Jouer|^Play/ }).click()
    const won = (n) => page.waitForFunction((n) => document.querySelectorAll('.pips i.won').length >= n, n, { timeout: 60000 })
    await won(1); await wait(900); await shot('perdue')
    let stop = false
    const play = (async () => { for (let i = 0; !stop && i < 40; i++) { await down(0, 'charge'); await wait(i % 2 ? 1150 : 1750); await up(0, 'charge'); await wait(60) } })()
    await won(2); await wait(900); await shot('gagnee'); stop = true; await play
  }
  if (what === 'solo') {
    await page.getByRole('button', { name: /^Jouer/ }).click()
    await page.locator('.hud').waitFor()
    await wait(1500)
    await shot('depart')
    let n = 0, shotCharge = false, shotEcho = false, paused = false, shotRound = false
    const t0 = Date.now()
    while (!(await over()) && Date.now() - t0 < 150000) {
      await down(0, 'charge')
      const hold = n++ % 3 === 1 ? 1750 : 1150
      if (!shotCharge && n > 1) { await wait(900); await shot('charge'); shotCharge = true; await wait(hold - 900) } else await wait(hold)
      await up(0, 'charge')
      if (hold > 1500 && !shotEcho) { await wait(420); await shot('echo'); shotEcho = true }
      const e = await page.locator('.pad.l .parry').evaluate((el) => (el.dataset.state === 'threat' ? Number(getComputedStyle(el).getPropertyValue('--e')) : 0))
      if (e > 0) { await wait(Math.max(0, e * 1500 - 170)); await down(0, 'parry'); await wait(60); await up(0, 'parry') }
      if (!shotRound && (await page.locator('.pips i.won').count())) { await wait(500); await shot('manche'); shotRound = true }
      if (!paused && Date.now() - t0 > 12000 && !(await over())) {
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
