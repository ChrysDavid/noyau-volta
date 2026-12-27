import type { GameEvent, PlayerId, PlayerState } from '@/contracts'
import { defaultConfig } from '@/contracts/config'
import { Kept } from '@/render/cue'
import { TEAM } from '@/render/layout'
import { clamp, damp } from '@/render/util'
import { fade, fill, KAOLIN, line, mix, NIGHT, type G } from './paint'

const { lightMs, echoMs, overloadMs } = defaultConfig.charge
/** Demi-longueur et demi-hauteur, en centimètres avant mise à l'échelle. */
const W = 128, H = 19
const AT = (echoMs / overloadMs) * 2 - 1, TAP = (lightMs / overloadMs) * 2 - 1

const shapes = () => {
  const plate = new Path2D(), track = new Path2D(), risk = new Path2D(), tap = new Path2D(), post = new Path2D()
  plate.moveTo(-W - 9, -H - 7); plate.lineTo(W + 7, -H - 9); plate.lineTo(W + 10, H + 7); plate.lineTo(-W - 7, H + 9); plate.closePath()
  track.rect(-W, -H, W * 2, H * 2)
  // Fin de course : hachures de plus en plus serrées, la surcharge approche
  for (let i = 0; i < 6; i++) {
    const x = W * 0.46 + i * i * 1.1 + i * 6
    risk.moveTo(x, H); risk.lineTo(x + 4 + i * 0.5, H); risk.lineTo(x + 14 + i * 0.5, -H); risk.lineTo(x + 10, -H); risk.closePath()
  }
  tap.rect(TAP * W - 1.6, -H, 3.2, H * 2)
  post.rect(AT * W - 2.4, -H - 11, 4.8, H * 2 + 11)
  return { plate, track, risk, tap, post }
}

/** Charge : position du seuil d'écho, zone de risque hachurée, puis temps d'étourdissement qui se vide. Après une feinte, la charge gardée s'amincit. */
export class Gauge {
  private alpha = 0
  private v = 0
  private mode: 'charge' | 'stun' | 'kept' = 'charge'
  private armed = 0
  private t = 0
  private s = shapes()
  private kept: Kept
  constructor(readonly id: PlayerId) {
    this.kept = new Kept(id)
  }

  onEvent(e: GameEvent) {
    this.kept.onEvent(e)
  }
  reset() {
    this.alpha = this.armed = 0
    this.kept.clear()
  }

  update(p: PlayerState, dt: number) {
    this.t += dt
    this.kept.update(p, dt)
    const charging = p.phase === 'charging', stunned = p.phase === 'stunned', keep = !charging && !stunned && this.kept.ms > 0
    const show = charging || stunned || keep
    this.alpha = damp(this.alpha, show ? 1 : 0, show ? 26 : 14, dt)
    if (charging) {
      this.mode = 'charge'
      this.v = clamp(p.phaseMs / overloadMs)
    } else if (stunned) {
      this.mode = 'stun'
      this.v = 1 - clamp(p.phaseMs / Math.max(p.phaseDurationMs, 1))
    } else if (keep) {
      this.mode = 'kept'
      this.v = this.kept.level
    }
    this.armed = damp(this.armed, charging && p.echoArmed ? 1 : 0, 20, dt)
  }

  /** `k` agrandit la jauge sur les petits écrans. */
  draw(g: G, k: number, calm: boolean) {
    if (this.alpha < 0.03) return
    const { s, v, t } = this, stun = this.mode === 'stun', kept = this.mode === 'kept', team = TEAM[this.id]
    const over = stun ? 0 : clamp((v - echoMs / overloadMs) / (1 - echoMs / overloadMs))
    g.save()
    g.scale(k * (0.86 + this.alpha * 0.14), k * (0.86 + this.alpha * 0.14))
    g.globalAlpha = this.alpha
    if (!calm && over > 0) g.translate(Math.sin(t * 90) * 3.4 * over * over, Math.sin(t * 71) * 2 * over * over)
    fill(g, s.plate, NIGHT)
    line(g, s.plate, NIGHT, 10)
    line(g, s.plate, over > 0.55 ? '#ff5b3a' : KAOLIN, 4)
    fill(g, s.track, '#33504d')
    if (!stun) fill(g, s.risk, '#e8a13c')
    const bar = new Path2D()
    if (kept) {
      // En tirets, de plus en plus minces : à reprendre avant qu'elle ne disparaisse
      const h = H * this.kept.time
      for (let x = -W; x < -W + W * 2 * v - 2; x += 15) bar.rect(x, -h, Math.min(10, -W + W * 2 * v - x), h * 2)
    } else bar.rect(-W, -H, W * 2 * v, H * 2)
    fill(g, bar, stun ? '#8d8a80' : over > 0 ? mix(team, '#fff0b8', 0.35 + (calm ? 0 : 0.25 * Math.sin(t * 18))) : mix(team, KAOLIN, .2))
    if (stun) {
      const z = new Path2D()
      for (let x = -W; x < -W + W * 2 * v - 12; x += 18) {
        z.moveTo(x, H); z.lineTo(x + 6, H); z.lineTo(x + 14, -H); z.lineTo(x + 8, -H); z.closePath()
      }
      fill(g, z, '#d9d3c2')
    } else if (over > 0) {
      const z = new Path2D(), e = -W + W * 2 * v
      for (let i = 0; i < 6; i++) {
        const x = W * 0.46 + i * i * 1.1 + i * 6
        if (x + 14 < e) {
          z.moveTo(x, H); z.lineTo(x + 5 + i * 0.5, H); z.lineTo(x + 15 + i * 0.5, -H); z.lineTo(x + 10, -H); z.closePath()
        }
      }
      fill(g, z, '#c4311b')
    }
    if (v > 0.004) {
      const cur = new Path2D()
      cur.rect(-W + W * 2 * v - 2.6, -H - 5, 5.2, H * 2 + 10)
      fill(g, cur, '#fffbe8')
    }
    if (!stun) {
      fill(g, s.tap, fade(KAOLIN, 0.75))
      fill(g, s.post, KAOLIN)
      // Le signe de l'écho : deux cercles. Il se remplit et bat quand l'écho est prêt
      const x = AT * W, y = -H - 25, a = this.armed, back = new Path2D(), ring = new Path2D(), dot = new Path2D()
      back.arc(x, y, 20 + a * 4, 0, Math.PI * 2)
      ring.arc(x, y, 13 + a * 2, 0, Math.PI * 2)
      dot.arc(x, y, 5 + a * 2.5, 0, Math.PI * 2)
      fill(g, back, a > 0.5 ? team : NIGHT)
      line(g, back, a > 0.5 ? NIGHT : fade(KAOLIN, 0.9), 2.6)
      line(g, ring, a > 0.5 ? '#fff' : KAOLIN, 3.6)
      fill(g, dot, a > 0.5 ? '#fff' : KAOLIN)
      if (a > 0.5 && !calm) {
        const w = (t * 2.2) % 1, wave = new Path2D()
        wave.arc(x, y, 24 + w * 22, 0, Math.PI * 2)
        line(g, wave, fade('#fff4d0', 1 - w), 4)
      }
    }
    g.restore()
  }
}
