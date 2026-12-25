import type { EchoState, GameEvent, GameState, MatchPhase, PlayerPhase, PlayerState } from '@/contracts'
import { defaultConfig as cfg } from '@/contracts/config'

/** États scénarisés pour les captures : aucun moteur, seulement des instantanés plausibles. */
type Half = Partial<Omit<PlayerState, 'id'>>
interface Spec {
  phase?: MatchPhase
  core?: number
  vel?: number
  left?: Half
  right?: Half
  echo?: Partial<EchoState> | null
  overtime?: boolean
  drift?: -1 | 0 | 1
  winner?: 0 | 1 | null
  view?: 'menu' | 'match'
  /** Événements envoyés `before` millisecondes avant la capture. */
  events?: readonly (readonly [before: number, e: GameEvent])[]
}
const half = (id: 0 | 1, h: Half = {}): PlayerState => {
  const phase = h.phase ?? 'idle', ms = h.phaseMs ?? 400
  const total: Record<PlayerPhase, number> = { idle: 0, charging: cfg.charge.overloadMs, parrying: cfg.parry.activeMs, feinting: cfg.feint.signalMs, recovering: cfg.charge.recoveryMs, stunned: cfg.charge.stunMs }
  return { id, phase, phaseMs: ms, phaseDurationMs: total[phase], power: phase === 'charging' ? Math.min(ms / cfg.charge.echoMs, 1) : 0, echoArmed: phase === 'charging' && ms >= cfg.charge.echoMs, passiveMs: 0, roundsWon: 0, ...h }
}
export const SCENES: Record<string, Spec> = {
  menu: { phase: 'idle', view: 'menu' },
  countdown: { phase: 'countdown' },
  idle: {},
  charge: { left: { phase: 'charging', phaseMs: 900 } },
  chargeBoth: { left: { phase: 'charging', phaseMs: 700 }, right: { phase: 'charging', phaseMs: 1350 } },
  armed: { left: { phase: 'charging', phaseMs: 1700 } },
  danger: { right: { phase: 'charging', phaseMs: 2380 }, core: -0.3 },
  push: { left: { phase: 'recovering', phaseMs: 90 }, core: -0.12, vel: 1.3, events: [[90, { type: 'push', player: 0, power: 0.9 }]] },
  pushRight: { right: { phase: 'recovering', phaseMs: 90 }, core: 0.12, vel: -1.3, events: [[90, { type: 'push', player: 1, power: 0.9 }]] },
  echo: { core: 0.2, echo: { owner: 0, dir: 1, target: 1, remainingMs: 1150, totalMs: 1500, power: 0.45 }, right: { phase: 'charging', phaseMs: 500 } },
  echoLate: { core: 0.1, echo: { owner: 0, dir: 1, target: 1, remainingMs: 180, totalMs: 1500, power: 0.45 } },
  echoRight: { core: -0.25, echo: { owner: 1, dir: -1, target: 0, remainingMs: 820, totalMs: 1500, power: 0.45 } },
  fired: { core: 0.28, vel: 1.2, events: [[130, { type: 'echo-fired', dir: 1, power: 0.45 }]] },
  reversed: { core: 0.05, echo: { owner: 1, dir: -1, target: 0, remainingMs: 760, totalMs: 900, power: 0.45, reversed: true }, right: { phase: 'parrying', phaseMs: 200 }, events: [[250, { type: 'parry-start', player: 1 }], [120, { type: 'echo-reversed', player: 1, dir: -1 }]] },
  overload: { left: { phase: 'stunned', phaseMs: 260 }, core: -0.4, events: [[260, { type: 'overload', player: 0 }]] },
  overloadRight: { right: { phase: 'stunned', phaseMs: 500 }, core: 0.3, events: [[500, { type: 'overload', player: 1 }]] },
  feint: { left: { phase: 'feinting', phaseMs: 150 }, events: [[150, { type: 'feint', player: 0 }]] },
  parry: { right: { phase: 'parrying', phaseMs: 150 }, core: 0.15, events: [[150, { type: 'parry-start', player: 1 }]] },
  parryLeft: { left: { phase: 'parrying', phaseMs: 150 }, core: -0.15, events: [[150, { type: 'parry-start', player: 0 }]] },
  edge: { core: 0.88, vel: 0.4, left: { roundsWon: 1 }, right: { phase: 'charging', phaseMs: 300 } },
  overtime: { core: -0.08, overtime: true, left: { roundsWon: 1 }, right: { roundsWon: 1 } },
  drift: { core: 0.1, drift: -1 },
  roundOver: { phase: 'round-over', core: 1, winner: 0, left: { roundsWon: 1 }, events: [[500, { type: 'round-over', winner: 0, reason: 'edge' }]] },
  roundRight: { phase: 'round-over', core: -1, winner: 1, right: { roundsWon: 1 }, events: [[500, { type: 'round-over', winner: 1, reason: 'edge' }]] },
  victory: { phase: 'match-over', core: 1, winner: 0, left: { roundsWon: 2 }, right: { roundsWon: 1 }, events: [[1300, { type: 'match-over', winner: 0 }]] },
  victoryRight: { phase: 'match-over', core: -1, winner: 1, right: { roundsWon: 2 }, events: [[1300, { type: 'match-over', winner: 1 }]] },
}

/** État de la scène `ms` millisecondes avant l'instant de la capture. */
export function stateOf(name: string, before = 0): GameState {
  const s = SCENES[name] ?? {}, phase = s.phase ?? 'playing'
  const age = (h?: Half): Half | undefined => {
    if (!h?.phase || h.phase === 'idle') return h
    const ms = (h.phaseMs ?? 0) - before
    return ms >= 0 ? { ...h, phaseMs: ms } : { ...h, phase: 'idle', phaseMs: 0 }
  }
  const e = s.echo, left = e ? (e.remainingMs ?? 800) + before : 0
  return {
    tick: 0, phase, paused: false, phaseRemainingMs: 1200, round: 1, roundRemainingMs: 14000, overtime: s.overtime ?? false,
    core: { position: (s.core ?? 0) - ((s.vel ?? 0) * before) / 1000, velocity: s.vel ?? 0 },
    players: [half(0, age(s.left)), half(1, age(s.right))],
    echo: e && left <= (e.totalMs ?? 1500) ? ({ owner: 0, dir: 1, target: 1, totalMs: 1500, power: 0.45, reversed: false, ...e, remainingMs: left } as EchoState) : null,
    drift: s.drift ?? 0, lastRoundWinner: s.winner ?? null, matchWinner: phase === 'match-over' ? (s.winner ?? null) : null,
  }
}
