import type {
  CoreState,
  EchoState,
  GameEngine,
  GameEvent,
  GameState,
  MatchPhase,
  PlayerAction,
  PlayerId,
  PlayerPhase,
  PlayerState,
} from '@/contracts'
import { pushDir } from '@/contracts'
import { defaultConfig, type GameConfig } from '@/contracts/config'

interface MutablePlayer {
  id: PlayerId
  phase: PlayerPhase
  phaseTicks: number
  phaseDurationTicks: number
  phaseDurationMs: number
  power: number
  echoArmed: boolean
  passiveTicks: number
  roundsWon: number
}

interface MutableEcho {
  owner: PlayerId
  dir: 1 | -1
  target: PlayerId
  remainingTicks: number
  totalTicks: number
  totalMs: number
  power: number
  reversed: boolean
}

const cleanZero = (n: number): number => (n === 0 ? 0 : n)

export function createEngine(config: GameConfig = defaultConfig): GameEngine {
  const tickMs = config.tickMs
  const dt = tickMs / 1000
  const damping = config.core.damping
  const decay = Math.exp(-damping * dt)
  const posFactor = damping > 0 ? (1 - decay) / damping : dt

  const msToTicks = (ms: number): number => (ms <= 0 ? 0 : Math.max(1, Math.round(ms / tickMs)))
  const ticksToMs = (ticks: number): number => Math.round(ticks * tickMs * 1e6) / 1e6

  const countdownTicks = msToTicks(config.countdownMs)
  const roundOverTicks = msToTicks(config.roundOverMs)
  const roundTicks = msToTicks(config.roundMs)
  const overtimeTicks = msToTicks(config.overtimeMs)

  const lightTicks = msToTicks(config.charge.lightMs)
  const echoTicks = msToTicks(config.charge.echoMs)
  const overloadTicks = msToTicks(config.charge.overloadMs)
  const chargeRecoveryTicks = msToTicks(config.charge.recoveryMs)
  const stunTicks = msToTicks(config.charge.stunMs)

  const parryActiveTicks = msToTicks(config.parry.activeMs)
  const parryRecoveryTicks = msToTicks(config.parry.recoveryMs)
  const feintTicks = msToTicks(config.feint.signalMs)
  const feintKeepTicks = msToTicks(config.feint.keepMs)
  const parryLateTicks = msToTicks(config.parry.lateMs)

  const echoDelayTicks = msToTicks(config.echo.delayMs)
  const echoReversedDelayTicks = msToTicks(config.echo.reversedDelayMs)
  const passivityAfterTicks = msToTicks(config.passivity.afterMs)

  const computeChargeTravel = (chargeTicks: number): number => {
    if (chargeTicks < lightTicks) return config.charge.lightTravel
    if (chargeTicks >= echoTicks) return config.charge.fullTravel
    const span = echoTicks - lightTicks
    if (span <= 0) return config.charge.fullTravel
    const t = ((chargeTicks - lightTicks) / span) ** config.charge.curve
    return config.charge.lightTravel + t * (config.charge.fullTravel - config.charge.lightTravel)
  }

  const computeChargePower = (chargeTicks: number): number => {
    if (config.charge.fullTravel <= 0) return 0
    return computeChargeTravel(chargeTicks) / config.charge.fullTravel
  }

  const makePlayer = (id: PlayerId): MutablePlayer => ({
    id,
    phase: 'idle',
    phaseTicks: 0,
    phaseDurationTicks: 0,
    phaseDurationMs: 0,
    power: 0,
    echoArmed: false,
    passiveTicks: 0,
    roundsWon: 0,
  })

  const resetPlayerForRound = (p: MutablePlayer): void => {
    p.phase = 'idle'
    p.phaseTicks = 0
    p.phaseDurationTicks = 0
    p.phaseDurationMs = 0
    p.power = 0
    p.echoArmed = false
    p.passiveTicks = 0
  }

  let tick = 0
  let phase: MatchPhase = 'idle'
  let paused = false
  let phaseRemainingTicks = 0
  let lastCountdownValue = 0
  let round = 0
  let roundRemainingTicks = roundTicks
  let overtime = false
  let corePos = 0
  let coreVel = 0
  let drift: -1 | 0 | 1 = 0
  let echo: MutableEcho | null = null
  let lastRoundWinner: PlayerId | null = null
  let matchWinner: PlayerId | null = null
  let nullRoundsStreak = 0
  const players: [MutablePlayer, MutablePlayer] = [makePlayer(0), makePlayer(1)]
  /** Commande de charge maintenue : la charge part dès que le joueur redevient libre. */
  const held: [boolean, boolean] = [false, false]
  /** Dernier écho reçu, pour dire « trop tard ». */
  const lastHitTick: [number, number] = [-Infinity, -Infinity]
  /** Charge gardée par une feinte, et pas jusqu'auquel elle reste valable. */
  const kept: [{ ticks: number; until: number }, { ticks: number; until: number }] = [
    { ticks: 0, until: -1 },
    { ticks: 0, until: -1 },
  ]

  const snapshotPlayer = (p: MutablePlayer): PlayerState => ({
    id: p.id,
    phase: p.phase,
    phaseMs: ticksToMs(p.phaseTicks),
    phaseDurationMs: p.phaseDurationMs,
    power: p.power,
    echoArmed: p.echoArmed,
    passiveMs: ticksToMs(p.passiveTicks),
    roundsWon: p.roundsWon,
  })

  const snapshotEcho = (e: MutableEcho | null): EchoState | null =>
    e === null
      ? null
      : {
          owner: e.owner,
          dir: e.dir,
          target: e.target,
          remainingMs: ticksToMs(e.remainingTicks),
          totalMs: e.totalMs,
          power: e.power,
          reversed: e.reversed,
        }

  const buildSnapshot = (): GameState => {
    const core: CoreState = { position: cleanZero(corePos), velocity: cleanZero(coreVel) }
    return {
      tick,
      phase,
      paused,
      phaseRemainingMs: ticksToMs(phaseRemainingTicks),
      round,
      roundRemainingMs: ticksToMs(roundRemainingTicks),
      overtime,
      core,
      players: [snapshotPlayer(players[0]), snapshotPlayer(players[1])],
      echo: snapshotEcho(echo),
      drift,
      lastRoundWinner,
      matchWinner,
    }
  }

  let currentState: GameState = buildSnapshot()

  const syncState = (): void => {
    currentState = buildSnapshot()
  }

  const beginRound = (nextRound: number): void => {
    round = nextRound
    roundRemainingTicks = roundTicks
    overtime = false
    corePos = 0
    coreVel = 0
    drift = 0
    echo = null
    lastHitTick[0] = lastHitTick[1] = -Infinity
    kept[0].until = kept[1].until = -1
    resetPlayerForRound(players[0])
    resetPlayerForRound(players[1])
    if (countdownTicks > 0) {
      phase = 'countdown'
      phaseRemainingTicks = countdownTicks
      lastCountdownValue = 0
    } else {
      phase = 'playing'
      phaseRemainingTicks = 0
    }
  }

  const finishRound = (
    winner: PlayerId | null,
    reason: 'edge' | 'time' | 'overtime' | 'null',
    events: GameEvent[],
  ): void => {
    for (const p of players) {
      if (p.phase === 'charging') events.push({ type: 'charge-cancel', player: p.id })
      resetPlayerForRound(p)
    }
    lastRoundWinner = winner
    if (winner !== null) {
      nullRoundsStreak = 0
      players[winner].roundsWon += 1
      events.push({ type: 'round-over', winner, reason })
      if (players[winner].roundsWon >= config.roundsToWin) {
        phase = 'match-over'
        matchWinner = winner
        phaseRemainingTicks = 0
        events.push({ type: 'match-over', winner })
      } else {
        phase = 'round-over'
        phaseRemainingTicks = roundOverTicks
      }
    } else {
      nullRoundsStreak += 1
      events.push({ type: 'round-over', winner: null, reason: 'null' })
      if (nullRoundsStreak >= config.maxNullRounds) {
        phase = 'match-over'
        matchWinner = null
        phaseRemainingTicks = 0
        events.push({ type: 'match-over', winner: null })
      } else {
        phase = 'round-over'
        phaseRemainingTicks = roundOverTicks
      }
    }
  }

  const start = (): void => {
    tick = 0
    paused = false
    lastRoundWinner = null
    matchWinner = null
    nullRoundsStreak = 0
    held[0] = held[1] = false
    players[0].roundsWon = 0
    players[1].roundsWon = 0
    beginRound(1)
    syncState()
  }

  const pause = (): void => {
    if (phase === 'idle' || phase === 'match-over' || paused) return
    if (phase === 'playing') {
      for (const p of players) {
        if (p.phase === 'charging') {
          p.phase = 'idle'
          p.phaseTicks = 0
          p.phaseDurationTicks = 0
          p.phaseDurationMs = 0
          p.power = 0
          p.echoArmed = false
        }
      }
    }
    held[0] = held[1] = false
    paused = true
    syncState()
  }

  const resume = (): void => {
    if (!paused) return
    paused = false
    syncState()
  }

  const step = (actions: readonly PlayerAction[]): readonly GameEvent[] => {
    if (paused || phase === 'idle' || phase === 'match-over') return []

    const events: GameEvent[] = []
    tick += 1
    for (const a of actions) held[a.player] = a.type === 'chargeStart'

    if (phase === 'countdown') {
      phaseRemainingTicks -= 1
      if (phaseRemainingTicks <= 0) {
        phaseRemainingTicks = 0
        phase = 'playing'
        events.push({ type: 'round-start', round })
      } else {
        const val = Math.min(3, Math.max(1, Math.ceil((phaseRemainingTicks / countdownTicks) * 3)))
        if (val !== lastCountdownValue) {
          lastCountdownValue = val
          events.push({ type: 'countdown', value: val })
        }
      }
      syncState()
      return events
    }

    if (phase === 'round-over') {
      phaseRemainingTicks -= 1
      if (phaseRemainingTicks <= 0) {
        beginRound(round + 1)
        if (countdownTicks === 0) {
          events.push({ type: 'round-start', round })
        }
      }
      syncState()
      return events
    }

    // ───────────── Phase 'playing' ─────────────
    const actionsByPlayer: [PlayerAction[], PlayerAction[]] = [[], []]
    for (const action of actions) {
      actionsByPlayer[action.player].push(action)
    }

    const impulse: [number, number] = [0, 0]
    const wantEcho: [boolean, boolean] = [false, false]
    const startedChargeThisTick: [boolean, boolean] = [false, false]

    // 1. Traiter les actions de chaque joueur indépendamment (sans modifier le noyau ni l'écho)
    for (const id of [0, 1] as const) {
      const p = players[id]
      if (held[id] && p.phase === 'idle' && actionsByPlayer[id].length === 0) {
        actionsByPlayer[id].push({ player: id, type: 'chargeStart' })
      }
      for (const action of actionsByPlayer[id]) {
        switch (action.type) {
          case 'chargeStart': {
            if (p.phase === 'idle') {
              p.phase = 'charging'
              p.phaseTicks = tick <= kept[id].until ? kept[id].ticks : 0
              kept[id].until = -1
              p.phaseDurationTicks = overloadTicks
              p.phaseDurationMs = config.charge.overloadMs
              p.power = computeChargePower(p.phaseTicks)
              p.echoArmed = p.phaseTicks >= echoTicks
              p.passiveTicks = 0
              startedChargeThisTick[id] = true
              events.push({ type: 'charge-start', player: id })
            }
            break
          }
          case 'chargeRelease': {
            if (p.phase === 'charging') {
              const travel = computeChargeTravel(p.phaseTicks)
              const power = config.charge.fullTravel > 0 ? travel / config.charge.fullTravel : 0
              const armed = p.echoArmed
              impulse[id] += pushDir(id) * travel * damping
              if (armed) wantEcho[id] = true
              p.phase = 'recovering'
              p.phaseTicks = 0
              p.phaseDurationTicks = chargeRecoveryTicks
              p.phaseDurationMs = config.charge.recoveryMs
              p.power = 0
              p.echoArmed = false
              events.push({ type: 'push', player: id, power })
            }
            break
          }
          case 'chargeCancel': {
            if (p.phase === 'charging') {
              p.phase = 'idle'
              p.phaseTicks = 0
              p.phaseDurationTicks = 0
              p.phaseDurationMs = 0
              p.power = 0
              p.echoArmed = false
              events.push({ type: 'charge-cancel', player: id })
            }
            break
          }
          case 'parry': {
            if (p.phase === 'idle') {
              p.phase = 'parrying'
              p.phaseTicks = 0
              p.phaseDurationTicks = parryActiveTicks
              p.phaseDurationMs = config.parry.activeMs
              p.power = 0
              p.echoArmed = false
              events.push({ type: 'parry-start', player: id })
            } else if (p.phase === 'charging') {
              kept[id].ticks = Math.floor(p.phaseTicks * config.feint.keepRatio)
              // Un écho arrive : le bouton pare tout de suite. Sinon c'est une feinte.
              const guard = echo?.target === id
              kept[id].until = tick + (guard ? parryActiveTicks : feintTicks) + feintKeepTicks
              p.phase = guard ? 'parrying' : 'feinting'
              p.phaseTicks = 0
              p.phaseDurationTicks = guard ? parryActiveTicks : feintTicks
              p.phaseDurationMs = guard ? config.parry.activeMs : config.feint.signalMs
              p.power = 0
              p.echoArmed = false
              events.push({ type: guard ? 'parry-start' : 'feint', player: id })
            }
            break
          }
        }
      }
    }

    // 2. Avancer les phases des joueurs d'un pas entier
    for (const id of [0, 1] as const) {
      const p = players[id]
      if (p.phase === 'charging') {
        p.phaseTicks += 1
        if (p.phaseTicks >= overloadTicks) {
          p.phase = 'stunned'
          held[id] = false
          p.phaseTicks = 0
          p.phaseDurationTicks = stunTicks
          p.phaseDurationMs = config.charge.stunMs
          p.power = 0
          p.echoArmed = false
          events.push({ type: 'overload', player: id })
        } else {
          p.power = computeChargePower(p.phaseTicks)
          if (!p.echoArmed && p.phaseTicks >= echoTicks) {
            p.echoArmed = true
            events.push({ type: 'echo-armed', player: id })
          }
        }
      } else if (p.phase === 'parrying') {
        p.phaseTicks += 1
      } else if (p.phase === 'feinting') {
        p.phaseTicks += 1
        if (p.phaseTicks >= p.phaseDurationTicks) {
          p.phase = 'idle'
          p.phaseTicks = 0
          p.phaseDurationTicks = 0
          p.phaseDurationMs = 0
        }
      } else if (p.phase === 'recovering') {
        p.phaseTicks += 1
        if (p.phaseTicks >= p.phaseDurationTicks) {
          p.phase = 'idle'
          p.phaseTicks = 0
          p.phaseDurationTicks = 0
          p.phaseDurationMs = 0
        }
      } else if (p.phase === 'stunned') {
        p.phaseTicks += 1
        if (p.phaseTicks >= p.phaseDurationTicks) {
          p.phase = 'idle'
          p.phaseTicks = 0
          p.phaseDurationTicks = 0
          p.phaseDurationMs = 0
        }
      }
    }

    // 3. Traiter l'écho existant (vérifie les parades actives sur ce pas avant expiration)
    let echoImpulse = 0
    if (echo !== null) {
      echo.remainingTicks -= 1
      if (echo.remainingTicks <= 0) {
        const targetPlayer = players[echo.target]
        if (targetPlayer.phase === 'parrying') {
          // Parade réussie : libère immédiatement le joueur pour contre-attaquer
          targetPlayer.phase = 'idle'
          targetPlayer.phaseTicks = 0
          targetPlayer.phaseDurationTicks = 0
          targetPlayer.phaseDurationMs = 0
          if (!echo.reversed) {
            const newDir: 1 | -1 = echo.dir === 1 ? -1 : 1
            const newTarget: PlayerId = echo.owner
            echo = {
              owner: echo.owner,
              dir: newDir,
              target: newTarget,
              remainingTicks: echoReversedDelayTicks,
              totalTicks: echoReversedDelayTicks,
              totalMs: config.echo.reversedDelayMs,
              power: config.echo.reversedRatio,
              reversed: true,
            }
            events.push({ type: 'echo-reversed', player: targetPlayer.id, dir: newDir })
          } else {
            events.push({ type: 'echo-dissipated', player: targetPlayer.id })
            echo = null
          }
        } else {
          const echoTravel = echo.power * config.charge.fullTravel
          echoImpulse = echo.dir * echoTravel * damping
          lastHitTick[echo.target] = tick
          events.push({ type: 'echo-fired', dir: echo.dir, power: echo.power })
          echo = null
        }
      }
    }

    // 4. Expirer les fenêtres de parade sans succès
    for (const id of [0, 1] as const) {
      const p = players[id]
      if (p.phase === 'parrying' && p.phaseTicks >= p.phaseDurationTicks) {
        const startedTick = tick - p.phaseTicks
        const timing = echo?.target === id ? 'early' : startedTick - lastHitTick[id] <= parryLateTicks ? 'late' : 'none'
        p.phase = 'recovering'
        p.phaseTicks = 0
        p.phaseDurationTicks = parryRecoveryTicks
        p.phaseDurationMs = config.parry.recoveryMs
        events.push({ type: 'parry-miss', player: id, timing })
      }
    }

    // 5. Traiter les nouvelles demandes d'écho (symétriquement, sans priorité de joueur)
    if (wantEcho[0] || wantEcho[1]) {
      if (echo !== null) {
        if (wantEcho[0]) events.push({ type: 'echo-refused', player: 0 })
        if (wantEcho[1]) events.push({ type: 'echo-refused', player: 1 })
      } else if (wantEcho[0] && wantEcho[1]) {
        // Demandes simultanées : annulées mutuellement pour préserver la symétrie exacte
        events.push({ type: 'echo-refused', player: 0 })
        events.push({ type: 'echo-refused', player: 1 })
      } else {
        const owner: PlayerId = wantEcho[0] ? 0 : 1
        const dir = pushDir(owner)
        const target: PlayerId = owner === 0 ? 1 : 0
        echo = {
          owner,
          dir,
          target,
          remainingTicks: echoDelayTicks,
          totalTicks: echoDelayTicks,
          totalMs: config.echo.delayMs,
          power: config.echo.ratio,
          reversed: false,
        }
        events.push({ type: 'echo-scheduled', player: owner, dir })
      }
    }

    // 6. Passivité et dérive
    for (const id of [0, 1] as const) {
      const p = players[id]
      if (p.phase === 'charging' || startedChargeThisTick[id]) {
        p.passiveTicks = 0
      } else {
        p.passiveTicks += 1
      }
    }
    const p0Passive = players[0].passiveTicks >= passivityAfterTicks
    const p1Passive = players[1].passiveTicks >= passivityAfterTicks
    const rawDrift = (p1Passive ? 1 : 0) - (p0Passive ? 1 : 0)
    drift = rawDrift === 0 ? 0 : (rawDrift as -1 | 1)

    // 7. Physique du noyau (contributions des deux joueurs additionnées symétriquement)
    const combinedPlayerImpulse = impulse[0] + impulse[1]
    coreVel = cleanZero(coreVel + combinedPlayerImpulse + echoImpulse)
    const deltaPos = coreVel * posFactor + drift * config.passivity.driftPerSec * dt
    corePos = cleanZero(corePos + deltaPos)
    coreVel = cleanZero(coreVel * decay)
    if (Math.abs(coreVel) < 1e-12) coreVel = 0

    if (corePos >= 1) {
      corePos = 1
      coreVel = 0
      finishRound(0, 'edge', events)
      syncState()
      return events
    }
    if (corePos <= -1) {
      corePos = -1
      coreVel = 0
      finishRound(1, 'edge', events)
      syncState()
      return events
    }

    // 8. Chronomètre de manche et prolongation
    roundRemainingTicks -= 1
    if (!overtime) {
      if (roundRemainingTicks <= 0) {
        if (Math.abs(corePos) > config.tieTolerance) {
          finishRound(corePos > 0 ? 0 : 1, 'time', events)
        } else {
          overtime = true
          roundRemainingTicks = overtimeTicks
          events.push({ type: 'overtime' })
        }
      }
    } else {
      if (Math.abs(corePos) > config.overtimeLead) {
        finishRound(corePos > 0 ? 0 : 1, 'overtime', events)
      } else if (roundRemainingTicks <= 0) {
        if (Math.abs(corePos) > config.tieTolerance) {
          finishRound(corePos > 0 ? 0 : 1, 'overtime', events)
        } else {
          finishRound(null, 'null', events)
        }
      }
    }

    syncState()
    return events
  }

  return {
    get state() {
      return currentState
    },
    start,
    step,
    pause,
    resume,
  }
}
