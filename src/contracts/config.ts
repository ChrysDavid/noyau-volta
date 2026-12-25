import type { ArenaId, BotLevel, BotProfile } from './index'

/** Point de départ à équilibrer par la mesure. Durées en ms, déplacements en unités normalisées. */
export const defaultConfig = {
  tickMs: 1000 / 60,
  roundsToWin: 2,
  countdownMs: 2400,
  roundOverMs: 2200,
  roundMs: 25_000,
  overtimeMs: 6_000,
  /** En prolongation, dépasser cette avance gagne aussitôt. */
  overtimeLead: 0.2,
  /** |position| en dessous de laquelle le temps écoulé donne égalité. */
  tieTolerance: 0.02,
  /** Après ce nombre de manches nulles d'affilée, le match est nul. */
  maxNullRounds: 2,

  charge: {
    lightMs: 250,
    echoMs: 1500,
    overloadMs: 2500,
    /** Déplacement total du noyau pour une poussée légère, puis à pleine charge (atteinte à echoMs). */
    lightTravel: 0.04,
    fullTravel: 0.42,
    /** Forme de la montée entre lightMs et echoMs : 1 = droite, plus petit = les charges moyennes rapportent plus. */
    curve: 0.65,
    recoveryMs: 220,
    stunMs: 1000,
  },
  parry: {
    activeMs: 300,
    recoveryMs: 500,
    /** Rythme « un, deux, pare » : temps restants de l'écho où battent l'image et le son. Appuyer au dernier réussit. */
    cueMs: [1000, 600, 200],
    /** Parade commencée moins de lateMs après l'impact : « trop tard ». */
    lateMs: 600,
  },
  /** La charge annulée par une feinte ou une parade est rendue en partie (keepRatio) si on recharge avant keepMs. */
  feint: { signalMs: 300, keepRatio: 0.5, keepMs: 1200 },
  echo: { delayMs: 1500, reversedDelayMs: 900, ratio: 0.45, reversedRatio: 0.78 },
  /** Amortissement exponentiel (1/s) : déplacement total = vitesse / damping. */
  core: { damping: 3.2 },
  passivity: { afterMs: 3000, driftPerSec: 0.05 },
}
export type GameConfig = typeof defaultConfig

/** Parcours solo : trois arènes, difficulté croissante. */
export interface Challenge {
  readonly arena: ArenaId
  readonly profile: BotProfile
  readonly level: BotLevel
}
export const challenges: readonly Challenge[] = [
  { arena: 'vonkoro', profile: 'aggressive', level: 1 },
  { arena: 'vonkoro', profile: 'defensive', level: 1 },
  { arena: 'vonkoro', profile: 'echo-master', level: 2 },
  { arena: 'bassam', profile: 'aggressive', level: 2 },
  { arena: 'bassam', profile: 'echo-master', level: 3 },
  { arena: 'bassam', profile: 'defensive', level: 3 },
  { arena: 'ebrie', profile: 'defensive', level: 4 },
  { arena: 'ebrie', profile: 'aggressive', level: 4 },
  { arena: 'ebrie', profile: 'echo-master', level: 5 },
]
