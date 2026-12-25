import type { ArenaId } from '@/contracts'
import type { HullLook } from './hull'
import type { LaneLook } from './lane'
import type { WaterLook } from './water'
import vonkoroFront from '@/art/models/sky_vonkoro_front.webp'
import vonkoroEnv from '@/art/models/sky_vonkoro_env.webp'
import bassamFront from '@/art/models/sky_bassam_front.webp'
import bassamEnv from '@/art/models/sky_bassam_env.webp'
import ebrieFront from '@/art/models/sky_ebrie_front.webp'
import ebrieEnv from '@/art/models/sky_ebrie_env.webp'

export interface ArenaLook {
  sky: [string, string]
  /** Azimut (0 = fond, positif à droite) et élévation du soleil, en degrés. */
  sun: [number, number]
  /** Lumière directe des acteurs : direction propre quand le soleil est couché. */
  key: { dir: [number, number]; color: string; power: number }
  sunDisc: { color: string; power: number }
  skyGain: number
  env: number
  fog: { color: string; sun: string; density: number; fall: number; max: number }
  rim: { color: string; power: number }
  exposure: number
  saturation: number
  lift: string
  gain: [number, number, number]
  lane: LaneLook
  water: WaterLook
  hull: HullLook
  /** Intensité des lampes du décor et force du vent. */
  lamp: number
  wind: number
  /** Teinte de la poussière et des pétales de victoire. */
  dust: string
}

export const ARENAS: Record<ArenaId, ArenaLook> = {
  vonkoro: {
    sky: [vonkoroFront, vonkoroEnv],
    sun: [-58, 34],
    key: { dir: [-142, 47], color: '#FFE2B4', power: 5 },
    sunDisc: { color: '#FFE9C8', power: 1 },
    skyGain: 1,
    env: 0.85,
    fog: { color: '#E9D8B6', sun: '#FFE7BC', density: 0.0052, fall: 0.02, max: 0.9 },
    rim: { color: '#FFE9C9', power: 0.55 },
    exposure: 1,
    saturation: 1.08,
    lift: '#000000',
    gain: [1.02, 1, 0.97],
    lane: { stone: ['#8E3F22', '#C5673B'], deep: '#0B2A2C', shallow: '#3E8F86', foam: '#F4F1E4' },
    water: { deep: '#123A3A', shallow: '#5E8A66', foam: '#EFE9D6', chop: 0.8, speed: 1, glitter: 1 },
    hull: { wood: '#FFFFFF', metal: '#FFFFFF', glow: 0.8 },
    lamp: 1,
    wind: 1,
    dust: '#D08A5C',
  },
  bassam: {
    sky: [bassamFront, bassamEnv],
    sun: [27, 4.6],
    key: { dir: [58, 27], color: '#FFC08A', power: 4.4 },
    sunDisc: { color: '#FFA95C', power: 1.5 },
    skyGain: 1.05,
    env: 1.2,
    fog: { color: '#DFA29A', sun: '#FFC384', density: 0.0052, fall: 0.03, max: 0.88 },
    rim: { color: '#FFCB9A', power: 1.5 },
    exposure: 1.02,
    saturation: 1.04,
    lift: '#0B0716',
    gain: [1, 0.99, 1.03],
    lane: { stone: ['#8A3F24', '#CB7044'], deep: '#122B45', shallow: '#2F9CA2', foam: '#FFEFE0' },
    water: { deep: '#1C3550', shallow: '#5B8C92', foam: '#FFE4CC', chop: 1, speed: 1.1, glitter: 1.5 },
    hull: { wood: '#FFF0E0', metal: '#FFE9D2', glow: 1.1 },
    lamp: 1.6,
    wind: 1.25,
    dust: '#E9B98C',
  },
  ebrie: {
    sky: [ebrieFront, ebrieEnv],
    sun: [-31, -5],
    key: { dir: [18, 52], color: '#CFE2FF', power: 2.6 },
    sunDisc: { color: '#FF8E6A', power: 0 },
    skyGain: 1,
    env: 1.5,
    fog: { color: '#4C6286', sun: '#B77E74', density: 0.0040, fall: 0.03, max: 0.85 },
    rim: { color: '#9FD6FF', power: 1.4 },
    exposure: 1.12,
    saturation: 1.1,
    lift: '#04060E',
    gain: [0.98, 1, 1.04],
    lane: { stone: ['#84402C', '#CF7449'], deep: '#06182A', shallow: '#1F7E90', foam: '#DDF3FF' },
    water: { deep: '#06192C', shallow: '#1B5068', foam: '#BFE3F2', chop: 0.7, speed: 0.9, glitter: 0 },
    hull: { wood: '#C9CEDC', metal: '#DDE6F2', glow: 1.6 },
    lamp: 2.2,
    wind: 0.7,
    dust: '#9A7F78',
  },
}
