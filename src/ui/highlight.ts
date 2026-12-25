import type { GameEvent, GameState, PlayerId } from '@/contracts'
import { defaultConfig } from '@/contracts/config'

/** Un fait marquant, tiré des événements et du chemin du noyau. `n` : échos, secondes ou part de la piste en pour cent. */
export interface Moment {
  kind: 'comeback' | 'reversed' | 'fast' | 'overtime' | 'echo' | 'run' | 'overload'
  player: PlayerId
  n: number
}

/** Le noyau était au moins aussi loin chez soi, et la manche est gagnée. */
const COMEBACK = 0.5
const FAST_S = 8
/** Une poussée plus courte ne se raconte pas. */
const WORTH_PCT = 15

interface Side {
  /** Point le plus proche de son propre bord, 0 à 1. */
  worst: number
  /** Plus long trajet du noyau en sa faveur, d'une seule traite. */
  run: number
  reversed: number
  overloads: number
}
const side = (): Side => ({ worst: 0, run: 0, reversed: 0, overloads: 0 })
const pct = (travel: number) => Math.round(travel * 50)

/** Suit un match et retient ce qui mérite d'être raconté. Aucun DOM, aucune règle de jeu. */
export class Moments {
  /** Fait de la dernière manche, pour son vainqueur. Nul : rien de plus que la raison de la victoire. */
  round: Moment | null = null
  private now = [side(), side()] as [Side, Side]
  private wins: Moment[] = []
  private total = [0, 0] as [number, number]
  private best = [0, 0] as [number, number]
  /** Élan en cours : qui pousse, et d'où le noyau est parti. */
  private push: { player: PlayerId; from: number; echo: boolean } | null = null

  reset() {
    this.round = this.push = null
    this.now = [side(), side()]
    this.wins = []
    this.total = [0, 0]
    this.best = [0, 0]
  }

  onFrame(s: GameState) {
    if (s.phase === 'playing') this.track(s.core.position)
  }
  private track(x: number) {
    const [a, b] = this.now
    a.worst = Math.max(a.worst, -x)
    b.worst = Math.max(b.worst, x)
    const p = this.push
    if (p) this.now[p.player].run = Math.max(this.now[p.player].run, (x - p.from) * (p.player ? -1 : 1))
  }

  onEvent(e: GameEvent, s: GameState) {
    switch (e.type) {
      case 'round-start':
        this.now = [side(), side()]
        this.push = null
        break
      case 'push':
      case 'echo-fired': {
        const player: PlayerId = e.type === 'push' ? e.player : e.dir > 0 ? 0 : 1
        // Une poussée qui prolonge la sienne compte dans le même élan
        const going = this.push?.player === player && s.core.velocity * (player ? -1 : 1) > 0.02
        this.push = { player, from: going ? this.push!.from : s.core.position, echo: e.type === 'echo-fired' }
        break
      }
      case 'echo-reversed':
        this.now[e.player].reversed++
        this.total[e.player]++
        break
      case 'overload':
        this.now[e.player].overloads++
        break
      case 'round-over':
        this.track(s.core.position)
        for (const p of [0, 1] as const) this.best[p] = Math.max(this.best[p], pct(this.now[p].run))
        this.round = e.winner === null ? null : this.judge(e.winner, e.reason, (defaultConfig.roundMs - s.roundRemainingMs) / 1000)
        if (this.round) this.wins.push(this.round)
        this.push = null
        break
    }
  }

  private judge(player: PlayerId, reason: string, seconds: number): Moment | null {
    const me = this.now[player], it = (kind: Moment['kind'], n = 0): Moment => ({ kind, player, n })
    if (me.worst >= COMEBACK) return it('comeback')
    if (me.reversed) return it('reversed', me.reversed)
    if (reason === 'overtime') return it('overtime')
    if (reason === 'edge' && seconds <= FAST_S) return it('fast', Math.max(1, Math.ceil(seconds)))
    if (reason === 'edge' && this.push?.player === player && this.push.echo) return it('echo')
    if (pct(me.run) >= WORTH_PCT) return it('run', pct(me.run))
    if (this.now[player ? 0 : 1].overloads) return it('overload')
    return null
  }

  /** Le meilleur souvenir de ce camp sur tout le match, même battu. */
  match(player: PlayerId): Moment | null {
    const mine = this.wins.filter((m) => m.player === player), find = (k: Moment['kind']) => mine.find((m) => m.kind === k)
    const reversed: Moment | null = this.total[player] ? { kind: 'reversed', player, n: this.total[player] } : null
    const fast = mine.filter((m) => m.kind === 'fast').sort((a, b) => a.n - b.n)[0]
    const run: Moment | null = this.best[player] >= WORTH_PCT ? { kind: 'run', player, n: this.best[player] } : null
    return find('comeback') ?? reversed ?? find('overtime') ?? fast ?? run ?? find('echo') ?? null
  }
}
