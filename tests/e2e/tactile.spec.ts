import { expect, test } from '@playwright/test'
import { duel, fourFingers, open, playing, watch } from './helpers'

test.beforeEach(({}, info) => test.skip(info.project.name !== 'phone', 'écran tactile'))

test('quatre doigts, deux joueurs, doigt qui glisse hors du bouton', async ({ page }) => {
  const problems = watch(page)
  await open(page)
  await duel(page)
  await playing(page)
  await fourFingers(page)
  expect(problems).toEqual([])
})
