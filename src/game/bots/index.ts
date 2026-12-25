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
  /** Lecture du rythme d'un adversaire qui répète des charges longues (parade d'écho). */
  longParryRead: number
  /** Pression et contre-charge pendant les charges longues répétées de l'adversaire. */
  longCounterTempo: number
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
    timingErrorMs: 186,
    parryForgetChance: 0.42,
    counterParryForgetChance: 0.36,
    hesitationMinMs: 278,
    hesitationMaxMs: 590,
    overloadMistakeChance: 0.1,
    chargeJitterMs: 225,
    chargeSkill: 0.08,
    adaptStrength: 0.04,
    longParryRead: 0.5,
    longCounterTempo: 0.78,
    parryDiscipline: 0.06,
    echoDiscipline: -0.1,
    echoMarginMs: 110,
    echoSpreadMs: 150,
    tacticalSkill: 0.08,
  },
  2: {
    delayTicks: 16, // ~267 ms
    timingErrorMs: 150,
    parryForgetChance: 0.34,
    counterParryForgetChance: 0.1,
    hesitationMinMs: 244,
    hesitationMaxMs: 476,
    overloadMistakeChance: 0.074,
    chargeJitterMs: 215,
    chargeSkill: 0.14,
    adaptStrength: 0.06,
    longParryRead: 0.74,
    longCounterTempo: 0.94,
    parryDiscipline: 0.16,
    echoDiscipline: -0.08,
    echoMarginMs: 88,
    echoSpreadMs: 132,
    tacticalSkill: 0.28,
  },
  3: {
    delayTicks: 15, // 250 ms
    timingErrorMs: 132,
    parryForgetChance: 0.26,
    counterParryForgetChance: 0.11,
    hesitationMinMs: 284,
    hesitationMaxMs: 528,
    overloadMistakeChance: 0.028,
    chargeJitterMs: 132,
    chargeSkill: 0.34,
    adaptStrength: 0.08,
    longParryRead: 0.2,
    longCounterTempo: 0.6,
    parryDiscipline: 0.28,
    echoDiscipline: 0.04,
    echoMarginMs: 70,
    echoSpreadMs: 115,
    tacticalSkill: 0.52,
  },
  4: {
    delayTicks: 13, // ~217 ms
    timingErrorMs: 120,
    parryForgetChance: 0.19,
    counterParryForgetChance: 0.1,
    hesitationMinMs: 268,
    hesitationMaxMs: 496,
    overloadMistakeChance: 0.018,
    chargeJitterMs: 115,
    chargeSkill: 0.46,
    adaptStrength: 0.14,
    longParryRead: 0.28,
    longCounterTempo: 0.66,
    parryDiscipline: 0.36,
    echoDiscipline: 0.08,
    echoMarginMs: 58,
    echoSpreadMs: 102,
    tacticalSkill: 0.64,
  },
  5: {
    delayTicks: 12, // 200 ms
    timingErrorMs: 109,
    parryForgetChance: 0.12,
    counterParryForgetChance: 0.07,
    hesitationMinMs: 266,
    hesitationMaxMs: 490,
    overloadMistakeChance: 0.009,
    chargeJitterMs: 98,
    chargeSkill: 0.52,
    adaptStrength: 0.26,
    longParryRead: 0.32,
    longCounterTempo: 0.7,
    parryDiscipline: 0.5,
    echoDiscipline: 0.12,
    echoMarginMs: 48,
    echoSpreadMs: 88,
    tacticalSkill: 0.76,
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
    parryWill: 0.81,
    parryWillMax: 0.88,
    counterParryWill: 0.76,
    counterParryWillMax: 0.9,
    echoChance: 0.16,
    echoChanceMax: 0.3,
    feintChance: 0.03,
    lowChargeMinMs: 560,
    lowChargeMaxMs: 840,
    highChargeMinMs: 700,
    highChargeMaxMs: 980,
    counterAttackBoostMs: 140,
    neutralPauseMs: 0,
    cadenceMult: 0.74,
    adaptEchoBonus: 0.24,
  },
  defensive: {
    parryWill: 0.88,
    parryWillMax: 0.97,
    counterParryWill: 0.85,
    counterParryWillMax: 0.95,
    echoChance: 0.22,
    echoChanceMax: 0.38,
    feintChance: 0.045,
    lowChargeMinMs: 760,
    lowChargeMaxMs: 1080,
    highChargeMinMs: 940,
    highChargeMaxMs: 1240,
    counterAttackBoostMs: 200,
    neutralPauseMs: 70,
    cadenceMult: 0.92,
    adaptEchoBonus: 0.28,
  },
  'echo-master': {
    parryWill: 0.84,
    parryWillMax: 0.93,
    counterParryWill: 0.96,
    counterParryWillMax: 0.99,
    echoChance: 0.38,
    echoChanceMax: 0.57,
    feintChance: 0.095,
    lowChargeMinMs: 800,
    lowChargeMaxMs: 1160,
    highChargeMinMs: 980,
    highChargeMaxMs: 1300,
    counterAttackBoostMs: 220,
    neutralPauseMs: 58,
    cadenceMult: 0.9,
    adaptEchoBonus: 0.2,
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
  const parryActiveTicks = Math.max(1, Math.round(defaultConfig.parry.activeMs / tickMs))
  const parryRecoveryTicks = Math.max(1, Math.round(defaultConfig.parry.recoveryMs / tickMs))
  const parryTotalTicks = parryActiveTicks + parryRecoveryTicks
  const feintTicks = Math.max(1, Math.round(defaultConfig.feint.signalMs / tickMs))
  const feintKeepTicks = Math.max(1, Math.round(defaultConfig.feint.keepMs / tickMs))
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
  let localKeptTicks = 0
  let localKeptUntilTick = -1

  // Suivi de l'écho perçu pour tirer une seule décision (oubli + erreur de timing) par écho
  let trackedEchoKey = ''
  let trackedEchoLastRem = -1
  let willParryEcho = false
  let parryTriggerRemainingMs = 0
  let parryAttemptedForEcho = false

  // Observation publique (retardée) des habitudes de l'adversaire sur le match
  let oppEchoesFaced = 0
  let oppEchoesParried = 0
  let oppParrySeenCount = 0
  let oppChargesSeen = 0
  let oppEchoChargesSeen = 0
  let oppConsecEchoes = 0
  let prevOppPhase: PlayerPhase = 'idle'
  let prevOppEchoArmed = false
  let outgoingEchoActive = false
  let outgoingEchoReversed = false
  let outgoingEchoLastRem = 0
  let oppParriedDuringOutgoing = false

  const rand = (): number => rng()
  const randRange = (min: number, max: number): number => min + rand() * (max - min)
  const triJitter = (amp: number): number => (rand() - rand()) * amp
  const lerp = (a: number, b: number, t: number): number => a + (b - a) * t

  const clearMatchMemory = (): void => {
    oppEchoesFaced = 0
    oppEchoesParried = 0
    oppParrySeenCount = 0
    oppChargesSeen = 0
    oppEchoChargesSeen = 0
    oppConsecEchoes = 0
    prevOppPhase = 'idle'
    prevOppEchoArmed = false
    outgoingEchoActive = false
    outgoingEchoReversed = false
    outgoingEchoLastRem = 0
    oppParriedDuringOutgoing = false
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
    localKeptTicks = 0
    localKeptUntilTick = -1
    trackedEchoKey = ''
    trackedEchoLastRem = -1
    willParryEcho = false
    parryTriggerRemainingMs = 0
    parryAttemptedForEcho = false
    outgoingEchoActive = false
    outgoingEchoReversed = false
    outgoingEchoLastRem = 0
    oppParriedDuringOutgoing = false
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
    if (prevOppPhase === 'charging' && p.oppPhase === 'recovering') {
      oppChargesSeen += 1
      if (prevOppEchoArmed) {
        oppEchoChargesSeen += 1
        oppConsecEchoes += 1
      } else {
        oppConsecEchoes = 0
      }
    }
    prevOppPhase = p.oppPhase
    prevOppEchoArmed = p.oppEchoArmed

    const echoTargetingOpp = p.echoTarget === opp
    if (echoTargetingOpp) {
      if (!outgoingEchoActive) oppParriedDuringOutgoing = false
      outgoingEchoActive = true
      outgoingEchoReversed = p.echoReversed
      outgoingEchoLastRem = p.echoRemainingMs
      if (p.oppPhase === 'parrying' && p.echoRemainingMs < 360) {
        oppParriedDuringOutgoing = true
      }
    } else if (outgoingEchoActive) {
      if (!outgoingEchoReversed && p.echoReversed && p.echoTarget === player) {
        oppEchoesFaced += 1
        oppEchoesParried += 1
      } else if (outgoingEchoLastRem < 260) {
        oppEchoesFaced += 1
        if (outgoingEchoReversed && (p.oppPhase === 'parrying' || oppParriedDuringOutgoing)) {
          oppEchoesParried += 1
        }
      }
      outgoingEchoActive = false
      oppParriedDuringOutgoing = false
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

  /** Détecte un rythme répétitif et monotone de charges longues à écho, sans info cachée. */
  const getOppLongSpamSignal = (): number => {
    if (oppEchoChargesSeen < 2) return 0
    const echoRatio = oppEchoChargesSeen / Math.max(1, oppChargesSeen)
    if (echoRatio < 0.65) return 0
    const ratioFactor = (echoRatio - 0.65) / 0.35
    const streakFactor = Math.min(1, oppConsecEchoes / 3)
    const parryBreak = oppParrySeenCount > 0 ? 0.55 : 1
    return Math.min(1, ratioFactor * (0.6 + 0.4 * streakFactor) * parryBreak)
  }

  const updateEchoPlan = (p: PerceivedState, risk: number, oppLongSpam: number): void => {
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

    const readSignal = p.echoReversed ? oppLongSpam * 0.28 : oppLongSpam
    const readFocus = 1 - readSignal * lp.longParryRead * 0.48
    const effectiveForget = Math.max(0.01, baseForget * (1 - risk * 0.14) * readFocus)
    const bonusChance = readSignal * lp.longParryRead * 0.14
    const chanceToParry = Math.min(0.98, baseWill * (1 - effectiveForget) + bonusChance)
    willParryEcho = rand() < chanceToParry

    // L'écho vu dans `p` a déjà avancé de `delayMs` dans le présent.
    // On vise le milieu de la fenêtre de parade (300 ms), donc déclenchement ~145 ms avant impact réel.
    const profileErrorMult = profile === 'defensive' ? 0.86 : profile === 'echo-master' && p.echoReversed ? 0.72 : 1.02
    const readErrorMult = 1 - readSignal * lp.longParryRead * 0.22
    const error = triJitter(lp.timingErrorMs * profileErrorMult * readErrorMult)
    parryTriggerRemainingMs = delayMs + 145 + error
  }

  const pickNextWaitTicks = (risk: number, oppNoParry: number, oppLongSpam: number): number => {
    const riskScale = Math.max(0.45, 1 - risk * 0.36)
    const tempoBoost = Math.max(oppNoParry * lp.adaptStrength * 0.22, oppLongSpam * lp.longCounterTempo)
    const punishTempo = Math.max(0.18, 1 - tempoBoost)
    const pauseScale = Math.max(0.75, 1.05 - level * 0.06)
    const pauseAdd = pp.neutralPauseMs * pauseScale
    const minMs = (lp.hesitationMinMs * pp.cadenceMult + pauseAdd) * riskScale * punishTempo
    const maxMs = (lp.hesitationMaxMs * pp.cadenceMult + pauseAdd) * riskScale * punishTempo
    return Math.max(0, Math.round(randRange(minMs, maxMs) / tickMs))
  }

  const planCharge = (
    p: PerceivedState,
    risk: number,
    myLead: number,
    oppNoParry: number,
    oppLongSpam: number,
  ): void => {
    const hasEchoAlready = p.echoTarget !== null
    const projectedLead = myLead + (p.coreVel * dir) / defaultConfig.core.damping
    const edgeDanger = projectedLead < -0.82
    const estRoundRemMs = p.roundRemainingMs - delayMs
    const buzzerSoon = estRoundRemMs > 180 && estRoundRemMs < 1820 && myLead <= 0.12

    let wantEcho = false
    if (!hasEchoAlready && !edgeDanger && !buzzerSoon) {
      const baseEcho = lerp(pp.echoChance, pp.echoChanceMax, lp.chargeSkill)
      let echoProb = baseEcho + lp.echoDiscipline * 0.35 + risk * 0.14
      if (counterAttackPending) echoProb += 0.22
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
      if (p.oppPhase === 'charging' && p.oppPhaseMs >= 550 && oppLongSpam > 0.2) {
        desiredMs = Math.min(1150, desiredMs + 160 * lp.longCounterTempo)
      }
      if (risk > 0.2) desiredMs += 90 * risk
      if (myLead > 0.45) desiredMs -= 60
      const capMs = profile === 'aggressive' ? 1120 : 1420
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

    // Décision de feinte uniquement à partir du niveau 3, sans écho en vue
    willFeint = false
    feintAtTicks = 0
    const oppEchoImminent = p.oppPhase === 'charging' && (p.oppEchoArmed || p.oppPhaseMs >= 1100)
    if (level >= 3 && !hasEchoAlready && !oppEchoImminent && !edgeDanger && !buzzerSoon && !counterAttackPending) {
      const noParryReduction = 1 - oppNoParry * lp.adaptStrength * 0.75
      const feintProb = pp.feintChance * (1 - Math.max(0, risk) * 0.45) * noParryReduction
      if (rand() < feintProb && targetChargeTicks > 30) {
        willFeint = true
        feintAtTicks = Math.round(randRange(280, Math.min(560, desiredMs - 140)) / tickMs)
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
    const oppLongSpam = getOppLongSpamSignal()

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

    updateEchoPlan(p, risk, oppLongSpam)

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
    const clampedParryRemMs = Math.max(85, Math.min(230, desiredParryRemMs + 30))
    const releaseMarginMs = defaultConfig.charge.recoveryMs + clampedParryRemMs

    // 1. Si le bot est en train de charger
    if (localPhase === 'charging') {
      if (echoThreatensMe && willParryEcho && !parryAttemptedForEcho) {
        if (level >= 2) {
          // À partir du niveau 2 : parade directe depuis la charge, en gardant keepRatio de la charge
          if (p.echoRemainingMs <= parryTriggerRemainingMs) {
            parryAttemptedForEcho = true
            // Ne déclencher la parade directe que si l'écho existe encore dans le présent (sinon ce serait une feinte involontaire)
            if (estRealEchoRemMs > tickMs) {
              const estHitTicks = Math.max(1, Math.round(estRealEchoRemMs / tickMs))
              const willHitParry = estHitTicks <= parryActiveTicks
              localKeptTicks = Math.floor(localChargeTicks * defaultConfig.feint.keepRatio)
              localKeptUntilTick = state.tick + parryActiveTicks + feintKeepTicks
              willFeint = false
              localPhase = 'cooldown'
              cooldownTicks = willHitParry ? estHitTicks : parryTotalTicks
              localChargeTicks = 0
              counterAttackPending = willHitParry
              waitTicks = 0
              return [{ player, type: 'parry' }]
            }
          }
        } else if (estRealEchoRemMs <= releaseMarginMs) {
          // Niveau 1 : relâche sa charge avant de parer
          localPhase = 'cooldown'
          cooldownTicks = chargeRecoveryTicks
          localChargeTicks = 0
          return [{ player, type: 'chargeRelease' }]
        }
      }

      // Feinte planifiée sans écho en vue (niveau >= 3)
      if (willFeint && localChargeTicks >= feintAtTicks) {
        const oppEchoLikely = p.oppPhase === 'charging' && (p.oppEchoArmed || p.oppPhaseMs >= 1200)
        willFeint = false
        if (!echoThreatensMe && p.echoTarget === null && !oppEchoLikely) {
          localKeptTicks = Math.floor(localChargeTicks * defaultConfig.feint.keepRatio)
          localKeptUntilTick = state.tick + feintTicks + feintKeepTicks
          localPhase = 'cooldown'
          cooldownTicks = feintTicks
          localChargeTicks = 0
          waitTicks = Math.round(randRange(15, 65 + (5 - level) * 20) / tickMs)
          return [{ player, type: 'parry' }]
        }
      }

      // Relâche planifiée (sauf si niveau 2+ attend une parade directe imminente sans risque de surcharge)
      const holdForDirectParry =
        level >= 2 &&
        echoThreatensMe &&
        willParryEcho &&
        !parryAttemptedForEcho &&
        estRealEchoRemMs > tickMs &&
        estRealEchoRemMs <= releaseMarginMs + 30 &&
        localChargeTicks < overloadTicks - 4
      if (!holdForDirectParry && localChargeTicks >= targetChargeTicks) {
        localPhase = 'cooldown'
        cooldownTicks = chargeRecoveryTicks
        localChargeTicks = 0
        waitTicks = pickNextWaitTicks(risk, oppNoParry, oppLongSpam)
        return [{ player, type: 'chargeRelease' }]
      }

      return []
    }

    // 2. Ici `localPhase === 'idle'`
    if (echoThreatensMe && willParryEcho && !parryAttemptedForEcho) {
      if (p.echoRemainingMs <= parryTriggerRemainingMs && estRealEchoRemMs > -80) {
        parryAttemptedForEcho = true
        localPhase = 'cooldown'
        const estHitTicks = Math.max(1, Math.round(Math.max(0, estRealEchoRemMs) / tickMs))
        const willHitParry = estRealEchoRemMs > 0 && estHitTicks <= parryActiveTicks
        cooldownTicks = willHitParry ? estHitTicks : parryTotalTicks
        counterAttackPending = willHitParry
        waitTicks = 0
        return [{ player, type: 'parry' }]
      }

      // Attendre avant l'écho : au niveau 1 marge longue, dès niveau 2 peut charger puis parer directement
      const holdWindowMs =
        level >= 2
          ? Math.max(240, desiredParryRemMs + 110)
          : lerp(650, releaseMarginMs + 95, lp.tacticalSkill)
      if (estRealEchoRemMs < holdWindowMs) {
        return []
      }
    }

    // Attente / hésitation entre deux actions (réduite pour contrer une charge longue adverse)
    if (waitTicks > 0) {
      const oppChargingLong = p.oppPhase === 'charging' && p.oppPhaseMs >= 650 && oppLongSpam > 0.2
      if (oppChargingLong && rand() < 0.35 * lp.longCounterTempo) {
        waitTicks = 0
      } else if (!(myLead < -0.55 && level >= 3)) {
        waitTicks -= 1
        return []
      } else {
        waitTicks = 0
      }
    }

    // Lancer une nouvelle charge (en tenant compte d'une charge conservée après feinte)
    planCharge(p, risk, myLead, oppNoParry, oppLongSpam)
    localPhase = 'charging'
    localChargeTicks = state.tick <= localKeptUntilTick ? localKeptTicks : 0
    localKeptUntilTick = -1
    return [{ player, type: 'chargeStart' }]
  }

  clearRoundState()

  return {
    decide,
    reset,
  }
}