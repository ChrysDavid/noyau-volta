<script setup lang="ts">
import { challenges } from '@/contracts/config'

/** Le parcours en un coup d'œil : trois arènes, trois adversaires chacune. `fresh` : le défi gagné à l'instant. */
const props = defineProps<{ cleared: number; fresh?: number | null }>()
const arenas = challenges.length / 3
const kind = (i: number) => (i === props.fresh ? 'fresh' : i < props.cleared ? 'won' : i === props.cleared ? 'next' : '')
</script>

<template>
  <span class="steps9" aria-hidden="true"><span v-for="a in arenas" :key="a"><i v-for="n in 3" :key="n" :class="kind((a - 1) * 3 + n - 1)" /></span></span>
</template>

<style scoped>
.steps9 { display: flex; align-items: flex-end; gap: 0.62em; height: 0.95em; }
.steps9 > span { display: flex; align-items: flex-end; gap: 0.24em; height: 100%; }
/* Pas encore ouvert : un simple trait ; à jouer : contour ; gagné : plein */
i { position: relative; width: 0.86em; height: 0.2em; border-radius: 1px 2px; background: var(--line); }
i.next { height: 100%; background: none; border: 2px solid currentColor; border-radius: 2px 6px; }
i.won, i.fresh { height: 100%; background: currentColor; border-radius: 2px 6px; }
i.fresh { background: var(--core); animation: rise 0.5s 0.55s cubic-bezier(0.2, 1.5, 0.4, 1) backwards; }
i.fresh::after { content: ''; position: absolute; inset: -5px; border: 2px solid var(--core); border-radius: 5px 10px; animation: ring 0.9s 0.95s ease-out both; }
@keyframes rise { from { transform: scaleY(0.2); transform-origin: bottom; } }
@keyframes ring { from { transform: scale(0.7); opacity: 1; } to { transform: scale(1.9); opacity: 0; } }
</style>
