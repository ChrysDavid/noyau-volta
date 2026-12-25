import { expect, test, type Page } from '@playwright/test'
import { duel, open, playing, save, watch } from './helpers'

test.describe.configure({ mode: 'parallel' })
test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'parade au clavier'))

type Side = 'l' | 'r'

async function start(page: Page) {
  // Règles de parade, identiques en 2D : bien plus légère, les signes restent à l'heure
  await open(page, save(), '/?render=2d')
  await duel(page)
  await playing(page)
  // Les signes durent moins d'une seconde : ils sont notés à chaque image, même sur un PC chargé
  await page.evaluate(() => {
    const seen = ((window as any).seen = new Set<string>())
    const q = (s: string) => document.querySelector<HTMLElement>(s)
    const note = () => {
      for (const [s, team] of [['l', 'earth'], ['r', 'sea']]) {
        const parry = q(`.pad.${s} .parry`)?.dataset
        seen.add(`${s} parry ${parry?.state}`)
        seen.add(`${s} beat ${parry?.beat}`)
        seen.add(`${s} charge ${q(`.pad.${s} .charge`)?.dataset.state}`)
        seen.add(`${s} signal ${q(`.signal.${team}`)?.dataset.state}`)
        seen.add(`${s} verdict ${q(`.signal.${team} .verdict`)?.dataset.kind}`)
      }
      requestAnimationFrame(note)
    }
    note()
  })
}
const seen = (page: Page, what: string) => page.waitForFunction((w) => (window as any).seen.has(w), what, { timeout: 15_000 })

/** Appuie depuis la page, à l'image même où le temps `n` s'affiche (`gone` : quand il a disparu). */
const press = (page: Page, side: Side, n: number, code: string, gone = false) =>
  page.waitForFunction(
    ([s, k, c, g]) => {
      const w = window as any
      const now = document.querySelector<HTMLElement>(`.pad.${s} .parry`)?.dataset.beat
      if (now === k) w.hit = `${s}${k}`
      if (g ? w.hit !== `${s}${k}` || now : now !== k) return false
      w.hit = ''
      window.dispatchEvent(new KeyboardEvent('keydown', { code: c as string, bubbles: true }))
      setTimeout(() => window.dispatchEvent(new KeyboardEvent('keyup', { code: c as string, bubbles: true })), 60)
      return true
    },
    [side, String(n), code, gone] as const,
    { polling: 'raf', timeout: 15_000 },
  )

/** Le joueur de gauche envoie un écho sur celui de droite. */
async function echo(page: Page) {
  await page.keyboard.down('KeyA')
  await seen(page, 'l charge armed')
  await page.keyboard.up('KeyA')
}

test('écho : trois temps, parade en pleine charge, renvoi puis dissipation', async ({ page }) => {
  const problems = watch(page)
  await start(page)
  await echo(page)
  // Charge tenue dès le départ de l'écho : attendre un temps la ferait arriver trop tard sur un PC chargé
  await page.keyboard.down('KeyK')
  await press(page, 'r', 3, 'KeyL')
  await page.keyboard.up('KeyK')
  // Renversé : c'est maintenant la gauche qui doit parer
  await press(page, 'l', 3, 'KeyS')
  await seen(page, 'r signal now')
  await seen(page, 'l signal now')
  // Seconde parade : l'écho est dissipé, il ne frappe personne
  await page.waitForTimeout(2000)
  expect(await page.evaluate(() => [...(window as any).seen].filter((s) => /verdict (hit|early|late)/.test(s as string)))).toEqual([])
  await expect(page.locator('.pad .parry[data-beat]:not([data-beat=""])')).toHaveCount(0)
  expect(problems).toEqual([])
})

// Deux poussées pleines d'affilée gagnent la manche : un écho par test
test('parade trop tôt : le bon message', async ({ page }) => {
  await start(page)
  await echo(page)
  await press(page, 'r', 1, 'KeyL')
  await seen(page, 'r verdict early')
})

test('parade trop tard : le bon message', async ({ page }) => {
  await start(page)
  await echo(page)
  await press(page, 'r', 3, 'KeyL', true)
  await seen(page, 'r verdict late')
})

test('feinte sans écho : charge gardée, puis perdue', async ({ page }) => {
  const problems = watch(page)
  await start(page)
  await page.keyboard.down('KeyA')
  await page.waitForTimeout(900)
  await page.keyboard.press('KeyS')
  await seen(page, 'l parry feint')
  await page.keyboard.up('KeyA')
  await seen(page, 'l charge kept')
  // Sans recharger, la charge gardée se perd
  await expect(page.locator('.pad.l .charge')).not.toHaveAttribute('data-state', 'kept', { timeout: 8000 })
  expect(problems).toEqual([])
})
