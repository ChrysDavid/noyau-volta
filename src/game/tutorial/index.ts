import type { GameEvent, GameState, PlayerAction } from '@/contracts'
import { defaultConfig, type GameConfig } from '@/contracts/config'
import type { TutorialEngine, TutorialHint, TutorialStage } from '@/contracts/tutorial'
import { createEngine } from '@/game/core'

type AssistTier = 0 | 1 | 2

const MAX_TUTORIAL_PARRY_MS = 450

function makeTutorialConfig(tier: AssistTier): GameConfig {
  const baseActiveMs = defaultConfig.parry.activeMs
  const baseEchoDelayMs = defaultConfig.echo.delayMs
  const activeMs =
    tier === 0
      ? baseActiveMs
      : tier === 1
        ? Math.min(MAX_TUTORIAL_PARRY_MS, Math.round(baseActiveMs + 75))
        : Math.min(MAX_TUTORIAL_PARRY_MS, Math.max(baseActiveMs, MAX_TUTORIAL_PARRY_MS))
  const delayMs =
    tier === 0 ? baseEchoDelayMs : tier === 1 ? baseEchoDelayMs + 350 : baseEchoDelayMs + 700

  return {
    ...defaultConfig,
    countdownMs: 0,
    parry: {
      ...defaultConfig.parry,
      activeMs,
    },
    echo: {
      ...defaultConfig.echo,
      delayMs,
    },
  }
}

const TICK_MS = defaultConfig.tickMs
const msToTicks = (ms: number): number => Math.max(1, Math.round(ms / TICK_MS))

const PUSH_MIN_MS = 600
const SUCCESS_TICKS = msToTicks(700)
/** Au moins 1100 ms pleines de lisibilité (+1 pas pour couvrir la borne exacte). */
const FEEDBACK_TICKS = Math.ceil(1100 / TICK_MS) + 1

const OPP_INITIAL_DELAY_TICKS = msToTicks(400)
/** Laisse la fenêtre parry.lateMs expirer pour conserver un timing 'late' exact, tout en repartant bien sous 2 s. */
const oppRetryDelayTicks = (): number => Math.min(msToTicks(1000), msToTicks(defaultConfig.parry.lateMs) + 1)
const oppChargeTicks = (): number => msToTicks(defaultConfig.charge.echoMs)

/** Petite avance (ms) avant le dernier temps de cueMs pour absorber le temps de réaction (0..180 ms garantis). */
const PARRY_NOW_LEAD_MS = 70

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
  let innerTier: AssistTier = 0
  let currentConfig: GameConfig = makeTutorialConfig(0)
  let inner = createEngine(currentConfig)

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
  let ticksSinceEchoHit = Infinity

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

  const rebuildInner = (tier: AssistTier): void => {
    const wasPaused = inner.state.paused
    innerTier = tier
    currentConfig = makeTutorialConfig(tier)
    inner = createEngine(currentConfig)
    if (started) {
      inner.start()
      if (wasPaused && stage !== 'done') inner.pause()
    }
    ticksSinceEchoHit = Infinity
  }

  const recenterInner = (): void => {
    const wasPaused = inner.state.paused
    inner.start()
    if (wasPaused && stage !== 'done') inner.pause()
    ticksSinceEchoHit = Infinity
  }

  const targetTierForMisses = (): AssistTier => (misses >= 4 ? 2 : misses >= 2 ? 1 : 0)

  const enterStage = (next: TutorialStage, resetInner: boolean): void => {
    stage = next
    misses = 0
    successTimer = 0
    feedbackTimer = 0
    waitingEchoFire = false
    hadEarlyParry = false
    ticksSinceEchoHit = Infinity

    if (next === 'push' || next === 'echo') {
      hint = 'press'
      feedbackHint = 'press'
      oppPhase = 'done'
      oppTimer = 0
      if (innerTier !== 0) rebuildInner(0)
      else if (resetInner && started) recenterInner()
    } else if (next === 'parry') {
      hint = 'get-ready'
      feedbackHint = 'get-ready'
      oppPhase = 'delay'
      oppTimer = OPP_INITIAL_DELAY_TICKS
      if (innerTier !== 0) rebuildInner(0)
      else if (resetInner && started) recenterInner()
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
    if (feedbackTimer > 0 && feedbackHint !== h) return
    feedbackHint = h
    feedbackTimer = FEEDBACK_TICKS
    hint = h
  }

  const parryNowThresholdMs = (): number => {
    const cues = defaultConfig.parry.cueMs
    const lastCueMs = cues.length > 0 ? Math.min(...cues) : 200
    // Toujours dans la fenêtre active du moteur (marge d'au moins un demi-pas) pour garantir 0..180 ms de réaction
    return Math.min(currentConfig.parry.activeMs - TICK_MS * 0.5, lastCueMs + PARRY_NOW_LEAD_MS)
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
    if (feedbackTimer > 0) {
      hint = feedbackHint
      return
    }
    const echo = s.echo
    if (oppPhase === 'waiting-echo' && echo !== null && echo.target === 0) {
      if (
        echo.remainingMs <= parryNowThresholdMs() &&
        p0.phase !== 'recovering' &&
        p0.phase !== 'stunned'
      ) {
        hint = 'parry-now'
        return
      }
      hint = 'get-ready'
      return
    }

    hint = 'get-ready'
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

    // Préserve la fenêtre parry.lateMs et toute parade en cours avant tout recentrage préventif
    const lateTicks = msToTicks(defaultConfig.parry.lateMs)
    if (p0.phase === 'parrying' || ticksSinceEchoHit <= lateTicks) return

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
    if (innerTier !== 0) {
      rebuildInner(0)
    } else {
      inner.start()
    }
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
    if (ticksSinceEchoHit < Infinity) ticksSinceEchoHit += 1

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
        if (oppTimer <= 0 && prevState.echo === null && p1.phase === 'idle' && prevP0.phase !== 'parrying') {
          // Applique le palier d'aide ou recentre proprement avant le nouvel essai
          const nextTier = targetTierForMisses()
          const absPos = Math.abs(prevState.core.position)
          if (innerTier !== nextTier) {
            rebuildInner(nextTier)
          } else if (
            (absPos > 0.3 && prevP0.phase !== 'charging') ||
            absPos > 0.55 ||
            prevState.roundRemainingMs <= 8000
          ) {
            recenterInner()
          }
          combined.push({ player: 1, type: 'chargeStart' })
          oppPhase = 'charging'
          oppTimer = oppChargeTicks()
          hadEarlyParry = false
        }
      } else if (oppPhase === 'charging') {
        if (p1.phase !== 'charging') {
          oppPhase = 'delay'
          oppTimer = OPP_INITIAL_DELAY_TICKS
        } else {
          if (oppTimer > 0) oppTimer -= 1
          if (oppTimer <= 0 && p1.echoArmed) {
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
          if (e.timing === 'early') {
            hadEarlyParry = true
            setFeedback('too-early')
          } else if (e.timing === 'late') {
            setFeedback('too-late')
          }
        } else if (e.type === 'echo-reversed' && e.player === 0) {
          triggerSuccess()
        } else if (e.type === 'echo-fired' && e.dir === -1 && oppPhase === 'waiting-echo') {
          misses += 1
          ticksSinceEchoHit = 0
          // Ne jamais valider sans vraie parade réussie ; ne rien faire compte comme too-late
          if (feedbackTimer === 0) {
            const curP0 = inner.state.players[0]
            setFeedback(hadEarlyParry && curP0.phase === 'recovering' ? 'too-early' : 'too-late')
          }
          oppPhase = 'delay'
          oppTimer = oppRetryDelayTicks()
          hadEarlyParry = false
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
