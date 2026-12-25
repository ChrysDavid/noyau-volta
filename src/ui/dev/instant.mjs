// Fige le vrai jeu à un instant exact et capture : node src/ui/dev/instant.mjs <dossier> <scene,scene> [LxH,LxH] [3d|2d] [arene]
// Le pilotage tourne dans la page, image par image : aucun délai de Playwright dans le geste.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from '@playwright/test'

const [dir, names, sizes = '1280x720', mode = '3d', arena = 'vonkoro'] = process.argv.slice(2)
const exe = process.env.CHROMIUM ?? join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1243/chrome-win64/chrome.exe')
const touch = !!process.env.TACTILE, calm = !!process.env.CALME, lang = process.env.LANGUE ?? 'fr'
/** Une scène : mode, touches jouées selon l'état, puis la condition d'arrêt. `k(code, bas)` ; `m` : mémoire libre. */
const scenes = {
  // Écho de droite sur le joueur de gauche, à différents temps
  ...Object.fromEntries([1300, 950, 560, 190].map((ms) => [`parer${ms}`, { play: `if (!m.up && s.phase === 'playing') { const p = s.players[1]; if (p.phase === 'idle' && !s.echo && !m.go) { k('KeyK', 1); m.go = 1 } if (p.echoArmed) { k('KeyK', 0); m.up = 1 } }`, stop: `s.echo && s.echo.remainingMs <= ${ms}` }])),
  ...Object.fromEntries([950, 560, 190].map((ms) => [`droite${ms}`, { play: `if (!m.up && s.phase === 'playing') { const p = s.players[0]; if (p.phase === 'idle' && !s.echo && !m.go) { k('KeyA', 1); m.go = 1 } if (p.echoArmed) { k('KeyA', 0); m.up = 1 } }`, stop: `s.echo && s.echo.remainingMs <= ${ms}` }])),
}
const right = `const p = s.players[1]; if (s.phase === 'playing') { if (p.phase === 'idle' && !m.go) { k('KeyK', 1); m.go = 1 } if (p.echoArmed && !m.up) { k('KeyK', 0); m.up = 1 } }`
const tap = (code) => `k('${code}', 1); k('${code}', 0)`
Object.assign(scenes, {
  tenu: { play: `${right} if (s.echo && s.echo.remainingMs <= 200 && !m.t) { m.t = 1; ${tap('KeyS')} }`, stop: `s.echo && s.echo.remainingMs <= 90` },
  renverse: { play: `${right} if (s.echo && s.echo.remainingMs <= 200 && !m.t) { m.t = 1; ${tap('KeyS')} }`, stop: `s.echo?.reversed && s.echo.remainingMs <= 780` },
  renverse190: { play: `${right} if (s.echo && s.echo.remainingMs <= 200 && !m.t) { m.t = 1; ${tap('KeyS')} }`, stop: `s.echo?.reversed && s.echo.remainingMs <= 190` },
  tot: { play: `${right} if (s.echo && s.echo.remainingMs <= 900 && !m.t) { m.t = 1; ${tap('KeyS')} }`, stop: `m.t && s.echo && s.echo.remainingMs <= 480` },
  totRetour: { play: `${right} if (s.echo && s.echo.remainingMs <= 1250 && !m.t) { m.t = 1; ${tap('KeyS')} }`, stop: `m.t && s.echo && s.echo.remainingMs <= 190` },
  encaisse: { play: `${right} if (s.echo) m.vu = s.tick`, stop: `m.vu && !s.echo && s.tick - m.vu > 14` },
  tard: { play: `${right} if (s.echo) m.vu = s.tick; if (m.vu && !s.echo && s.tick - m.vu > 12 && !m.t) { m.t = 1; m.at = s.tick; ${tap('KeyS')} }`, stop: `m.t && s.tick - m.at > 28` },
  rien: { play: `if (s.phase === 'playing' && !m.t) { m.t = 1; m.at = s.tick; ${tap('KeyS')} }`, stop: `m.t && s.tick - m.at > 26` },
  charge190: { play: `${right} if (s.echo && s.echo.remainingMs < 900 && !m.c) { m.c = 1; k('KeyA', 1) }`, stop: `m.c && s.echo && s.echo.remainingMs <= 190` },
  chargePare: { play: `${right} if (s.echo && s.echo.remainingMs < 1300 && !m.c) { m.c = 1; k('KeyA', 1) } if (m.c && s.echo && s.echo.remainingMs <= 200 && !m.t) { m.t = 1; m.at = s.tick; ${tap('KeyS')}; k('KeyA', 0) }`, stop: `m.t && s.tick - m.at > 20` },
  feinter: { play: `if (s.phase === 'playing' && !m.go) { m.go = 1; k('KeyA', 1) }`, stop: `s.players[0].phaseMs > 1100 && s.players[0].phase === 'charging'` },
  charge: { play: `${right} if (s.echo && s.echo.remainingMs < 900 && !m.c) { m.c = 1; k('KeyA', 1) }`, stop: `m.c && s.echo && s.echo.remainingMs <= 480` },
  feinte: { play: `if (s.phase === 'playing') { if (!m.go) { m.go = 1; k('KeyA', 1) } if (s.players[0].phaseMs > 1700 && s.players[0].phase === 'charging' && !m.t) { m.t = 1; m.at = s.tick; ${tap('KeyS')}; k('KeyA', 0) } }`, stop: `m.t && s.tick - m.at > 34` },
})
// Tutoriel : les deux premières étapes sont passées, puis la parade est ratée exprès
const lesson = `const l = window.jeu.session.tutorial; if (l && l.stage !== 'parry' && l.stage !== 'done') l.skip(); if (s.echo?.target === 0 && s.echo.remainingMs > 1400) m.t = 0;`
Object.assign(scenes, {
  tutoApproche: { tuto: 1, play: lesson, stop: `s.echo && s.echo.remainingMs <= 560` },
  tutoTot: { tuto: 1, play: `${lesson} if (s.echo && s.echo.remainingMs <= 1000 && !m.t) { m.t = 1; m.n = (m.n ?? 0) + 1; ${tap('KeyS')} }`, stop: `m.n === 1 && s.echo && s.echo.remainingMs <= 560` },
  tutoEncaisse: { tuto: 1, play: lesson, stop: `window.jeu.session.tutorial?.misses === 1` },
  tutoEssai3: { tuto: 1, play: lesson, stop: `window.jeu.session.tutorial?.misses === 2 && s.echo && s.echo.remainingMs <= 900` },
  tutoEssai5: { tuto: 1, play: lesson, stop: `window.jeu.session.tutorial?.misses === 4 && s.echo && s.echo.remainingMs <= 180` },
})
// Remise à zéro : `then` agit au pire moment (relancer, quitter), puis on attend `wait` ms de temps réel avant de figer
const stun = `if (s.phase === 'playing' && !m.go) { m.go = 1; k('KeyA', 1) } ${right}`
const win = `if (s.phase === 'playing' && s.players[0].phase === 'idle') k('KeyA', 1); if (s.players[0].phase === 'charging' && s.players[0].phaseMs > 1200) k('KeyA', 0);`
const leave = `document.querySelector('.pause').click(); setTimeout(() => [...document.querySelectorAll('.layer .btn')].at(-1).click(), 30)`
const restart = `document.querySelector('.pause').click(); setTimeout(() => document.querySelectorAll('.layer .btn')[1].click(), 30)`
for (const [n, wait] of [['', 60], ['500', 500]]) Object.assign(scenes, {
  [`relanceEcho${n}`]: { play: right, stop: `s.echo && s.echo.remainingMs <= 180`, then: restart, wait },
  [`relanceEtourdi${n}`]: { play: stun, stop: `s.players[0].phase === 'stunned' && s.players[0].phaseMs > 200`, then: restart, wait },
  [`relanceVictoire${n}`]: { play: win, stop: `s.phase === 'match-over' && document.querySelector('.layer.end')`, then: `document.querySelector('.layer.end .btn.main').click()`, wait },
  [`accueilEtourdi${n}`]: { play: stun, stop: `s.players[0].phase === 'stunned' && s.players[0].phaseMs > 200`, then: leave, wait },
  [`accueilVictoire${n}`]: { play: win, stop: `s.phase === 'match-over' && document.querySelector('.layer.end')`, then: `[...document.querySelectorAll('.layer.end .btn')].at(-1).click()`, wait },
})
// Les mêmes instants, sans relancer : ce qui doit disparaître
Object.assign(scenes, {
  avantEtourdi: { play: stun, stop: scenes.relanceEtourdi.stop },
  avantVictoire: { play: win, stop: scenes.relanceVictoire.stop },
  neuf: { play: '', stop: `s.phase === 'countdown' && s.tick >= 4` },
})
// Après une manche et au résultat. GAGNES : défis déjà gagnés ; SCORES : [["Kofi",2140],…]
const shownFor = (n) => `document.querySelector('.layer.end') && (m.f = (m.f ?? 0) + 1) > ${n}`
const winRight = win.replaceAll('players[0]', 'players[1]').replaceAll('KeyA', 'KeyK')
Object.assign(scenes, {
  finManche: { play: win, stop: `s.phase === 'round-over' && s.phaseRemainingMs < 1500` },
  enjeu: { play: win, stop: `s.phase === 'countdown' && s.round === 2 && s.phaseRemainingMs < 1900` },
  decisive: { play: `if (s.players[0].roundsWon) { ${winRight} } else { ${win} }`, stop: `s.phase === 'countdown' && s.round === 3 && s.phaseRemainingMs < 1900` },
  finMatch: { play: win, stop: `s.phase === 'match-over' && (m.f = (m.f ?? 0) + 1) > 40` },
  duelResultat: { play: win, stop: shownFor(100) },
  duelSerie: { play: `if (s.phase === 'match-over' && !m.n && document.querySelector('.layer.end')) { m.n = 1; m.f = 0; document.querySelector('.layer.end .btn.main').click() } ${win}`, stop: `m.n && ${shownFor(100)}` },
  soloGagne: { solo: 1, dort: 1, play: win, stop: shownFor(100) },
  soloPerdu: { solo: 1, play: '', stop: shownFor(100) },
  // Le vrai robot, sans y toucher : l'écho qu'il envoie, à mi-chemin puis au dernier temps
  robotEcho: { solo: 1, play: '', stop: `s.echo?.target === 0 && s.echo.remainingMs <= 560` },
  robotPare: { solo: 1, play: '', stop: `s.echo?.target === 0 && s.echo.remainingMs <= 180` },
  standGagne: { stand: 0, dort: 1, play: win, stop: shownFor(100) },
  standDuel: { stand: 1, play: win, stop: shownFor(100) },
  // Le défi suivant ouvre une autre arène (GAGNES=2 ou 5)
  ...Object.fromEntries([60, 500, 2500].map((wait) => [`areneSuivante${wait}`, { solo: 1, dort: 1, play: win, stop: scenes.relanceVictoire.stop, then: `document.querySelector('.layer.end .btn.main').click()`, wait }])),
})
const browser = await chromium.launch({ executablePath: exe, headless: false, args: ['--headless=new', '--mute-audio', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] })
mkdirSync(dir, { recursive: true })
try {
  for (const size of sizes.split(',')) {
    const [width, height] = size.split('x').map(Number)
    const ctx = await browser.newContext({ viewport: { width, height }, locale: lang === 'en' ? 'en-GB' : 'fr-FR', hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1 })
    await ctx.addInitScript(([lang, calm, cleared, scores]) => {
      localStorage.setItem('noyau-volta:save:v1', JSON.stringify({ v: 1, settings: { lang, reducedMotion: calm, quality: 'medium' }, progress: { cleared, introSeen: true, helpSeen: true }, scores: scores.map(([alias, points], i) => ({ alias, points, mode: 'solo', at: Date.now() - 1000 * i - 1000 })) }))
      // Le jeu demande chaque image ici : on peut les retenir
      const raf = window.requestAnimationFrame.bind(window)
      // Deux vraies images du navigateur, puis 40 ms : une transition instantanée a le temps de finir
      window.poser = (fn) => raf(() => raf(() => setTimeout(fn, 40)))
      window.requestAnimationFrame = (cb) => raf((t) => (window.gel ? undefined : cb(t)))
    }, [lang, calm, +(process.env.GAGNES ?? 6), JSON.parse(process.env.SCORES ?? '[]')])
    const page = await ctx.newPage()
    page.on('pageerror', (e) => console.log('EXCEPTION', e.message))
    page.on('console', (m) => m.type() === 'error' && console.log('erreur', m.text().slice(0, 300)))
    for (const name of names.split(',')) {
      const sc = scenes[name]
      if (!sc) { console.log('scène inconnue', name); continue }
      await page.goto(`http://localhost:5181/src/ui/dev/app.html?${mode === '2d' ? 'render=2d&' : ''}${sc.dort ? 'robot=dort' : ''}${sc.stand === undefined ? '' : '#stand'}`, { timeout: 90000 })
      await page.locator('.cover.gone').waitFor({ state: 'attached', timeout: 90000 })
      if (sc.tuto) await page.getByRole('button', { name: /^Tutoriel|^Tutorial/ }).click()
      else if (sc.stand !== undefined) await page.locator('.home .stand .modes .btn').nth(sc.stand).click()
      else if (sc.solo) await page.locator('.home .modes .main').click()
      else {
        await page.getByRole('button', { name: /^À deux|^Two players/ }).first().click()
        await page.locator('.sheet li .btn').nth(['vonkoro', 'bassam', 'ebrie'].indexOf(arena)).click()
      }
      await page.locator('.hud').waitFor()
      const info = await page.evaluate(([play, stop, then, wait]) => new Promise((done) => {
        const m = {}, k = (code, down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code.slice(3).toLowerCase(), bubbles: true }))
        const run = new Function('s', 'm', 'k', play), end = new Function('s', 'm', `return ${stop}`)
        const off = window.jeu.session.onFrame((s) => {
          run(s, m, k)
          if (!end(s, m)) return
          off()
          if (then) {
            new Function(then)()
            return setTimeout(() => { window.gel = true; window.poser(() => { document.getAnimations().forEach((a) => a.pause()); const n = window.jeu.session.state; done(JSON.stringify({ tick: n.tick, phase: n.phase })) }) }, wait + 30)
          }
          window.gel = true
          // Deux images du navigateur pour poser l'état, puis tout s'arrête
          window.poser(() => { document.getAnimations().forEach((a) => a.pause()); done(JSON.stringify({ echo: s.echo?.remainingMs, phase: s.players.map((p) => p.phase) })) })
        })
        setTimeout(() => done('jamais atteint'), 60000)
      }), [sc.play, sc.stop, sc.then ?? '', sc.wait ?? 0])
      const path = join(dir, `${name}-${mode}-${size}${touch ? '-tactile' : ''}${lang === 'en' ? '-en' : ''}${calm ? '-calme' : ''}.png`)
      await page.screenshot({ path })
      console.log(path, info)
    }
    await ctx.close()
  }
} finally {
  await browser.close()
}
