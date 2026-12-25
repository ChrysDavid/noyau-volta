import type { ArenaId } from '@/contracts'
import bassam from '@/art/previews/bassam.webp'
import bassam2d from '@/art/previews/bassam-2d.webp'
import ebrie from '@/art/previews/ebrie.webp'
import ebrie2d from '@/art/previews/ebrie-2d.webp'
import vonkoro from '@/art/previews/vonkoro.webp'
import vonkoro2d from '@/art/previews/vonkoro-2d.webp'

const SOLID: Record<ArenaId, string> = { vonkoro, bassam, ebrie }
const FLAT: Record<ArenaId, string> = { vonkoro: vonkoro2d, bassam: bassam2d, ebrie: ebrie2d }
/** Vraie image de l'arène, telle que le joueur la verra : rendue en 3D, ou découpée en 2D. */
export const preview = (id: ArenaId, flat: boolean) => `url(${(flat ? FLAT : SOLID)[id]})`
