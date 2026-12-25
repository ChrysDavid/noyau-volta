import type { Quality } from '@/contracts'

export type Tier = 'low' | 'medium' | 'high'
export interface Preset {
  /** Plafond de densité de pixels. */
  dpr: number
  /** Hauteur de rendu maximale, en pixels réels. */
  maxH: number
  /** Résolution de rendu de la scène, en fraction de la sortie ; le lissage temporel reconstruit le reste. */
  part: number
  /** Netteté rendue après le lissage temporel. */
  sharp: number
  bloom: boolean
  shadow: number
  particles: number
  /** Reflet plan : fraction de la résolution, 0 = panorama seul. */
  mirror: number
  /** Part de la végétation dessinée. */
  foliage: number
}
export const PRESETS: Record<Tier, Preset> = {
  low: { dpr: 1, maxH: 720, part: 1, sharp: 0.6, bloom: false, shadow: 0, particles: 0.35, mirror: 0, foliage: 0.4 },
  medium: { dpr: 1.5, maxH: 1080, part: 1, sharp: 0.45, bloom: true, shadow: 1024, particles: 0.7, mirror: 0.33, foliage: 0.58 },
  high: { dpr: 2, maxH: 1600, part: 1.25, sharp: 0.35, bloom: true, shadow: 2048, particles: 1, mirror: 0.5, foliage: 1 },
}
const ORDER: Tier[] = ['low', 'medium', 'high']

/**
 * Mode auto : part de l'estimation et juge sur la part d'images lentes, pas sur la moyenne,
 * pour qu'un accroc isolé (chargement, notification, capture) ne dégrade pas l'image.
 * Sous 24 images/s, il change de palier dès la première mesure, sans attendre confirmation.
 */
export class AutoQuality {
  tier: Tier
  /** Résolution dynamique, à l'intérieur du palier. */
  scale = 1
  private auto = true
  private slow = 0
  private severe = 0
  private n = 0
  private span = 0
  private bad = 0
  private good = 0
  private retry = 1
  private hold = 1.5
  /** Mesures fluides exigées avant de remonter ; triplées après une remontée ratée, pour ne pas osciller. */
  private need = 9
  private raised = false

  constructor(private guess: Tier) {
    this.tier = guess
  }

  set(q: Quality) {
    this.auto = q === 'auto'
    this.tier = q === 'auto' ? this.guess : q
    this.scale = 1
    this.retry = 1
    this.need = 9
    this.raised = false
    this.restart()
  }

  /** Ignore les images qui suivent un chargement ou un retour d'onglet. */
  restart(seconds = 1.5) {
    this.hold = seconds
    this.slow = this.severe = this.n = this.span = this.good = this.bad = 0
  }

  /** Renvoie vrai si le palier ou l'échelle a changé. */
  tick(ms: number): boolean {
    if (!this.auto) return false
    if (this.hold > 0) {
      this.hold -= ms / 1000
      return false
    }
    if (ms > 20.5) this.slow++
    if (ms > 42) this.severe++
    this.span += ms
    if (++this.n < 50 && (this.span < 1100 || this.n < 6)) return false
    const share = this.slow / this.n
    const crawling = this.severe / this.n > 0.5
    const i = ORDER.indexOf(this.tier)
    this.slow = this.severe = this.n = this.span = 0
    if (crawling && (i > 0 || this.scale > 0.6)) {
      this.good = this.bad = 0
      this.scale = i > 0 ? 1 : 0.6
      if (i > 0) this.tier = ORDER[i - 1]!
      this.hold = 0.5
      return true
    }
    if (share > 0.22) {
      this.good = 0
      if (++this.bad < 2) return false
      this.bad = 0
      if (this.raised) this.need = Math.min(120, this.need * 3)
      this.raised = false
      if (this.scale > 0.75) this.scale = Math.max(0.72, this.scale - (share > 0.6 ? 0.18 : 0.1))
      else if (i > 0) {
        this.tier = ORDER[i - 1]!
        this.scale = 1
      } else return false
      this.hold = 0.6
      return true
    }
    this.bad = 0
    this.good = share < 0.05 ? this.good + 1 : 0
    if (this.good < this.need) return false
    this.good = 0
    this.raised = true
    if (this.scale < 1) this.scale = Math.min(1, this.scale + 0.1)
    else if (i < ORDER.indexOf(this.guess) && this.retry > 0) {
      // Une seule nouvelle chance de retrouver le palier de départ
      this.retry--
      this.tier = ORDER[i + 1]!
    } else return false
    return true
  }
}

/** Première estimation, sans mesure : type d'appareil et nom du GPU. */
export function guessTier(gl: WebGL2RenderingContext): Tier {
  const ext = gl.getExtension('WEBGL_debug_renderer_info')
  const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : ''
  if (/swiftshader|llvmpipe|software|basic render/i.test(name)) return 'low'
  if (/nvidia|geforce|rtx|radeon rx|apple m\d/i.test(name)) return 'high'
  const touch = matchMedia('(pointer: coarse)').matches
  if (touch && (navigator.hardwareConcurrency ?? 4) <= 4) return 'low'
  return 'medium'
}
