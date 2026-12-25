import { Color } from 'three'
import type { GameEvent, GameState } from '@/contracts'
import type { Champion } from './champion'
import type { Director } from './director'
import { CORE_Y, LANE, TEAM } from './layout'
import type { Particles } from './particles'

/** Traduit les événements en gerbes, éclaboussures et impulsions de caméra. */
export class Effects {
  /** Couleur de la poussière locale. */
  readonly dust = new Color('#c98a5c')
  private drop = new Color('#9fe6e4')
  private light = new Color('#fff0c4')
  private team = [new Color(TEAM[0]), new Color(TEAM[1])] as const
  private leaf = [new Color('#e8502e'), new Color('#f2a33a')] as const
  private x = 0
  private charge = 0
  private party = -1
  private acc = 0

  constructor(
    private p: Particles,
    private cam: Director,
    private who: readonly [Champion, Champion],
  ) {}

  onEvent(e: GameEvent) {
    const p = this.p
    switch (e.type) {
      case 'push': {
        const d = e.player === 0 ? 1 : -1, k = 0.35 + e.power * 0.65
        const from = -d * (LANE + 0.7)
        this.cam.punch(d * 1.9 * k, 0.5 * k, 2.2 * k)
        if (e.player === 0) {
          p.emit({ kind: 'dust', n: 16 * k, x: from, y: 0.1, z: 0.5, sx: 1.2, sz: 1.8, vx: 3.4 * k, vy: 0.9, jitter: 0.9, size: 0.42, life: 0.9, color: this.dust })
          p.emit({ kind: 'chip', n: 16 * k, x: from + 0.6, y: 0.2, z: 0.2, sx: 1.4, sz: 1.6, vx: 5.5 * k, vy: 3.6 * k, jitter: 1.5, size: 0.13, life: 0.8, color: this.dust })
        } else {
          p.emit({ kind: 'drop', n: 34 * k, x: from, y: 0.1, z: 0.2, sx: 1.4, sz: 1.8, vx: -5.2 * k, vy: 3.8 * k, jitter: 1.6, size: 0.12, life: 0.85, color: this.drop })
          p.emit({ kind: 'dust', n: 8 * k, x: from, y: 0.1, z: 0.4, sx: 1.2, sz: 1.6, vx: -3 * k, vy: 0.8, jitter: 0.8, size: 0.4, life: 0.7, color: this.drop })
        }
        p.emit({ kind: 'spark', n: 18 * k, x: this.x - d * 0.5, y: CORE_Y, z: 0.2, sy: 0.6, sz: 0.5, vx: d * 5.5 * k, jitter: 2.6, size: 0.12, life: 0.45, color: this.team[e.player] })
        break
      }
      case 'echo-fired':
        this.cam.punch(e.dir * 1.2, 0.2, 1.2)
        p.emit({ kind: 'spark', n: 26, x: this.x, y: CORE_Y, z: 0.2, sx: 0.8, sy: 1.0, sz: 0.4, vx: e.dir * 4.5, jitter: 2.2, size: 0.12, life: 0.5, color: this.light })
        break
      case 'echo-reversed':
      case 'echo-dissipated':
        this.cam.punch(e.player === 0 ? 1 : -1, 0.8, 2.6)
        p.emit({ kind: 'spark', n: 44, x: this.x, y: CORE_Y, z: 0.3, sx: 0.4, sy: 0.4, jitter: 6, size: 0.14, life: 0.55, color: e.type === 'echo-reversed' ? this.team[e.player] : this.light })
        break
      case 'overload': {
        const c = this.who[e.player]
        this.cam.punch(e.player === 0 ? -2.4 : 2.4, 1.2, -1.5)
        p.emit({ kind: 'spark', n: 40, x: c.anchor.x, y: 1.9, z: 0.8, sx: 0.8, sy: 0.8, jitter: 5, size: 0.14, life: 0.6, color: this.light })
        p.emit({ kind: 'dust', n: 14, x: c.anchor.x, y: 1.6, z: 0.8, sx: 1, sy: 0.8, vy: 1.4, jitter: 0.9, size: 0.5, life: 1.2, color: new Color('#5a5552') })
        break
      }
      case 'feint': {
        const c = this.who[e.player], d = e.player === 0 ? 1 : -1
        p.emit({ kind: e.player === 0 ? 'dust' : 'drop', n: 12, x: c.anchor.x + d * 0.6, y: 0.2, z: 0.9, sx: 0.8, vx: d * 1.6, vy: 1.2, jitter: 1, size: e.player === 0 ? 0.32 : 0.1, life: 0.6, color: e.player === 0 ? this.dust : this.drop })
        break
      }
      case 'round-over':
        this.party = e.winner ?? -1
        if (e.winner !== null) this.cam.punch(e.winner === 0 ? 3.4 : -3.4, 1.4, 4)
        break
      case 'countdown':
      case 'round-start':
        this.party = -1
        break
    }
  }

  reset() {
    this.party = -1
    this.acc = 0
    this.p.clear()
  }

  update(s: GameState, coreX: number, dt: number) {
    this.x = coreX
    this.acc += dt
    if (this.acc < 0.07) return
    this.acc = 0
    // Charge longue : la matière du camp remonte vers le champion
    for (const p of s.players) {
      if (p.phase === 'charging' && p.phaseMs > 500) {
        const c = this.who[p.id], d = p.id === 0 ? 1 : -1
        this.p.emit({ kind: p.id === 0 ? 'chip' : 'drop', n: 1.6 + this.charge, x: c.anchor.x + d * 0.3, y: 0.1, z: 0.7, sx: 1.8, sz: 1.2, vx: -d * 0.4, vy: 3.4, jitter: 0.5, size: 0.075, life: 0.7, color: p.id === 0 ? this.dust : this.drop })
      }
    }
    // Victoire : pétales de flamboyant côté Terre, gerbe d'eau côté Eau
    if (this.party >= 0 && (s.phase === 'round-over' || s.phase === 'match-over')) {
      const c = this.who[this.party as 0 | 1]
      if (this.party === 0) this.p.emit({ kind: 'petal', n: 7, x: c.anchor.x + 1.5, y: 4.2, z: 0.4, sx: 6, sy: 0.8, sz: 2.4, vx: 0.4, vy: 0.3, jitter: 0.8, size: 0.17, life: 2.4, color: this.leaf[Math.random() < 0.6 ? 0 : 1] })
      else this.p.emit({ kind: 'drop', n: 11, x: c.muzzle.x - 0.4, y: c.muzzle.y + 0.3, z: 0.9, vx: -1.6, vy: 6.4, jitter: 1.1, size: 0.12, life: 1.3, color: this.drop })
    }
  }
}
