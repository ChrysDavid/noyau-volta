import type { Quality } from '@/contracts'
import type { G } from './paint'

/** Ce qu'on dessine à chaque niveau. Le jeu reste lisible au plus bas : seuls des ornements disparaissent. */
export interface Budget {
  /** Plan proche mobile et avant-plan ; sinon le décor est fondu en une seule image. */
  parallax: boolean
  fore: boolean
  /** Traits de gravure fins. */
  detail: boolean
  /** Contour décalé derrière les champions. */
  contour: boolean
  /**
   * Champions redessinés une image sur deux et coque gardée en image, au prix du roulis.
   * C'est l'économie la plus forte : les champions pèsent la moitié du dessin.
   */
  stamps: boolean
  /** Densité des rangs de vagues, 0..1. */
  waves: number
  sparks: number
}
export const BUDGETS: readonly Budget[] = [
  { parallax: false, fore: false, detail: false, contour: false, stamps: true, waves: 0.5, sparks: 45 },
  { parallax: false, fore: true, detail: true, contour: true, stamps: true, waves: 1, sparks: 90 },
  { parallax: true, fore: true, detail: true, contour: true, stamps: false, waves: 1, sparks: 170 },
]
const NAMES = ['légère', 'moyenne', 'haute'] as const

/** Au-delà, l'image a raté son rendez-vous avec un écran à 60 Hz. */
const SLOW_MS = 20
const WINDOW_MS = 900
/** Temps ignoré après un chargement, qui ralentit forcément quelques images. */
const SETTLE_MS = 1400
/** Durée fluide avant de retenter le niveau supérieur, une seule fois par niveau. */
const RETRY_MS = 14000

/** Baisse les effets quand les images traînent, puis la finesse de l'image si cela aide vraiment. */
export class AutoQuality {
  tier: number
  scale = 1
  private auto = true
  private settle = SETTLE_MS
  private sum = 0
  private frames = 0
  private bad = 0
  private calmMs = 0
  private trial: { avg: number; scale: number } | null = null
  private shrinkable = true

  constructor(
    readonly start: number,
    /** Finesses de secours, de la plus grande à la plus petite. Au processeur seule la moitié convient : agrandie deux fois, sans lissage. */
    private steps: () => readonly number[],
  ) {
    this.tier = start
  }
  get budget() {
    return BUDGETS[this.tier]!
  }
  get label() {
    return NAMES[this.tier] + (this.scale < 1 ? ` ${Math.round(this.scale * 100)} %` : '')
  }

  set(q: Quality) {
    this.auto = q === 'auto'
    this.tier = q === 'low' ? 0 : q === 'medium' ? 1 : q === 'high' ? 2 : this.start
    this.scale = 1
    this.tried.clear()
    this.trial = null
    this.shrinkable = true
    this.restart()
  }
  /** Après un changement d'arène ou de taille : on laisse passer le chargement. */
  restart() {
    this.settle = SETTLE_MS
    this.sum = this.frames = this.bad = this.calmMs = 0
  }

  /** Renvoie vrai si le niveau ou la finesse vient de changer. */
  tick(ms: number): boolean {
    if (!this.auto || ms <= 0 || ms > 1000) return false
    if (this.settle > 0) {
      this.settle -= ms
      return false
    }
    this.sum += ms
    this.frames++
    if (this.sum < WINDOW_MS) return false
    const avg = this.sum / this.frames
    this.sum = this.frames = 0
    if (this.trial) {
      // La finesse réduite n'a rien apporté : on la rend
      const { avg: before, scale } = this.trial
      this.trial = null
      if (avg > before * 0.88) {
        this.scale = scale
        this.shrinkable = false
        this.settle = 400
        return true
      }
    }
    if (avg > SLOW_MS) {
      this.calmMs = 0
      if (++this.bad < 2) return false
      this.bad = 0
      this.settle = 400
      if (this.tier > 0) {
        this.tier--
        return true
      }
      const next = this.steps().find((s) => s < this.scale)
      if (next && this.shrinkable && avg > (next === 0.5 ? 36 : 26)) {
        this.trial = { avg, scale: this.scale }
        this.scale = next
        return true
      }
      return false
    }
    this.bad = 0
    this.calmMs += WINDOW_MS
    if (this.calmMs > RETRY_MS) {
      // Le ralentissement venait peut-être d'ailleurs : on retente la pleine finesse, puis le niveau du dessus
      const goal = this.scale < 1 ? -1 : this.tier + 1
      if (goal <= this.start && !this.refusedTwice(goal)) {
        this.calmMs = 0
        if (goal < 0) this.scale = 1
        else this.tier++
        return true
      }
    }
    return false
  }
  private tried = new Set<number>()
  private refusedTwice(tier: number) {
    if (this.tried.has(tier)) return true
    this.tried.add(tier)
    return false
  }
}

/**
 * Le navigateur dessine-t-il le canvas avec la carte graphique ? Un étirement lissé coûte dix fois une copie simple
 * au processeur, et à peu près autant à la carte. Mesuré sur un petit canvas jetable.
 */
export function accelerated(): boolean {
  const a = document.createElement('canvas')
  a.width = 640
  a.height = 360
  const s = a.getContext('2d') as G | null
  if (!s) return false
  s.fillStyle = '#286'
  s.fillRect(0, 0, 640, 360)
  // Une seule relecture par canvas : au-delà, le navigateur le bascule de lui-même au processeur
  const time = (scale: number) => {
    const b = document.createElement('canvas')
    b.width = 640
    b.height = 360
    const d = b.getContext('2d', { alpha: false }) as G | null
    if (!d) return 0
    const t = performance.now()
    for (let i = 0; i < 4; i++) d.drawImage(a, i, 0, 640 / scale, 360 / scale, 0, 0, 640, 360)
    d.getImageData(0, 0, 1, 1)
    const ms = performance.now() - t
    b.width = 0
    return ms
  }
  // Le meilleur de trois essais : un processeur occupé ailleurs ne doit pas tromper la mesure
  let plain = time(1), stretched = Infinity
  for (let i = 0; i < 3; i++) {
    plain = Math.min(plain, time(1))
    stretched = Math.min(stretched, time(1.3))
  }
  a.width = 0
  return stretched < Math.max(plain * 2.4, 2)
}

/** Pixels du canvas par pixel CSS, et agrandissement sans lissage s'il est entier. */
export function density(w: number, h: number, dpr: number, gpu: boolean, scale: number): { ratio: number; crisp: boolean } {
  if (gpu) return { ratio: Math.min(dpr, 2, 1500 / Math.min(w, h)) * scale, crisp: false }
  // Au processeur, étirer l'image finale avec lissage coûte plus que tout le dessin : copie exacte ou facteur entier
  const n = dpr >= 1.9 ? 2 : 1
  return { ratio: (dpr / n) * scale, crisp: n > 1 || scale < 1 }
}
