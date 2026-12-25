import { describe, expect, it } from 'vitest'
import type { GameEvent, PlayerAction, PlayerId } from '@/contracts'
import { defaultConfig } from '@/contracts/config'
import { createEngine } from '@/game/core'
import { Margins } from '@/render/margins'
import { Moments } from '@/ui/highlight'

const ticks = (ms: number) => Math.round(ms / defaultConfig.tickMs)

/** Vrai moteur suivi image par image, comme dans le jeu. */
function setup(over: Partial<typeof defaultConfig> = {}) {
  const engine = createEngine({ ...defaultConfig, ...over })
  const moments = new Moments()
  const log: GameEvent[] = []
  engine.start()
  const step = (...a: PlayerAction[]) => {
    const evs = engine.step(a)
    for (const e of evs) moments.onEvent(e, engine.state)
    log.push(...evs)
    moments.onFrame(engine.state)
  }
  const wait = (ms: number) => {
    for (let i = 0; i < ticks(ms); i++) step()
  }
  const push = (player: PlayerId, ms: number) => {
    step({ player, type: 'chargeStart' })
    wait(ms)
    step({ player, type: 'chargeRelease' })
    wait(defaultConfig.charge.recoveryMs + 40)
  }
  const until = (stop: () => boolean, act: () => void) => {
    for (let i = 0; i < 200 && !stop(); i++) act()
    expect(stop()).toBe(true)
  }
  wait(defaultConfig.countdownMs + 50)
  expect(engine.state.phase).toBe('playing')
  return { engine, moments, log, step, wait, push, until }
}

describe('temps forts', () => {
  it('manche gagnée vite : « fast », en secondes entières justes', () => {
    const g = setup()
    g.until(() => g.log.some((e) => e.type === 'round-over'), () => g.push(0, 1300))
    const seconds = (defaultConfig.roundMs - g.engine.state.roundRemainingMs) / 1000
    if (seconds <= 8) expect(g.moments.round).toEqual({ kind: 'fast', player: 0, n: Math.ceil(seconds) })
    else expect(g.moments.round?.kind).not.toBe('fast')
  })

  it('retournement : seulement si le vainqueur a vraiment été repoussé loin', () => {
    const g = setup()
    g.until(() => g.engine.state.core.position < -0.55, () => g.push(1, 700))
    g.until(() => g.log.some((e) => e.type === 'round-over'), () => g.push(0, 1300))
    expect(g.engine.state.lastRoundWinner).toBe(0)
    expect(g.moments.round).toMatchObject({ kind: 'comeback', player: 0 })
    expect(g.moments.match(0)?.kind).toBe('comeback')
  })

  it('écho renversé : compté pour celui qui a paré, y compris s’il perd', () => {
    const g = setup()
    g.push(1, 1550)
    expect(g.engine.state.echo?.target).toBe(0)
    g.until(() => (g.engine.state.echo?.remainingMs ?? 0) <= 180, () => g.step())
    g.step({ player: 0, type: 'parry' })
    g.wait(300)
    expect(g.log.filter((e) => e.type === 'echo-reversed')).toHaveLength(1)
    expect(g.moments.match(0)).toEqual({ kind: 'reversed', player: 0, n: 1 })
    expect(g.moments.match(1)?.kind).not.toBe('reversed')
  })

  it('ne garde rien du match précédent', () => {
    const g = setup()
    g.until(() => g.log.some((e) => e.type === 'round-over'), () => g.push(0, 1300))
    g.moments.reset()
    expect(g.moments.round).toBeNull()
    expect(g.moments.match(0)).toBeNull()
    expect(g.moments.match(1)).toBeNull()
  })
})

describe('marges du cadrage', () => {
  it('se posent d’un coup après un saut, glissent ensuite, et finissent exactes', () => {
    const m = new Margins()
    m.set({ top: 0.1, bottom: 0, left: 0, right: 0 })
    m.step(1 / 60, false)
    expect(m.now.top).toBe(0.1)
    m.set({ top: 0.3, bottom: 0, left: 0, right: 0 })
    m.step(1 / 60, false)
    expect(m.now.top).toBeGreaterThan(0.1)
    expect(m.now.top).toBeLessThan(0.3)
    for (let i = 0; i < 300; i++) m.step(1 / 60, false)
    expect(m.now.top).toBe(0.3)
    expect(m.step(1 / 60, false)).toBe(false)
  })
})
