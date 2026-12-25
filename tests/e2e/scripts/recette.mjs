// Recette QA-002 et QA-003 sur build réel : node tests/e2e/scripts/recette.mjs <dist> <3d|2d> [premier,solo,duel]
import { join } from 'node:path'
import { CAPTURES, URL_APP, duel, fast, launch, quit, ready, save, saved, say, seed, serve, watch } from './lib.mjs'

const [dist, mode = '3d', parts = 'premier,solo,duel'] = process.argv.slice(2)
const stop = await serve(dist)
const browser = await launch(mode)
const log = []
const shot = (page, n) => page.screenshot({ path: join(CAPTURES, `v3-${mode}-${n}.png`) })
const sec = (t0) => ((Date.now() - t0) / 1000).toFixed(1) + ' s'
const flush = (t) => { say(`-- console (${t}) :`, log.length ? [...new Set(log)].slice(0, 8) : 'rien'); log.length = 0 }
const run = async (name, fn) => { try { await fn() } catch (e) { say(name, 'PANNE', e.message.split('\n').slice(0, 2).join(' ')) } flush(name) }

async function open(data, k = 1, viewport = { width: 1280, height: 720 }) {
  const context = await browser.newContext({ viewport })
  await seed(context, data)
  await context.addInitScript(pilot)
  if (k > 1) await fast(context, k)
  const page = await context.newPage()
  watch(page, log)
  await page.goto(URL_APP); await ready(page)
  return { context, page }
}
/** Dans la page : note les bandeaux et les signes à chaque image ; frappe la parade au troisième temps si `window.auto` le demande. */
function pilot() {
  const w = window, seen = (w.seen = []), last = {}
  w.auto = {}
  const tap = (code) => { dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true })); setTimeout(() => dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true })), 60) }
  const note = (k, v) => { if (last[k] !== v) { last[k] = v; if (v) seen.push(k + ' ' + v.replace(/\n+/g, ' / ')) } }
  const look = () => {
    const q = (s) => document.querySelector(s)
    note('centre', q('.centre')?.textContent?.trim())
    for (const [s, team, code] of [['l', 'earth', 'KeyS'], ['r', 'sea', 'KeyL']]) {
      const beat = q(`.pad.${s} .parry`)?.dataset.beat
      if (beat === '3' && last[s + ' beat'] !== '3' && w.auto[s]) { tap(code); w.auto.n = (w.auto.n ?? 0) + 1 }
      note(s + ' beat', beat)
      note(s + ' signe', q(`.signal.${team}`)?.dataset.state)
      note(s + ' verdict', q(`.signal.${team} .verdict`)?.firstChild?.textContent?.trim())
    }
    const move = q('.lesson .sign')?.dataset.move
    if (move === 'tap' && last.tap !== 'tap') tap('KeyS')
    last.tap = move
    requestAnimationFrame(look)
  }
  addEventListener('DOMContentLoaded', look)
}
/** Bandeaux de fin de manche vus et signes affichés. */
async function report(page, name) {
  const seen = await page.evaluate(() => window.seen.splice(0))
  const n = (re) => seen.filter((x) => re.test(x)).length
  say(name, 'manches :', JSON.stringify([...new Set(seen.filter((x) => /^centre .*(\/|Manche)/.test(x)))]))
  say(name, `signes G beat3 ${n(/^l beat 3/)} now ${n(/^l signe now/)} | D beat3 ${n(/^r beat 3/)} now ${n(/^r signe now/)} | verdicts`, JSON.stringify([...new Set(seen.filter((x) => / verdict /.test(x)))]))
}
const play = (page) => page.locator('.home .main').click()
const sayText = (page) => page.locator('.lesson .say').innerText().catch(() => '')

/** Suit le signe du tutoriel. */
async function lesson(page, seen = []) {
  const done = page.locator('.layer.learned'); let held = 0; const t0 = Date.now()
  while (!(await done.isVisible())) {
    const txt = await sayText(page)
    if (txt && seen.at(-1) !== txt) seen.push(txt)
    if (Date.now() - t0 > 60_000) throw new Error('tutoriel bloqué : ' + seen.slice(-4).join(' / '))
    const move = await page.locator('.lesson .sign').getAttribute('data-move', { timeout: 500 }).catch(() => null)
    const parry = /Par/i.test(await page.locator('.steps li.now').innerText({ timeout: 500 }).catch(() => ''))
    if (move === 'down' && !parry) {
      if (!held) { await page.keyboard.down('KeyA'); held = Date.now() } else if (Date.now() - held > 700) { await page.keyboard.up('KeyA'); held = 0 }
    } else if (move !== 'held' && held) { await page.keyboard.up('KeyA'); held = 0 }
    await page.waitForTimeout(25)
  }
  return seen
}

/** Match : le joueur 0 charge et pare ; en duel `echo`, le joueur 1 tient jusqu'à l'écho. */
async function fight(page, k, { idle = false, echo = false } = {}) {
  const end = page.locator('.layer.end'); const t0 = Date.now(); let n = 0, reversed = false
  await page.evaluate((duo) => { window.auto = { l: true, r: duo } }, echo)
  const guard = async () => { if (/renvers|reversed/i.test((await page.locator('.word').allInnerTexts().catch(() => [])).join(' '))) reversed = true }
  while (!(await end.isVisible())) {
    if (Date.now() - t0 > 120_000) throw new Error('match non terminé, chrono ' + (await page.locator('.clock').innerText()))
    if (idle) { await page.waitForTimeout(500); continue }
    if (echo) await page.keyboard.down('KeyK')
    await page.keyboard.down('KeyA')
    const hold = (n++ % 3 === 1 ? 1750 : 1150) / k
    const until = Date.now() + hold
    while (Date.now() < until) await page.waitForTimeout(20)
    await page.keyboard.up('KeyA')
    if (echo) { await page.waitForTimeout(600 / k); await page.keyboard.up('KeyK') }
    const rest = Date.now() + (echo ? 2200 : 500) / k
    while (Date.now() < rest) { await guard(); await page.waitForTimeout(15) }
  }
  return { text: (await end.innerText()).replace(/\n+/g, ' | '), reversed, parried: await page.evaluate(() => window.auto.n ?? 0) }
}

if (parts.includes('premier')) {
  await run('premier', async () => {
    const { context, page } = await open(save({ progress: { introSeen: false, helpSeen: false } }))
    const t0 = Date.now()
    await play(page); await page.locator('.film').waitFor()
    await page.waitForTimeout(3800); await shot(page, 'intro')
    await page.locator('.lesson').waitFor({ timeout: 20_000 })
    say('Intro regardée jusqu’au bout :', sec(t0))
    const t1 = Date.now()
    await page.waitForTimeout(600); await shot(page, 'tutoriel')
    const seen = await lesson(page)
    say('Tutoriel réussi en', sec(t1), '| consignes :', seen.join(' / '))
    await page.waitForTimeout(700); await shot(page, 'tutoriel-fin')
    await page.locator('.layer .btn.main').click(); await ready(page)
    say('Après « Jouer » : chrono', await page.locator('.clock').count(), '| adversaire', await page.locator('.side.sea small').innerText(), '| sauvegarde', JSON.stringify((await saved(page)).progress))
    await quit(page)
    await page.getByRole('button', { name: 'Crédits' }).click(); await page.getByRole('button', { name: /intro/i }).click()
    await page.locator('.film').waitFor(); await page.keyboard.press('Escape'); await page.waitForTimeout(800); await ready(page)
    say('Intro revue depuis les crédits puis Échap : accueil', await page.locator('.home').count(), '| film', await page.locator('.film').count())
    await context.close()
  })
  await run('tutoriel raté', async () => {
    const { context, page } = await open(save({ progress: { helpSeen: false } }))
    await play(page); await page.locator('.lesson').waitFor(); await ready(page); await page.waitForTimeout(800)
    const got = []
    const attempt = async (label, hold) => { await page.keyboard.down('KeyA'); await page.waitForTimeout(hold); if (hold > 2000) got.push(label + ' : ' + (await sayText(page))); await page.keyboard.up('KeyA'); await page.waitForTimeout(250); if (hold <= 2000) got.push(label + ' : ' + (await sayText(page))); await page.waitForTimeout(1500) }
    await attempt('appui trop court', 80)
    await attempt('tenu trop longtemps', 3000)
    await attempt('réussite étape 1', 900)
    await page.keyboard.press('KeyS'); await page.waitForTimeout(250); got.push('parade hors de propos : ' + (await sayText(page)))
    say(got.join(' || '))
    await shot(page, 'tutoriel-rate')
    // Étape parade : on laisse passer un écho, puis on pare trop tôt
    while ((await page.locator('.steps li.done').count()) < 2) {
      await page.keyboard.down('KeyA'); await page.waitForTimeout(1800); await page.keyboard.up('KeyA'); await page.waitForTimeout(2600)
    }
    await page.locator('.lesson .sign[data-threat]').waitFor({ timeout: 20_000 })
    await page.keyboard.press('KeyS'); await page.waitForTimeout(350); say('Parade trop tôt :', await sayText(page))
    await page.waitForTimeout(3000); say('Après l’écho manqué :', await sayText(page))
    await lesson(page)
    say('Tutoriel fini après les erreurs ; helpSeen', (await saved(page)).progress.helpSeen)
    await context.close()
  })
  await run('passer', async () => {
    const { context, page } = await open(save({ progress: { introSeen: false, helpSeen: false } }))
    await play(page); await page.locator('.film .btn').click(); await page.locator('.lesson .skip').click()
    await page.locator('.clock').waitFor()
    say('Passer intro + tutoriel : match lancé,', JSON.stringify((await saved(page)).progress))
    await context.close()
  })
}

if (parts.includes('solo')) {
  for (const [cleared, arena] of [[0, 'vonkoro'], [3, 'bassam'], [6, 'ebrie']]) {
    await run('solo ' + arena, async () => {
      const { context, page } = await open(save({ progress: { cleared } }), 3)
      await play(page); await page.locator('.hud').waitFor(); await ready(page); await page.waitForTimeout(1500)
      await page.keyboard.press('Escape'); const frozen = await page.locator('.clock').innerText(); await page.waitForTimeout(900)
      say(arena, 'pause :', await page.getByRole('dialog').count(), 'chrono', frozen, '->', await page.locator('.clock').innerText())
      await page.getByRole('button', { name: 'Reprendre' }).click()
      let r, tries = 0
      do {
        if (tries) { await page.locator('.layer.end .btn.main').click(); await page.locator('.layer.end').waitFor({ state: 'hidden' }) }
        r = await fight(page, 3)
      } while (!r.text.startsWith('Victoire') && ++tries < 3)
      await page.waitForTimeout(900); await shot(page, `solo-${arena}-resultat`)
      await report(page, arena)
      say(arena, `essais ${Math.min(tries + 1, 3)} | parades tentées ${r.parried} | écho renversé vu ${r.reversed} |`, r.text.slice(0, 260))
      if (r.text.startsWith('Victoire')) {
        await page.getByRole('button', { name: /Défi suivant/ }).click(); await page.locator('.layer.end').waitFor({ state: 'hidden' }); await ready(page)
        say(arena, 'défi suivant : adversaire', await page.locator('.side.sea small').innerText())
      } else {
        await page.locator('.layer.end .btn.main').click(); await page.locator('.layer.end').waitFor({ state: 'hidden' })
        say(arena, 'revanche : manches remises à', await page.locator('.pips i.won').count())
      }
      // Défaite : personne ne joue
      const d = await fight(page, 3, { idle: true })
      say(arena, 'sans jouer :', d.text.slice(0, 160))
      await page.waitForTimeout(700); await shot(page, `solo-${arena}-defaite`)
      const before = (await saved(page)).progress.cleared
      await page.close()
      const again = await context.newPage(); watch(again, log); await again.goto(URL_APP); await ready(again)
      say(arena, 'après fermeture : défis gagnés', before, '->', (await saved(again)).progress.cleared, '| classement', (await saved(again)).scores.length)
      await context.close()
    })
  }
}

if (parts.includes('duel')) {
  for (const [i, arena] of ['vonkoro', 'bassam', 'ebrie'].entries()) {
    await run('duel ' + arena, async () => {
      const { context, page } = await open(save({ progress: { cleared: 9 } }), 2)
      await duel(page, i); await page.waitForTimeout(2500)
      await page.keyboard.down('KeyA'); await page.waitForTimeout(500); await shot(page, `duel-${arena}-jeu`); await page.keyboard.up('KeyA')
      const r = await fight(page, 2, { echo: true })
      say(arena, `parades tentées ${r.parried} | écho renversé vu ${r.reversed} |`, r.text.slice(0, 260))
      await page.waitForTimeout(900); await shot(page, `duel-${arena}-resultat`)
      await report(page, arena)
      await page.locator('.layer.end .btn.main').click(); await page.locator('.layer.end').waitFor({ state: 'hidden' })
      say(arena, 'revanche : manches remises à', await page.locator('.pips i.won').count(), '| canvas 2D', await page.locator('canvas[data-rendu]').count())
      await quit(page)
      await context.close()
    })
  }
}
await browser.close(); await stop()
