import { expect, test, type Page } from '@playwright/test'
import { duel, open, playing, watch } from './helpers'

test.describe.configure({ mode: 'parallel' })
test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'parade au clavier'))

const charge = (page: Page, s: 'l' | 'r') => page.locator(`.pad.${s} .charge`)
const parry = (page: Page, s: 'l' | 'r') => page.locator(`.pad.${s} .parry`)
const beat = (page: Page, s: 'l' | 'r', n: number) => page.waitForFunction(([side, k]) => document.querySelector<HTMLElement>(`.pad.${side} .parry`)?.dataset.beat === k, [s, String(n)] as const, { polling: 'raf', timeout: 8000 })

async function start(page: Page) {
  await open(page)
  await duel(page)
  await playing(page)
}
/** Le joueur de gauche envoie un écho sur celui de droite. */
async function echo(page: Page) {
  await page.keyboard.down('KeyA')
  await page.waitForTimeout(1700)
  await page.keyboard.up('KeyA')
}

test('écho : trois temps, parade en pleine charge, renvoi puis second renvoi', async ({ page }) => {
  const problems = watch(page)
  await start(page)
  await echo(page)
  await beat(page, 'r', 1)
  await page.keyboard.down('KeyK')
  await beat(page, 'r', 2)
  await beat(page, 'r', 3)
  await expect(page.locator('.signal.sea')).toHaveAttribute('data-state', 'now')
  await page.keyboard.press('KeyL')
  await page.keyboard.up('KeyK')
  // Renversé : c'est maintenant la gauche qui doit parer
  await beat(page, 'l', 3)
  await page.keyboard.press('KeyS')
  await beat(page, 'r', 3)
  await expect(page.locator('.signal.sea .verdict[data-kind="hit"]')).toBeVisible()
  expect(problems).toEqual([])
})

// Deux poussées pleines d'affilée gagnent la manche : un écho par test
test('parade trop tôt : le bon message', async ({ page }) => {
  await start(page)
  await echo(page)
  await beat(page, 'r', 1)
  await page.keyboard.press('KeyL')
  await expect(page.locator('.signal.sea .verdict')).toHaveAttribute('data-kind', 'early')
})

test('parade trop tard : le bon message', async ({ page }) => {
  await start(page)
  await echo(page)
  await beat(page, 'r', 3)
  await expect(parry(page, 'r')).not.toHaveAttribute('data-beat', /./)
  await page.keyboard.press('KeyL')
  await expect(page.locator('.signal.sea .verdict')).toHaveAttribute('data-kind', 'late')
})

test('feinte sans écho : charge gardée, puis reprise', async ({ page }) => {
  const problems = watch(page)
  await start(page)
  await page.keyboard.down('KeyA')
  await page.waitForTimeout(900)
  await page.keyboard.press('KeyS')
  await expect(parry(page, 'l')).toHaveAttribute('data-state', 'feint')
  await page.keyboard.up('KeyA')
  await expect(charge(page, 'l')).toHaveAttribute('data-state', 'kept')
  // Sans recharger, la charge gardée se perd
  await expect(charge(page, 'l')).not.toHaveAttribute('data-state', 'kept', { timeout: 4000 })
  expect(problems).toEqual([])
})
