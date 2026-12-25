import { expect, test, type Page } from '@playwright/test'
import { chargeState, duel, open, playing, watch } from './helpers'

test.beforeEach(({}, info) => test.skip(info.project.name !== 'phone', 'écran tactile'))

/** Vrais événements tactiles du navigateur : chaque doigt garde son identifiant. */
async function fingers(page: Page) {
  const cdp = await page.context().newCDPSession(page)
  const down = new Map<number, { x: number; y: number }>()
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel') =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...down].map(([id, p]) => ({ id, ...p })) })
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

test('quatre doigts, deux joueurs, doigt qui glisse hors du bouton', async ({ page }) => {
  const problems = watch(page)
  await open(page)
  await duel(page)
  await playing(page)
  const f = await fingers(page)
  await f.press(1, '.pad.l .charge')
  await f.press(2, '.pad.r .charge')
  await expect.poll(() => chargeState(page, 'l'), { intervals: [50] }).not.toBe('')
  await expect.poll(() => chargeState(page, 'r'), { intervals: [50] }).not.toBe('')
  await f.lift(2)
  await expect.poll(() => chargeState(page, 'r'), { intervals: [50] }).toBe('')
  expect(await chargeState(page, 'l')).not.toBe('')
  await page.waitForTimeout(300)
  await f.press(2, '.pad.r .charge')
  await expect.poll(() => chargeState(page, 'r'), { intervals: [50] }).not.toBe('')
  // Le doigt glisse au milieu de l'écran : la charge tient
  await f.slide(1, 400, 150)
  await page.waitForTimeout(150)
  expect(await chargeState(page, 'l')).not.toBe('')
  // Troisième et quatrième doigts : parade pendant la charge = feinte, les deux charges s'annulent
  await f.press(3, '.pad.l .parry')
  await f.press(4, '.pad.r .parry')
  await expect.poll(() => chargeState(page, 'l'), { intervals: [50] }).toBe('')
  await expect.poll(() => chargeState(page, 'r'), { intervals: [50] }).toBe('')
  for (const id of [4, 3, 2, 1]) await f.lift(id)
  // Plus aucun doigt : rien ne doit rester enfoncé
  await page.waitForTimeout(700)
  await f.press(5, '.pad.r .charge')
  await expect.poll(() => chargeState(page, 'r'), { intervals: [50] }).not.toBe('')
  expect(await chargeState(page, 'l')).toBe('')
  await f.lift(5)
  await expect.poll(() => chargeState(page, 'r'), { intervals: [50] }).toBe('')
  expect(problems).toEqual([])
})
