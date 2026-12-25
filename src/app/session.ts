import type { AudioEngine, Bot, GameEngine, GameEvent, GameRenderer, GameState, InputAdapter, PlayerAction, BotOptions } from '@/contracts'
import { defaultConfig } from '@/contracts/config'
import type { GameSession, MatchSetup } from '@/contracts/session'
import type { TutorialEngine } from '@/contracts/tutorial'

/** Au-delà, on abandonne le retard plutôt que de rattraper d'un bond. */
const MAX_FRAME_MS = 100

export interface SessionDeps {
  engine: GameEngine
  input: InputAdapter
  audio: AudioEngine
  createBot(o: BotOptions): Bot
  createTutorial(): TutorialEngine
}

export function createSession({ engine: match, input, audio, createBot, createTutorial }: SessionDeps): GameSession {
  const { tickMs } = defaultConfig
  const eventCbs = new Set<(e: GameEvent, s: GameState) => void>()
  const frameCbs = new Set<(s: GameState) => void>()
  let engine = match
  let tutorial: TutorialEngine | null = null
  let renderer: GameRenderer | null = null
  let bot: Bot | null = null
  let botSetup: MatchSetup['bot']
  let active = false
  let request = 0
  let acc = 0
  let last = performance.now()
  let prev = structuredClone(engine.state)

  const emit = (events: readonly GameEvent[]) => {
    for (const e of events) {
      renderer?.onEvent(e)
      audio.onEvent(e)
      eventCbs.forEach((cb) => cb(e, engine.state))
    }
  }

  const step = () => {
    const actions: PlayerAction[] = [...input.drain()]
    if (bot && engine.state.phase === 'playing') actions.push(...bot.decide(engine.state))
    prev = structuredClone(engine.state)
    emit(engine.step(actions))
  }

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame)
    const dt = Math.min(Math.max(now - last, 0), MAX_FRAME_MS)
    last = now
    if (active && !engine.state.paused) {
      acc += dt
      while (acc >= tickMs) {
        acc -= tickMs
        step()
      }
    }
    renderer?.render(prev, engine.state, engine.state.paused ? 1 : acc / tickMs, dt)
    audio.update(engine.state)
    frameCbs.forEach((cb) => cb(engine.state))
  }
  let raf = requestAnimationFrame(frame)

  /** Charge l'arène ; faux si une autre demande est arrivée entre-temps. */
  const enter = async (arena: MatchSetup['arena']) => {
    const mine = ++request
    active = false
    await renderer?.setArena(arena)
    if (mine !== request) return false
    audio.setArena(arena)
    renderer?.setView('match')
    return true
  }

  const begin = () => {
    input.reset()
    // Nouvelle graine à chaque match : une revanche ne rejoue pas le même bot.
    bot = botSetup ? createBot({ player: 1, ...botSetup, seed: Date.now() >>> 0 }) : null
    acc = 0
    engine.start()
    prev = structuredClone(engine.state)
    active = true
    input.setEnabled(true)
  }

  const pause = () => {
    const { phase, paused } = engine.state
    if (!active || paused || phase === 'match-over') return
    input.reset()
    input.drain()
    const cancelled = engine.state.players.filter((p) => p.phase === 'charging')
    engine.pause()
    emit([...cancelled.map((p) => ({ type: 'charge-cancel', player: p.id }) as const), { type: 'paused' }])
  }

  const onHidden = () => {
    if (document.hidden) {
      pause()
      audio.suspend()
    } else audio.resume()
  }
  document.addEventListener('visibilitychange', onHidden)
  window.addEventListener('blur', pause)

  return {
    input,
    get state() {
      return engine.state
    },
    attachRenderer(r) {
      renderer = r
    },
    get tutorial() {
      return tutorial
    },
    async startMatch(setup: MatchSetup) {
      if (!(await enter(setup.arena))) return
      engine = match
      tutorial = null
      input.setHumans(setup.bot ? [0] : [0, 1])
      botSetup = setup.bot
      begin()
    },
    async startTutorial(arena) {
      if (!(await enter(arena))) return
      engine = tutorial = createTutorial()
      botSetup = undefined
      input.setHumans([0])
      begin()
    },
    rematch: begin,
    pause,
    resume() {
      if (!engine.state.paused) return
      input.reset()
      engine.resume()
      emit([{ type: 'resumed' }])
    },
    stop() {
      request++
      active = false
      engine = match
      tutorial = null
      input.reset()
      input.setEnabled(false)
      renderer?.setView('menu')
    },
    onEvent(cb) {
      eventCbs.add(cb)
      return () => eventCbs.delete(cb)
    },
    onFrame(cb) {
      frameCbs.add(cb)
      return () => frameCbs.delete(cb)
    },
    dispose() {
      cancelAnimationFrame(raf)
      document.removeEventListener('visibilitychange', onHidden)
      window.removeEventListener('blur', pause)
      input.dispose()
      renderer?.dispose()
    },
  }
}
