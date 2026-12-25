import { expect, test } from 'vitest'
import { createEngine } from '@/game/core'
import type { PlayerAction } from '@/contracts'

const hold: PlayerAction = { player: 0, type: 'chargeStart' }
const run = (e: ReturnType<typeof createEngine>, n: number) => {
  for (let i = 0; i < n; i++) e.step([])
}

test('une charge maintenue pendant le compte à rebours part au coup d’envoi', () => {
  const e = createEngine()
  e.start()
  e.step([hold])
  while (e.state.phase === 'countdown') e.step([])
  e.step([])
  expect(e.state.players[0].phase).toBe('charging')
})

test('une charge relâchée avant le départ ne part pas', () => {
  const e = createEngine()
  e.start()
  e.step([hold])
  e.step([{ player: 0, type: 'chargeRelease' }])
  while (e.state.phase === 'countdown') e.step([])
  run(e, 5)
  expect(e.state.players[0].phase).toBe('idle')
})

test('après une surcharge, garder appuyé ne relance pas la charge', () => {
  const e = createEngine()
  e.start()
  while (e.state.phase === 'countdown') e.step([])
  e.step([hold])
  run(e, 150 + 60 + 10)
  expect(e.state.players[0].phase).toBe('idle')
})

test('une charge appuyée pendant la récupération part à la fin de celle-ci', () => {
  const e = createEngine()
  e.start()
  while (e.state.phase === 'countdown') e.step([])
  e.step([hold])
  e.step([{ player: 0, type: 'chargeRelease' }])
  e.step([hold])
  expect(e.state.players[0].phase).toBe('recovering')
  run(e, 14)
  expect(e.state.players[0].phase).toBe('charging')
})
