/** Repères du monde 3D. x : axe de jeu, y : hauteur, z : vers la caméra. Unités : mètres. */

/** Demi-longueur de la piste : position ±1 du moteur. */
export const LANE = 4.1
/** Demi-profondeur de la piste. */
export const LANE_Z = 1.2
export const CHAMPION_X = 6.3
/** Demi-largeur toujours visible : un champion entier à chaque bout. */
export const VIEW_HALF = 8.05
/** Cible du signal de parade : centre et rayon, sur le corps du champion. */
export const HOOP_Y = 1.36
export const HOOP_R = 1.22
/** Hauteur de vol du noyau. */
export const CORE_Y = 1.42
export const CORE_SCALE = 1.0
/** Surface de l'eau dans la piste. */
export const LANE_WATER_Y = -0.05
/** Plans de coupe de la caméra. */
export const NEAR = 0.5
export const FAR = 900
/** Surface de l'eau autour de l'arène. */
export const WATER_Y = -0.95

/** Couleurs des camps et du noyau, partagées avec l'interface. */
export const TEAM = ['#F0713A', '#22C3BC'] as const
export const CORE_LIGHT = '#FFF1C9'

/** Couches de rendu : monde, reflet dans l'eau, effets dessinés après le lissage. */
export const LAYER = { world: 0, mirror: 1, effect: 2 } as const
