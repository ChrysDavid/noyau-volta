import type { GameEvent, GameState, PlayerAction } from '@/contracts'
import { defaultConfig, type GameConfig } from '@/contracts/config'
import type { TutorialEngine, TutorialHint, TutorialStage } from '@/contracts/tutorial'
import { createEngine } from '@/game/core'

const TUTORIAL_CONFIG: GameConfig = {
  ...defaultConfig,
  countdownMs: 0,
}

const TICK_MS = TUTORIAL_CONFIG.tickMs
const msToTicks = (ms: number): number => Math.max(1, Math.round(ms / TICK_MS))

const PUSH_MIN_MS = 600
const SUCCESS_TICKS = msToTicks(700)
const FEEDBACK_TICKS = msToTicks(1100)

const OPP_INITIAL_DELAY_TICKS = msToTicks(400)
const OPP_RETRY_DELAY_TICKS = msToTicks(900)
const OPP_RETRY_ASSIST_DELAY_TICKS = msToTicks(1100)
const OPP_CHARGE_TICKS = msToTicks(1650)
const OPP_CHARGE_ASSIST_TICKS = msToTicks(2200)

/** Fenêtre 'parry-now' en pas restants avant impact (moteur : parade active 300 ms = 18 pas). */
const PARRY_NOW_TICKS = 17
const PARRY_NOW_ASSIST_TICKS = 18
const MAX_PARRY_MISSES = 4

const IDLE_RECENTER_POS = 0.6
const IDLE_RECENTER_TIME_MS = 6000
const SOFT_RECENTER_POS = 0.75
const SOFT_RECENTER_TIME_MS = 3000
const HARD_RECENTER_POS = 0.9
const HARD_RECENTER_TIME_MS = 1000

const BLOCKED_EVENTS: ReadonlySet<GameEvent['type']> = new Set([
  'countdown',
  'overtime',
  'round-over',
  'match-over',
])

type OppPhase = 'delay' | 'charging' | 'waiting-echo' | 'done'

export function createTutorial(): TutorialEngine {
  const inner = createEngine(TUTORIAL_CONFIG)

  let started = false
  let tick = 0
  let stage: TutorialStage = 'push'
  let hint: TutorialHint = 'press'
  let misses = 0
  let successTimer = 0
  let feedbackTimer = 0
  let feedbackHint: TutorialHint = 'press'

  // État propre à l'étape 'echo'
  let waitingEchoFire = false

  // État propre à l'étape 'parry'
  let oppPhase: OppPhase = 'delay'
  let oppTimer = 0
  let hadEarlyParry = false

  let currentState: GameState = inner.state

  const buildState = (): GameState => {
    const s = inner.state
    if (!started) {
      return {
        ...s,
        tick: 0,
        phase: stage === 'done' ? 'match-over' : 'idle',
        paused: false,
        phaseRemainingMs: 0,
        roundRemainingMs: defaultConfig.roundMs,
        overtime: false,
        lastRoundWinner: stage === 'done' ? 0 : null,
        matchWinner: stage === 'done' ? 0 : null,
      }
    }
    if (stage === 'done') {
      return {
        ...s,
        tick,
        phase: 'match-over',
        paused: false,
        phaseRemainingMs: 0,
        round: 1,
        roundRemainingMs: defaultConfig.roundMs,
        overtime: false,
        lastRoundWinner: 0,
        matchWinner: 0,
      }
    }
    return {
      ...s,
      tick,
      phase: 'playing',
      paused: s.paused,
      phaseRemainingMs: 0,
      round: 1,
      roundRemainingMs: defaultConfig.roundMs,
      overtime: false,
      lastRoundWinner: null,
      matchWinner: null,
    }
  }

  const syncState = (): void => {
    currentState = buildState()
  }

  const recenterInner = (): void => {
    const wasPaused = inner.state.paused
    inner.start()
    if (wasPaused && stage !== 'done') inner.pause()
  }

  const enterStage = (next: TutorialStage, resetInner: boolean): void => {
    stage = next
    misses = 0
    successTimer = 0
    feedbackTimer = 0
    waitingEchoFire = false
    hadEarlyParry = false

    if (next === 'push' || next === 'echo') {
      hint = 'press'
      feedbackHint = 'press'
      oppPhase = 'done'
      oppTimer = 0
      if (resetInner && started) recenterInner()
    } else if (next === 'parry') {
      hint = 'get-ready'
      feedbackHint = 'get-ready'
      oppPhase = 'delay'
      oppTimer = OPP_INITIAL_DELAY_TICKS
      if (resetInner && started) recenterInner()
    } else {
      hint = 'success'
      feedbackHint = 'success'
      oppPhase = 'done'
      oppTimer = 0
      if (inner.state.paused) inner.resume()
    }
    syncState()
  }

  const nextStageOf = (s: TutorialStage): TutorialStage => {
    if (s === 'push') return 'echo'
    if (s === 'echo') return 'parry'
    return 'done'
  }

  const triggerSuccess = (): void => {
    successTimer = SUCCESS_TICKS
    feedbackTimer = 0
    waitingEchoFire = false
    if (stage === 'parry') oppPhase = 'done'
    hint = 'success'
  }

  const setFeedback = (h: TutorialHint): void => {
    feedbackHint = h
    feedbackTimer = FEEDBACK_TICKS
    hint = h
  }

  const refreshHint = (): void => {
    if (stage === 'done') {
      hint = 'success'
      return
    }
    if (successTimer > 0) {
      hint = 'success'
      return
    }
    const s = inner.state
    const p0 = s.players[0]

    if (stage === 'push') {
      if (p0.phase === 'charging') {
        hint = p0.phaseMs >= PUSH_MIN_MS - 0.01 ? 'release' : 'hold'
      } else if (feedbackTimer > 0) {
        hint = feedbackHint
      } else {
        hint = 'press'
      }
      return
    }

    if (stage === 'echo') {
      if (waitingEchoFire) {
        hint = 'watch'
      } else if (p0.phase === 'charging') {
        hint = p0.echoArmed ? 'release' : 'hold'
      } else if (feedbackTimer > 0) {
        hint = feedbackHint
      } else {
        hint = 'press'
      }
      return
    }

    // stage === 'parry'
    const echo = s.echo
    if (oppPhase === 'waiting-echo' && echo !== null && echo.target === 0) {
      const remTicks = Math.round(echo.remainingMs / TICK_MS)
      const windowTicks = misses >= 2 ? PARRY_NOW_ASSIST_TICKS : PARRY_NOW_TICKS
      if (remTicks <= windowTicks && p0.phase !== 'recovering' && p0.phase !== 'stunned') {
        hint = 'parry-now'
        return
      }
      if (feedbackTimer > 0) {
        hint = feedbackHint
        return
      }
      hint = 'get-ready'
      return
    }

    hint = feedbackTimer > 0 ? feedbackHint : 'get-ready'
  }

  const maybeRecenter = (): void => {
    if (stage === 'done') return
    const s = inner.state
    const absPos = Math.abs(s.core.position)
    const remMs = s.roundRemainingMs
    const p0 = s.players[0]

    // Urgence : le moteur interne a quitté 'playing' ou va toucher un bord / la fin du chrono
    if (s.phase !== 'playing' || absPos >= HARD_RECENTER_POS || remMs <= HARD_RECENTER_TIME_MS) {
      recenterInner()
      if (stage === 'echo') waitingEchoFire = false
      if (stage === 'parry' && successTimer === 0) {
        oppPhase = 'delay'
        oppTimer = OPP_INITIAL_DELAY_TICKS
        hadEarlyParry = false
      }
      return
    }

    if (successTimer > 0) return

    const busyEcho = stage === 'echo' && waitingEchoFire
    const busyParry = stage === 'parry' && (oppPhase === 'charging' || oppPhase === 'waiting-echo')
    if (busyEcho || busyParry) return

    // Recentrage préventif quand le joueur est libre et qu'aucun écho n'est en vol
    if (
      s.echo === null &&
      p0.phase === 'idle' &&
      (absPos >= IDLE_RECENTER_POS || remMs <= IDLE_RECENTER_TIME_MS)
    ) {
      recenterInner()
      return
    }

    // Recentrage intermédiaire hors charge
    if (
      s.echo === null &&
      p0.phase !== 'charging' &&
      (absPos >= SOFT_RECENTER_POS || remMs <= SOFT_RECENTER_TIME_MS)
    ) {
      recenterInner()
    }
  }

  const start = (): void => {
    started = true
    tick = 0
    inner.start()
    enterStage('push', false)
  }

  const pause = (): void => {
    if (!started || stage === 'done' || inner.state.paused) return
    inner.pause()
    if (stage === 'parry' && oppPhase === 'charging') {
      // inner.pause() annule la charge de l'adversaire : on la relancera proprement à la reprise
      oppPhase = 'delay'
      oppTimer = OPP_INITIAL_DELAY_TICKS
      hadEarlyParry = false
    }
    refreshHint()
    syncState()
  }

  const resume = (): void => {
    if (!started || stage === 'done' || !inner.state.paused) return
    inner.resume()
    refreshHint()
    syncState()
  }

  const skip = (): void => {
    if (stage === 'done') return
    enterStage(nextStageOf(stage), true)
  }

  const step = (actions: readonly PlayerAction[]): readonly GameEvent[] => {
    if (!started || inner.state.paused || stage === 'done') return []

    tick += 1

    const prevState = inner.state
    const prevP0 = prevState.players[0]

    // Seules les entrées du joueur 0 sont prises en compte ; joueur 1 est entièrement scénarisé.
    const combined: PlayerAction[] = []
    for (const a of actions) {
      if (a.player === 0) combined.push(a)
    }

    // Scénario de l'adversaire (joueur 1) à l'étape 'parry'
    if (stage === 'parry' && successTimer === 0) {
      const p1 = prevState.players[1]
      if (oppPhase === 'delay') {
        if (oppTimer > 0) oppTimer -= 1
        if (oppTimer <= 0 && prevState.echo === null && p1.phase === 'idle') {
          // Recentrage propre avant un nouvel essai si le noyau est décalé
          const absPos = Math.abs(prevState.core.position)
          if ((absPos > 0.3 && prevP0.phase === 'idle') || (absPos > 0.55 && prevP0.phase !== 'charging')) {
            recenterInner()
          }
          combined.push({ player: 1, type: 'chargeStart' })
          oppPhase = 'charging'
          oppTimer = misses >= 2 ? OPP_CHARGE_ASSIST_TICKS : OPP_CHARGE_TICKS
          hadEarlyParry = false
        }
      } else if (oppPhase === 'charging') {
        if (p1.phase !== 'charging') {
          oppPhase = 'delay'
          oppTimer = OPP_INITIAL_DELAY_TICKS
        } else {
          oppTimer -= 1
          if (oppTimer <= 0) {
            combined.push({ player: 1, type: 'chargeRelease' })
          }
        }
      }
    }

    const rawEvents = inner.step(combined)
    const events = rawEvents.filter((e) => !BLOCKED_EVENTS.has(e.type))

    if (feedbackTimer > 0) feedbackTimer -= 1

    // Traitement de la phase de célébration ('success' ~700 ms)
    if (successTimer > 0) {
      successTimer -= 1
      if (successTimer <= 0) {
        enterStage(nextStageOf(stage), true)
        return events
      }
      maybeRecenter()
      refreshHint()
      syncState()
      return events
    }

    // Traitement par étape
    if (stage === 'push') {
      for (const e of events) {
        if (e.type === 'charge-start' && e.player === 0) {
          feedbackTimer = 0
        } else if (e.type === 'push' && e.player === 0) {
          const heldMs = prevP0.phase === 'charging' ? prevP0.phaseMs : 0
          if (heldMs >= PUSH_MIN_MS - 0.01) {
            triggerSuccess()
          } else {
            misses += 1
            setFeedback('too-short')
          }
        } else if (e.type === 'overload' && e.player === 0) {
          misses += 1
          setFeedback('overload')
        }
      }
    } else if (stage === 'echo') {
      let scheduledP0 = false
      let pushedP0 = false
      for (const e of events) {
        if (e.type === 'charge-start' && e.player === 0 && !waitingEchoFire) {
          feedbackTimer = 0
        } else if (e.type === 'echo-scheduled' && e.player === 0) {
          scheduledP0 = true
          waitingEchoFire = true
          feedbackTimer = 0
        } else if (e.type === 'push' && e.player === 0) {
          pushedP0 = true
        } else if (e.type === 'overload' && e.player === 0 && !waitingEchoFire) {
          misses += 1
          setFeedback('overload')
        } else if (e.type === 'echo-fired' && e.dir === 1 && waitingEchoFire) {
          triggerSuccess()
        }
      }
      if (pushedP0 && !scheduledP0 && !waitingEchoFire) {
        misses += 1
        setFeedback('too-short')
      }
    } else if (stage === 'parry') {
      for (const e of events) {
        if (e.type === 'echo-scheduled' && e.player === 1) {
          oppPhase = 'waiting-echo'
        } else if (e.type === 'echo-refused' && e.player === 1) {
          // Un écho du joueur occupait le terrain : l'adversaire réessaiera une fois le terrain libre
          oppPhase = 'delay'
          oppTimer = OPP_INITIAL_DELAY_TICKS
        } else if (e.type === 'parry-miss' && e.player === 0) {
          if (oppPhase === 'charging' || oppPhase === 'waiting-echo') {
            hadEarlyParry = true
            setFeedback('too-early')
          }
        } else if (e.type === 'echo-reversed' && e.player === 0) {
          triggerSuccess()
        } else if (e.type === 'echo-fired' && e.dir === -1 && oppPhase === 'waiting-echo') {
          misses += 1
          if (misses >= MAX_PARRY_MISSES) {
            triggerSuccess()
          } else {
            setFeedback(hadEarlyParry ? 'too-early' : 'too-late')
            oppPhase = 'delay'
            oppTimer = misses >= 2 ? OPP_RETRY_ASSIST_DELAY_TICKS : OPP_RETRY_DELAY_TICKS
            hadEarlyParry = false
          }
        }
      }
    }

    maybeRecenter()
    refreshHint()
    syncState()
    return events
  }

  syncState()

  return {
    get state() {
      return currentState
    },
    get stage() {
      return stage
    },
    get hint() {
      return hint
    },
    get misses() {
      return misses
    },
    start,
    step,
    pause,
    resume,
    skip,
  }
}
