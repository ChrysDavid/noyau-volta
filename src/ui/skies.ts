import type { ArenaId } from '@/contracts'
import bassam from '@/art/models/sky_bassam_front.webp'
import ebrie from '@/art/models/sky_ebrie_front.webp'
import vonkoro from '@/art/models/sky_vonkoro_front.webp'

/** Vrais ciels des arènes, réutilisés comme vignettes. */
export const SKIES: Record<ArenaId, string> = { vonkoro, bassam, ebrie }
