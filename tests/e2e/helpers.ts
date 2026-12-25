import { expect, type Page } from '@playwright/test'

export const KEY = 'noyau-volta:save:v1'

export const save = (over: { settings?: object; progress?: object } = {}) =>
  JSON.stringify({ v: 1, settings: { lang: 'fr', quality: 'low', ...over.settings }, progress: { cleared: 0, introSeen: true, helpSeen: true, ...over.progress }, scores: [] })

/** Erreurs de page et requêtes hors origine, à vérifier vides en fin de test. */
export function watch(page: Page): string[] {
  const problems: string[] = []
  page.on('pageerror', (e) => problems.push('EXCEPTION ' + e.message))
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
  page.on('request', (r) => /^https?:/.test(r.url()) && !r.url().startsWith('http://localhost:4173/') && problems.push('DISTANT ' + r.url()))
  return problems
}

export const ready = (page: Page) => page.locator('.cover.gone').waitFor({ state: 'attached', timeout: 45_000 })
export const saved = (page: Page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), KEY)

/** Ouvre le jeu ; la sauvegarde n'est posée que si aucune n'existe. */
export async function open(page: Page, data: string = save(), url = '/') {
  await page.addInitScript(([k, v]) => { if (!localStorage.getItem(k!)) localStorage.setItem(k!, v!) }, [KEY, data])
  await page.goto(url)
  await ready(page)
}

export async function duel(page: Page, arena = 0) {
  await page.getByRole('button', { name: /À deux|Two players/ }).click()
  await page.locator('.sheet li .btn').nth(arena).click()
  await expect(page.locator('.hud')).toBeVisible()
  await ready(page)
}

export async function quit(page: Page) {
  await page.keyboard.press('Escape')
  await page.locator('.layer .btn').last().click()
  await expect(page.locator('.home')).toBeVisible()
  await ready(page)
}

export const chargeState = (page: Page, side: 'l' | 'r') => page.locator(`.pad.${side} .charge`).evaluate((el) => (el as HTMLElement).dataset.state ?? '')
/** Attend la fin du compte à rebours : le chrono commence à descendre. */
export const playing = (page: Page) => expect(page.locator('.clock')).not.toHaveText('25', { timeout: 15_000 })

/** Aucune 3D possible : le jeu doit passer seul en 2D. */
export const NOGL = { args: ['--mute-audio', '--disable-gpu', '--disable-software-rasterizer', '--disable-3d-apis'] }

/** Temps du jeu accéléré : seuls les horodatages des images sont étirés (le moteur avance au plus 100 ms par image). */
export const fast = (page: Page, k = 4) =>
  page.addInitScript((n) => {
    const raf = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = (cb) => raf((t) => cb(t * n))
  }, k)

/** Le joueur 0 charge, l'autre ne fait rien : duel gagné 2 à 0. `k` : accélération du jeu. */
export async function win(page: Page, k = 4) {
  const end = page.locator('.layer.end')
  const t0 = Date.now()
  while (!(await end.isVisible())) {
    if (Date.now() - t0 > 60_000) throw new Error('match non terminé')
    await page.keyboard.down('KeyA')
    await page.waitForTimeout(1200 / k)
    await page.keyboard.up('KeyA')
    await page.waitForTimeout(280 / k + 30)
  }
  return end
}

/** Réussit le tutoriel en suivant le signe affiché (appuyer, tenir, lâcher, taper). */
export async function lesson(page: Page, limit = 45_000) {
  const done = page.locator('.layer.learned')
  const sign = page.locator('.lesson .sign')
  let held = 0
  const t0 = Date.now()
  // La parade est frappée depuis la page : sur un PC chargé, l'aller-retour du pilote la ferait arriver trop tard
  await page.evaluate(() => {
    let last: string | undefined
    const look = () => {
      const move = document.querySelector<HTMLElement>('.lesson .sign')?.dataset.move
      if (move === 'tap' && last !== 'tap') {
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyS', bubbles: true }))
        setTimeout(() => window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyS', bubbles: true })), 60)
      }
      last = move
      if (!document.querySelector('.layer.learned')) requestAnimationFrame(look)
    }
    look()
  })
  while (!(await done.isVisible())) {
    if (Date.now() - t0 > limit) throw new Error('tutoriel non terminé : ' + (await page.locator('.lesson .say').innerText()))
    const move = await sign.getAttribute('data-move', { timeout: 500 }).catch(() => null)
    const parry = (await page.locator('.steps li.now').innerText({ timeout: 500 }).catch(() => '')).match(/Par/i)
    if (move === 'down' && !parry) {
      if (!held) {
        await page.keyboard.down('KeyA')
        held = Date.now()
      } else if (Date.now() - held > 700) {
        await page.keyboard.up('KeyA')
        held = 0
      }
    } else if (move !== 'held' && held) {
      await page.keyboard.up('KeyA')
      held = 0
    }
    await page.waitForTimeout(25)
  }
}

/** Vrais événements tactiles du navigateur : chaque doigt garde son identifiant. */
export async function fingers(page: Page) {
  const cdp = await page.context().newCDPSession(page)
  const down = new Map<number, { x: number; y: number }>()
  const send = (type: 'touchStart' | 'touchMove') => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...down].map(([id, p]) => ({ id, ...p })) })
  return {
    async press(id: number, selector: string) {
      const b = (await page.locator(selector).boundingBox())!
      down.set(id, { x: b.x + b.width / 2, y: b.y + b.height / 2 })
      await send('touchStart')
    },
    async slide(id: number, x: number, y: number) {
      down.set(id, { x, y })
      await send('touchMove')
    },
    /** Relève un seul doigt : Chromium attend `touchEnd` avec le doigt relevé. */
    async lift(id: number) {
      const p = down.get(id)!
      down.delete(id)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [{ id, ...p }] })
    },
  }
}

export async function fourFingers(page: Page) {
  const state = (s: 'l' | 'r') => chargeState(page, s)
  const f = await fingers(page)
  await f.press(1, '.pad.l .charge')
  await f.press(2, '.pad.r .charge')
  await expect.poll(() => state('l'), { intervals: [50] }).not.toBe('')
  await expect.poll(() => state('r'), { intervals: [50] }).not.toBe('')
  await f.lift(2)
  await expect.poll(() => state('r'), { intervals: [50] }).toBe('')
  expect(await state('l')).not.toBe('')
  await page.waitForTimeout(300)
  await f.press(2, '.pad.r .charge')
  await expect.poll(() => state('r'), { intervals: [50] }).not.toBe('')
  // Le doigt glisse au milieu de l'écran : la charge tient
  await f.slide(1, 400, 150)
  await page.waitForTimeout(150)
  expect(await state('l')).not.toBe('')
  // Parade pendant la charge = feinte, les deux charges s'annulent
  await f.press(3, '.pad.l .parry')
  await f.press(4, '.pad.r .parry')
  await expect.poll(() => state('l'), { intervals: [50] }).toBe('')
  await expect.poll(() => state('r'), { intervals: [50] }).toBe('')
  for (const id of [4, 3, 2, 1]) await f.lift(id)
  await page.waitForTimeout(700)
  await f.press(5, '.pad.r .charge')
  await expect.poll(() => state('r'), { intervals: [50] }).not.toBe('')
  expect(await state('l')).toBe('')
  await f.lift(5)
  await expect.poll(() => state('r'), { intervals: [50] }).toBe('')
}
