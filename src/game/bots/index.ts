import type { Bot, BotLevel, BotOptions, BotProfile, GameState, PlayerAction, PlayerId, PlayerPhase } from '@/contracts'
import { pushDir } from '@/contracts'
import { defaultConfig } from '@/contracts/config'

interface PerceivedState {
  round: number
  roundRemainingMs: number
  overtime: boolean
  corePos: number
  coreVel: number
  myPhase: PlayerPhase
  myPhaseMs: number
  myRoundsWon: number
  oppPhase: PlayerPhase
  oppPhaseMs: number
  oppEchoArmed: boolean
  oppRoundsWon: number
  echoOwner: PlayerId | null
  echoTarget: PlayerId | null
  echoRemainingMs: number
  echoTotalMs: number
  echoReversed: boolean
}

interface LevelParams {
  delayTicks: number
  timingErrorMs: number
  parryForgetChance: number
  counterParryForgetChance: number
  hesitationMinMs: number
  hesitationMaxMs: number
  overloadMistakeChance: number
  chargeJitterMs: number
  /** Progression de la durée de charge de base (0 = débutant court, 1 = optimal). */
  chargeSkill: number
  /** Intensité d'adaptation face à un adversaire qui ne pare pas. */
  adaptStrength: number
  /** Bonus d'intention de parade aux niveaux élevés (comble une partie des oublis tactiques). */
  parryDiscipline: number
  /** Bonus d'intention d'écho aux niveaux élevés quand aucun écho n'est actif. */
  echoDiscipline: number
  /** Marge supplémentaire au-dessus de 1500 ms quand on vise un écho. */
  echoMarginMs: number
  echoSpreadMs: number
  /** Permet des optimisations tactiques avancées (glisser une charge avant parade, finir 1500 ms). */
  tacticalSkill: number
}

const LEVEL_PARAMS: Record<BotLevel, LevelParams> = {
  1: {
    delayTicks: 18, // 300 ms
    timingErrorMs: 250,
    parryForgetChance: 0.58,
    counterParryForgetChance: 0.78,
    hesitationMinMs: 260,
    hesitationMaxMs: 680,
    overloadMistakeChance: 0.14,
    chargeJitterMs: 240,
    chargeSkill: 0.0,
    adaptStrength: 0.0,
    parryDiscipline: 0.0,
    echoDiscipline: -0.04,
    echoMarginMs: 120,
    echoSpreadMs: 160,
    tacticalSkill: 0.0,
  },
  2: {
    delayTicks: 16, // ~267 ms
    timingErrorMs: 185,
    parryForgetChance: 0.4,
    counterParryForgetChance: 0.56,
    hesitationMinMs: 215,
    hesitationMaxMs: 510,
    overloadMistakeChance: 0.075,
    chargeJitterMs: 180,
    chargeSkill: 0.04,
    adaptStrength: 0.08,
    parryDiscipline: 0.08,
    echoDiscipline: 0.0,
    echoMarginMs: 100,
    echoSpreadMs: 145,
    tacticalSkill: 0.1,
  },
  3: {
    delayTicks: 15, // 250 ms
    timingErrorMs: 128,
    parryForgetChance: 0.23,
    counterParryForgetChance: 0.36,
    hesitationMinMs: 130,
    hesitationMaxMs: 292,
    overloadMistakeChance: 0.026,
    chargeJitterMs: 124,
    chargeSkill: 0.42,
    adaptStrength: 0.5,
    parryDiscipline: 0.36,
    echoDiscipline: 0.11,
    echoMarginMs: 70,
    echoSpreadMs: 118,
    tacticalSkill: 0.42,
  },
  4: {
    delayTicks: 13, // ~217 ms
    timingErrorMs: 112,
    parryForgetChance: 0.19,
    counterParryForgetChance: 0.28,
    hesitationMinMs: 120,
    hesitationMaxMs: 266,
    overloadMistakeChance: 0.014,
    chargeJitterMs: 108,
    chargeSkill: 0.58,
    adaptStrength: 0.66,
    parryDiscipline: 0.48,
    echoDiscipline: 0.14,
    echoMarginMs: 58,
    echoSpreadMs: 100,
    tacticalSkill: 0.56,
  },
  5: {
    delayTicks: 12, // 200 ms
    timingErrorMs: 92,
    parryForgetChance: 0.14,
    counterParryForgetChance: 0.2,
    hesitationMinMs: 110,
    hesitationMaxMs: 244,
    overloadMistakeChance: 0.006,
    chargeJitterMs: 90,
    chargeSkill: 0.72,
    adaptStrength: 0.95,
    parryDiscipline: 0.64,
    echoDiscipline: 0.18,
    echoMarginMs: 46,
    echoSpreadMs: 84,
    tacticalSkill: 0.75,
  },
}

interface ProfileParams {
  parryWill: number
  parryWillMax: number
  counterParryWill: number
  counterParryWillMax: number
  echoChance: number
  echoChanceMax: number
  feintChance: number
  lowChargeMinMs: number
  lowChargeMaxMs: number
  highChargeMinMs: number
  highChargeMaxMs: number
  counterAttackBoostMs: number
  neutralPauseMs: number
  cadenceMult: number
  adaptEchoBonus: number
}

const PROFILE_PARAMS: Record<BotProfile, ProfileParams> = {
  aggressive: {
    parryWill: 0.48,
    parryWillMax: 0.86,
    counterParryWill: 0.42,
    counterParryWillMax: 0.8,
    echoChance: 0.22,
    echoChanceMax: 0.42,
    feintChance: 0.015,
    lowChargeMinMs: 860,
    lowChargeMaxMs: 1260,
    highChargeMinMs: 1080,
    highChargeMaxMs: 1340,
    counterAttackBoostMs: 160,
    neutralPauseMs: 0,
    cadenceMult: 0.48,
    adaptEchoBonus: 0.42,
  },
  defensive: {
    parryWill: 0.94,
    parryWillMax: 0.99,
    counterParryWill: 0.82,
    counterParryWillMax: 0.94,
    echoChance: 0.24,
    echoChanceMax: 0.46,
    feintChance: 0.03,
    lowChargeMinMs: 860,
    lowChargeMaxMs: 1280,
    highChargeMinMs: 1280,
    highChargeMaxMs: 1470,
    counterAttackBoostMs: 260,
    neutralPauseMs: 115,
    cadenceMult: 1.0,
    adaptEchoBonus: 0.46,
  },
  'echo-master': {
    parryWill: 0.66,
    parryWillMax: 0.88,
    counterParryWill: 0.96,
    counterParryWillMax: 0.99,
    echoChance: 0.68,
    echoChanceMax: 0.86,
    feintChance: 0.07,
    lowChargeMinMs: 900,
    lowChargeMaxMs: 1340,
    highChargeMinMs: 1320,
    highChargeMaxMs: 1490,
    counterAttackBoostMs: 220,
    neutralPauseMs: 76,
    cadenceMult: 0.96,
    adaptEchoBonus: 0.28,
  },
}

function createRng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function createBot(options: BotOptions): Bot {
  const { player, profile, level, seed } = options
  const opp: PlayerId = player === 0 ? 1 : 0
  const dir = pushDir(player)
  const tickMs = defaultConfig.tickMs
  const lp = LEVEL_PARAMS[level]
  const pp = PROFILE_PARAMS[profile]
  const delayTicks = lp.delayTicks
  const delayMs = delayTicks * tickMs

  const chargeRecoveryTicks = Math.max(1, Math.round(defaultConfig.charge.recoveryMs / tickMs))
  const echoTicks = Math.max(1, Math.round(defaultConfig.charge.echoMs / tickMs))
  const parryTotalTicks = Math.max(
    1,
    Math.round((defaultConfig.parry.activeMs + defaultConfig.parry.recoveryMs) / tickMs),
  )
  const feintTicks = Math.max(1, Math.round(defaultConfig.feint.signalMs / tickMs))
  const stunTicks = Math.max(1, Math.round(defaultConfig.charge.stunMs / tickMs))
  const overloadTicks = Math.max(1, Math.round(defaultConfig.charge.overloadMs / tickMs))

  let rng = createRng(seed)

  // Tampon circulaire pour la vue retardée de l'état (200..300 ms)
  const bufferCap = delayTicks + 1
  const buffer: (PerceivedState | undefined)[] = new Array(bufferCap)
  let bufHead = 0
  let bufCount = 0

  let lastRound = -1
  let lastTick = -1

  // Suivi moteur local du bot (évite d'envoyer des doublons pendant le délai de perception)
  let localPhase: 'idle' | 'charging' | 'cooldown' = 'idle'
  let localChargeTicks = 0
  let targetChargeTicks = 0
  let willFeint = false
  let feintAtTicks = 0
  let cooldownTicks = 0
  let waitTicks = 0
  let counterAttackPending = false

  // Suivi de l'écho perçu pour tirer une seule décision (oubli + erreur de timing) par écho
  let trackedEchoKey = ''
  let trackedEchoLastRem = -1
  let willParryEcho = false
  let parryTriggerRemainingMs = 0
  let parryAttemptedForEcho = false

  // Observation publique (retardée) de la propension de l'adversaire à parer sur le match
  let oppEchoesFaced = 0
  let oppEchoesParried = 0
  let oppParrySeenCount = 0
  let prevOppPhase: PlayerPhase = 'idle'
  let outgoingEchoActive = false
  let outgoingEchoReversed = false
  let outgoingEchoLastRem = 0

  const rand = (): number => rng()
  const randRange = (min: number, max: number): number => min + rand() * (max - min)
  const triJitter = (amp: number): number => (rand() - rand()) * amp
  const lerp = (a: number, b: number, t: number): number => a + (b - a) * t

  const clearMatchMemory = (): void => {
    oppEchoesFaced = 0
    oppEchoesParried = 0
    oppParrySeenCount = 0
    prevOppPhase = 'idle'
    outgoingEchoActive = false
    outgoingEchoReversed = false
    outgoingEchoLastRem = 0
  }

  const clearRoundState = (): void => {
    bufHead = 0
    bufCount = 0
    localPhase = 'idle'
    localChargeTicks = 0
    targetChargeTicks = 0
    willFeint = false
    feintAtTicks = 0
    cooldownTicks = 0
    waitTicks = Math.round(randRange(lp.hesitationMinMs * 0.4, lp.hesitationMaxMs * 0.7) / tickMs)
    counterAttackPending = false
    trackedEchoKey = ''
    trackedEchoLastRem = -1
    willParryEcho = false
    parryTriggerRemainingMs = 0
    parryAttemptedForEcho = false
    outgoingEchoActive = false
    outgoingEchoReversed = false
    outgoingEchoLastRem = 0
  }

  const reset = (): void => {
    rng = createRng(seed)
    lastRound = -1
    lastTick = -1
    clearMatchMemory()
    clearRoundState()
  }

  const captureSnapshot = (state: GameState): PerceivedState => {
    const me = state.players[player]
    const other = state.players[opp]
    const e = state.echo
    return {
      round: state.round,
      roundRemainingMs: state.roundRemainingMs,
      overtime: state.overtime,
      corePos: state.core.position,
      coreVel: state.core.velocity,
      myPhase: me.phase,
      myPhaseMs: me.phaseMs,
      myRoundsWon: me.roundsWon,
      oppPhase: other.phase,
      oppPhaseMs: other.phaseMs,
      oppEchoArmed: other.echoArmed,
      oppRoundsWon: other.roundsWon,
      echoOwner: e ? e.owner : null,
      echoTarget: e ? e.target : null,
      echoRemainingMs: e ? e.remainingMs : 0,
      echoTotalMs: e ? e.totalMs : 0,
      echoReversed: e ? e.reversed : false,
    }
  }

  const pushAndReadDelayed = (state: GameState): PerceivedState => {
    const snap = captureSnapshot(state)
    const writeIdx = (bufHead + bufCount) % bufferCap
    if (bufCount < bufferCap) {
      buffer[writeIdx] = snap
      bufCount += 1
    } else {
      buffer[bufHead] = snap
      bufHead = (bufHead + 1) % bufferCap
    }
    return buffer[bufHead] as PerceivedState
  }

  const observeOpponent = (p: PerceivedState): void => {
    if (p.oppPhase === 'parrying' && prevOppPhase !== 'parrying') {
      oppParrySeenCount += 1
    }
    prevOppPhase = p.oppPhase

    const echoTargetingOpp = p.echoTarget === opp
    if (echoTargetingOpp) {
      outgoingEchoActive = true
      outgoingEchoReversed = p.echoReversed
      outgoingEchoLastRem = p.echoRemainingMs
    } else if (outgoingEchoActive) {
      if (!outgoingEchoReversed && p.echoReversed && p.echoTarget === player) {
        oppEchoesFaced += 1
        oppEchoesParried += 1
      } else if (outgoingEchoLastRem < 260) {
        oppEchoesFaced += 1
        if (outgoingEchoReversed && p.oppPhase === 'parrying') {
          oppEchoesParried += 1
        }
      }
      outgoingEchoActive = false
    }
  }

  const getOppNoParrySignal = (): number => {
    if (oppEchoesFaced === 0) return 0
    const missRate = 1 - oppEchoesParried / oppEchoesFaced
    if (missRate <= 0.65) return 0
    const severity = (missRate - 0.65) / 0.35
    const confidence = Math.min(1, oppEchoesFaced / 2)
    const zeroParryBonus = oppParrySeenCount === 0 && oppEchoesFaced >= 1 ? 0.2 : 0
    return Math.min(1, severity * confidence + zeroParryBonus)
  }

  const updateEchoPlan = (p: PerceivedState, risk: number, oppNoParry: number): void => {
    if (p.echoTarget !== player) {
      trackedEchoKey = ''
      trackedEchoLastRem = -1
      willParryEcho = false
      parryAttemptedForEcho = false
      return
    }
    const key = `${p.echoOwner}:${p.echoTarget}:${p.echoReversed ? 1 : 0}:${p.echoTotalMs}`
    const isNewEcho = key !== trackedEchoKey || p.echoRemainingMs > trackedEchoLastRem + tickMs
    trackedEchoLastRem = p.echoRemainingMs
    if (!isNewEcho) return

    trackedEchoKey = key
    parryAttemptedForEcho = false

    const baseWill = p.echoReversed
      ? lerp(pp.counterParryWill, pp.counterParryWillMax, lp.parryDiscipline)
      : lerp(pp.parryWill, pp.parryWillMax, lp.parryDiscipline)
    const baseForget = p.echoReversed ? lp.counterParryForgetChance : lp.parryForgetChance
    const punishFocus = 1 - oppNoParry * lp.adaptStrength * 0.35
    const effectiveForget = Math.max(0.01, baseForget * (1 - risk * 0.18) * punishFocus)
    const chanceToParry = Math.min(0.98, baseWill * (1 - effectiveForget) + oppNoParry * lp.adaptStrength * 0.12)
    willParryEcho = rand() < chanceToParry

    // L'écho vu dans `p` a déjà avancé de `delayMs` dans le présent.
    // On vise le milieu de la fenêtre de parade (300 ms), donc déclenchement ~145 ms avant impact réel.
    const profileErrorMult = profile === 'defensive' ? 0.78 : profile === 'echo-master' && p.echoReversed ? 0.76 : 1.06
    const error = triJitter(lp.timingErrorMs * profileErrorMult)
    parryTriggerRemainingMs = delayMs + 145 + error
  }

  const pickNextWaitTicks = (risk: number, oppNoParry: number): number => {
    const riskScale = Math.max(0.4, 1 - risk * 0.4)
    // Face à un adversaire qui ne pare jamais, le bot resserre son rythme pour le punir
    const punishTempo = 1 - oppNoParry * lp.adaptStrength * 0.65
    // Les profils patients gardent une cadence posée, légèrement plus vive aux niveaux élevés
    const pauseScale = Math.max(0.75, 1.05 - level * 0.06)
    const pauseAdd = pp.neutralPauseMs * pauseScale
    const minMs = (lp.hesitationMinMs * pp.cadenceMult + pauseAdd) * riskScale * punishTempo
    const maxMs = (lp.hesitationMaxMs * pp.cadenceMult + pauseAdd) * riskScale * punishTempo
    return Math.max(0, Math.round(randRange(minMs, maxMs) / tickMs))
  }

  const planCharge = (p: PerceivedState, risk: number, myLead: number, oppNoParry: number): void => {
    const hasEchoAlready = p.echoTarget !== null
    const projectedLead = myLead + (p.coreVel * dir) / defaultConfig.core.damping
    const edgeDanger = projectedLead < -0.82
    const estRoundRemMs = p.roundRemainingMs - delayMs
    const buzzerSoon = estRoundRemMs > 180 && estRoundRemMs < 1820 && myLead <= 0.12

    let wantEcho = false
    if (!hasEchoAlready && !edgeDanger && !buzzerSoon) {
      const baseEcho = lerp(pp.echoChance, pp.echoChanceMax, lp.chargeSkill)
      let echoProb = baseEcho + lp.echoDiscipline * 0.35 + risk * 0.14
      if (counterAttackPending) echoProb += 0.28
      if (oppNoParry > 0) echoProb += pp.adaptEchoBonus * lp.adaptStrength * oppNoParry
      if (myLead > 0.5) echoProb -= 0.1
      wantEcho = rand() < Math.min(0.95, Math.max(0.05, echoProb))
    }

    let desiredMs: number
    if (buzzerSoon && lp.tacticalSkill >= 0.4) {
      desiredMs = Math.max(260, Math.min(1440, estRoundRemMs - 140))
    } else if (edgeDanger) {
      desiredMs = randRange(520, 880)
    } else if (wantEcho) {
      desiredMs = 1500 + lp.echoMarginMs + randRange(0, lp.echoSpreadMs)
    } else {
      const cMin = lerp(pp.lowChargeMinMs, pp.highChargeMinMs, lp.chargeSkill)
      const cMax = lerp(pp.lowChargeMaxMs, pp.highChargeMaxMs, lp.chargeSkill)
      desiredMs = randRange(cMin, cMax)
      if (counterAttackPending) desiredMs += pp.counterAttackBoostMs
      if (risk > 0.2) desiredMs += 110 * risk
      if (myLead > 0.45) desiredMs -= 70
      const capMs = profile === 'aggressive' ? 1420 : 1485
      desiredMs = Math.min(capMs, Math.max(320, desiredMs))
    }

    // Erreur humaine sur la durée de charge et risque rare de surcharge
    desiredMs += triJitter(lp.chargeJitterMs)
    if (rand() < lp.overloadMistakeChance * (1 + Math.max(0, risk) * 0.5)) {
      desiredMs = defaultConfig.charge.overloadMs + 100
    } else {
      desiredMs = Math.min(defaultConfig.charge.overloadMs - 80, Math.max(200, desiredMs))
    }

    targetChargeTicks = Math.max(1, Math.round(desiredMs / tickMs))

    // Décision de feinte (réduite si l'adversaire ne pare jamais)
    willFeint = false
    feintAtTicks = 0
    if (!edgeDanger && !buzzerSoon && !counterAttackPending) {
      const noParryReduction = 1 - oppNoParry * lp.adaptStrength * 0.75
      const feintProb = pp.feintChance * (1 - Math.max(0, risk) * 0.45) * noParryReduction
      if (rand() < feintProb && targetChargeTicks > 30) {
        willFeint = true
        feintAtTicks = Math.round(randRange(280, Math.min(540, desiredMs - 120)) / tickMs)
      }
    }

    counterAttackPending = false
  }

  const decide = (state: GameState): readonly PlayerAction[] => {
    if (state.phase !== 'playing' || state.paused) return []

    if (state.tick < lastTick || (state.round === 1 && lastRound > 1)) {
      clearMatchMemory()
      clearRoundState()
      lastRound = state.round
    } else if (state.round !== lastRound) {
      clearRoundState()
      lastRound = state.round
    }
    lastTick = state.tick

    const p = pushAndReadDelayed(state)
    observeOpponent(p)
    const oppNoParry = getOppNoParrySignal()

    // Avantage territorial du bot : positif si le bot mène, négatif s'il perd
    const myLead = p.corePos * dir
    const scoreDiff = p.myRoundsWon - p.oppRoundsWon
    let risk = 0
    if (myLead < 0) risk += Math.min(0.8, -myLead * 1.1)
    else risk -= Math.min(0.35, myLead * 0.5)
    if (scoreDiff < 0) risk += 0.22
    if (p.overtime) risk += 0.25
    risk = Math.max(-0.5, Math.min(1, risk))

    // Détection d'un renversement d'écho réussi (pour lancer une contre-attaque)
    if (p.echoReversed && p.echoTarget === opp && p.echoRemainingMs > p.echoTotalMs - delayMs - 150) {
      counterAttackPending = true
    }

    updateEchoPlan(p, risk, oppNoParry)

    // Mise à jour de l'horloge interne du bot
    if (localPhase === 'charging') {
      localChargeTicks += 1
      if (localChargeTicks >= overloadTicks) {
        localPhase = 'cooldown'
        cooldownTicks = stunTicks
        localChargeTicks = 0
        return []
      }
    } else if (localPhase === 'cooldown') {
      cooldownTicks -= 1
      if (cooldownTicks > 0) return []
      localPhase = 'idle'
      cooldownTicks = 0
    }

    const echoThreatensMe = p.echoTarget === player
    const estRealEchoRemMs = echoThreatensMe ? p.echoRemainingMs - delayMs : Infinity
    const desiredParryRemMs = parryTriggerRemainingMs - delayMs
    const releaseMarginMs = defaultConfig.charge.recoveryMs + Math.max(85, Math.min(230, desiredParryRemMs + 30))

    // 1. Si le bot est en train de charger
    if (localPhase === 'charging') {
      if (echoThreatensMe && willParryEcho && !parryAttemptedForEcho && estRealEchoRemMs <= releaseMarginMs) {
        // Aux niveaux élevés, si on est à quelques pas des 1500 ms et qu'il reste assez de marge pour parer, finir la pleine charge
        const ticksToFull = echoTicks - localChargeTicks
        const canFinishFull =
          lp.tacticalSkill >= 0.7 &&
          ticksToFull > 0 &&
          ticksToFull <= 7 &&
          estRealEchoRemMs - ticksToFull * tickMs >= defaultConfig.charge.recoveryMs + 65
        if (!canFinishFull) {
          localPhase = 'cooldown'
          cooldownTicks = chargeRecoveryTicks
          localChargeTicks = 0
          return [{ player, type: 'chargeRelease' }]
        }
      }

      // Feinte planifiée
      if (willFeint && localChargeTicks >= feintAtTicks) {
        willFeint = false
        localPhase = 'cooldown'
        cooldownTicks = feintTicks
        localChargeTicks = 0
        waitTicks = Math.round(randRange(20, 80 + (5 - level) * 30) / tickMs)
        return [{ player, type: 'parry' }]
      }

      // Relâche planifiée
      if (localChargeTicks >= targetChargeTicks) {
        localPhase = 'cooldown'
        cooldownTicks = chargeRecoveryTicks
        localChargeTicks = 0
        waitTicks = pickNextWaitTicks(risk, oppNoParry)
        return [{ player, type: 'chargeRelease' }]
      }

      return []
    }

    // 2. Ici `localPhase === 'idle'`
    if (echoThreatensMe && willParryEcho && !parryAttemptedForEcho) {
      if (p.echoRemainingMs <= parryTriggerRemainingMs && estRealEchoRemMs > -80) {
        parryAttemptedForEcho = true
        localPhase = 'cooldown'
        const estHitTicks = Math.max(1, Math.round(Math.max(0, estRealEchoRemMs) / tickMs) + 1)
        cooldownTicks =
          estRealEchoRemMs >= 0 && estRealEchoRemMs <= defaultConfig.parry.activeMs
            ? Math.min(parryTotalTicks, estHitTicks)
            : parryTotalTicks
        counterAttackPending = true
        waitTicks = 0
        return [{ player, type: 'parry' }]
      }

      // Attendre avant l'écho plutôt que de se bloquer dans une charge trop longue
      const holdWindowMs = lerp(650, releaseMarginMs + 95, lp.tacticalSkill)
      if (estRealEchoRemMs < holdWindowMs) {
        return []
      }
    }

    // Attente / hésitation entre deux actions
    if (waitTicks > 0) {
      if (!(myLead < -0.55 && level >= 3)) {
        waitTicks -= 1
        return []
      }
      waitTicks = 0
    }

    // Lancer une nouvelle charge
    planCharge(p, risk, myLead, oppNoParry)
    localPhase = 'charging'
    localChargeTicks = 0
    return [{ player, type: 'chargeStart' }]
  }

  clearRoundState()

  return {
    decide,
    reset,
  }
}
