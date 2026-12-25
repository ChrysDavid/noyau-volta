import type { ActionType, GameEvent, GameRenderer, GameState, PlayerAction, PlayerId } from '@/contracts'
import { defaultConfig } from '@/contracts/config'
import type { GameSession, MatchSetup } from '@/contracts/session'
import { createEngine } from '@/game/core'
import { createInput } from '@/input'

/** Une entrée : instant (ms depuis le début du match), joueur, action. */
type Cue = readonly [ms: number, player: PlayerId, type: ActionType]
interface Scene {
  cues: readonly Cue[]
  /** Instant où l'image se fige. */
  stop: number
}

const GO = defaultConfig.countdownMs
const hold = (p: PlayerId, from: number, ms: number): Cue[] => [[GO + from, p, 'chargeStart'], [GO + from + ms, p, 'chargeRelease']]
const parry = (p: PlayerId, at: number): Cue => [GO + at, p, 'parry']
/** Gauche gagne la manche par le bord, en trois poussées. */
const edge = (t: number): Cue[] => [...hold(0, t, 1450), ...hold(0, t + 1750, 1450), ...hold(0, t + 3500, 1450)]
const mirror = (c: readonly Cue[]): Cue[] => c.map(([t, p, a]) => [t, p ? 0 : 1, a])

/** Chaque scène mène le vrai moteur jusqu'à un état précis. */
export const scenes = {
  countdown: { cues: [], stop: 1100 },
  idle: { cues: [], stop: GO + 500 },
  charge: { cues: [[GO + 100, 0, 'chargeStart']], stop: GO + 1050 },
  chargeBoth: { cues: [[GO + 100, 0, 'chargeStart'], [GO + 700, 1, 'chargeStart']], stop: GO + 1500 },
  armed: { cues: [[GO + 100, 0, 'chargeStart']], stop: GO + 2050 },
  danger: { cues: [[GO + 100, 1, 'chargeStart']], stop: GO + 2480 },
  push: { cues: hold(0, 100, 1400), stop: GO + 1600 },
  pushRight: { cues: hold(1, 100, 1400), stop: GO + 1600 },
  echo: { cues: hold(0, 100, 1700), stop: GO + 1800 + 620 },
  echoLate: { cues: hold(0, 100, 1700), stop: GO + 1800 + 1240 },
  echoRight: { cues: hold(1, 100, 1700), stop: GO + 1800 + 620 },
  fired: { cues: hold(0, 100, 1700), stop: GO + 1800 + 1620 },
  reversed: { cues: [...hold(0, 100, 1700), parry(1, 1800 + 1380)], stop: GO + 1800 + 1500 + 330 },
  overload: { cues: [[GO + 100, 0, 'chargeStart']], stop: GO + 2600 + 260 },
  overloadRight: { cues: [[GO + 100, 1, 'chargeStart']], stop: GO + 2600 + 500 },
  feint: { cues: hold(0, 100, 160), stop: GO + 100 + 160 + 130 },
  parry: { cues: [parry(1, 200)], stop: GO + 330 },
  parryLeft: { cues: [parry(0, 200)], stop: GO + 330 },
  edge: { cues: [...hold(0, 100, 1450), ...hold(0, 1850, 1450)], stop: GO + 4300 },
  roundOver: { cues: edge(100), stop: GO + 6100 + 900 },
  roundRight: { cues: mirror(edge(100)), stop: GO + 6100 + 900 },
  victory: { cues: [...edge(100), ...edge(100 + 5400 + 2200 + 2400).map(([t, p, a]): Cue => [t, p, a])], stop: GO + 17200 },
  /** Match complet : tous les états, en boucle. */
  match: {
    cues: [
      ...hold(0, 300, 900), ...hold(1, 900, 1700), parry(0, 900 + 1700 + 1380), ...hold(0, 5200, 160), ...hold(1, 5600, 2700),
      ...hold(0, 6200, 1650), ...hold(0, 9000, 1450), parry(1, 9600), ...hold(0, 10900, 1450), ...hold(1, 11200, 700), ...hold(0, 12700, 1450), ...hold(0, 14500, 1450),
    ],
    stop: Infinity,
  },
} satisfies Record<string, Scene>
export type SceneName = keyof typeof scenes

export interface MockSession extends GameSession {
  /** Avance la partie factice de `ms` de temps de jeu. */
  advance(ms: number): void
  readonly done: boolean
  play(scene: SceneName): void
}

/** GameSession factice : vrai moteur, acteurs scénarisés, sans bot ni audio. `auto` : avance toute seule. */
export function createMock(auto = true): MockSession {
  const engine = createEngine()
  const input = createInput()
  const { tickMs } = defaultConfig
  const onE = new Set<(e: GameEvent, s: GameState) => void>()
  const onF = new Set<(s: GameState) => void>()
  let renderer: GameRenderer | null = null
  let prev = structuredClone(engine.state)
  let scene: Scene = scenes.match
  let active = false
  let clock = 0
  let acc = 0
  let cue = 0
  let cues: Cue[] = []

  const emit = (events: readonly GameEvent[]) => {
    for (const e of events) {
      renderer?.onEvent(e)
      onE.forEach((cb) => cb(e, engine.state))
    }
  }
  const step = () => {
    const actions: PlayerAction[] = [...input.drain()]
    while (cue < cues.length && cues[cue]![0] <= clock) {
      const [, player, type] = cues[cue++]!
      actions.push({ player, type })
    }
    prev = structuredClone(engine.state)
    emit(engine.step(actions))
    clock += tickMs
  }
  const draw = (ms: number) => {
    if (active && !engine.state.paused && clock < scene.stop) {
      acc += ms
      while (acc >= tickMs - 1e-6) {
        acc -= tickMs
        step()
      }
    }
    renderer?.render(prev, engine.state, clamp(acc / tickMs), ms)
    onF.forEach((cb) => cb(engine.state))
  }
  const clamp = (x: number) => Math.min(Math.max(x, 0), 1)
  const begin = () => {
    cues = [...scene.cues].sort((a, b) => a[0] - b[0])
    clock = acc = cue = 0
    input.reset()
    engine.start()
    prev = structuredClone(engine.state)
    active = true
    input.setEnabled(true)
  }

  let last = performance.now()
  let raf = 0
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop)
    draw(Math.min(now - last, 100))
    last = now
  }
  if (auto) raf = requestAnimationFrame(loop)

  return {
    input,
    get state() {
      return engine.state
    },
    get done() {
      return clock >= scene.stop
    },
    attachRenderer: (r) => void (renderer = r),
    async startMatch(setup: MatchSetup) {
      active = false
      await renderer?.setArena(setup.arena)
      renderer?.setView('match')
      input.setHumans(setup.bot ? [0] : [0, 1])
      begin()
    },
    // Le banc d'essai déroule des scènes : le vrai tutoriel se teste avec app.html
    tutorial: null,
    startTutorial(arena) {
      return this.startMatch({ mode: 'solo', arena })
    },
    play(name) {
      scene = scenes[name]
      begin()
    },
    advance: draw,
    rematch: begin,
    pause() {
      if (!active || engine.state.paused || engine.state.phase === 'match-over') return
      engine.pause()
      emit([{ type: 'paused' }])
    },
    resume() {
      engine.resume()
      emit([{ type: 'resumed' }])
    },
    stop() {
      active = false
      renderer?.setView('menu')
    },
    onEvent(cb) {
      onE.add(cb)
      return () => onE.delete(cb)
    },
    onFrame(cb) {
      onF.add(cb)
      return () => onF.delete(cb)
    },
    dispose() {
      cancelAnimationFrame(raf)
      input.dispose()
      renderer?.dispose()
    },
  }
}
