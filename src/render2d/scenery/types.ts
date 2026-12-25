import type { Pen } from './kit'

/** Étendue à peindre, en unités de décor. L'horizon est à y = 0. */
export interface Field {
  /** Demi-largeur visible. */
  half: number
  /** Demi-largeur à peindre, marges de parallaxe comprises. */
  wide: number
  /** Hauteur de ciel et profondeur jusqu'au bas de l'écran. */
  up: number
  down: number
  /** Hauteur du pont de la pirogue. */
  deck: number
}
export type Step = (p: Pen, f: Field) => void

export interface Scenery {
  seed: number
  /** Ton des ombres entre deux feuilles. */
  shadow: string
  /** Couleurs du grain et du fond avant peinture. */
  light: string
  dark: string
  sky: string
  /** Rangs de vagues, du plus lointain au plus proche. */
  waves: readonly string[]
  /** Traits clairs et sombres gravés dans l'eau. */
  foam: string
  trough: string
  hull: { side: string; shade: string; deck: string; plank: string; rim: string; rimLight: string; band: string; motif: string }
  /** Liseré clair autour des champions quand le décor est sombre. */
  rim?: string
  /** Particules en suspension : graines, embruns ou lucioles. */
  motes: { color: string; rise: number; count: number }
  /** Fond opaque, plan proche et avant-plan ; chaque étape est courte. */
  back: readonly Step[]
  near: readonly Step[]
  fore: readonly Step[]
}
