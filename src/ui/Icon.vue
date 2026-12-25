<script setup lang="ts">
/** Pictogrammes dessinés pour le jeu : chacun montre le geste ou l'objet réel. */
defineProps<{ name: 'charge' | 'parry' | 'pause' | 'close' | 'lock' | 'check' | 'keyboard' | 'rotate' }>()
</script>

<template>
  <svg viewBox="0 0 32 32" width="1.5em" height="1.5em" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true" focusable="false">
    <!-- Le noyau et l'onde qui le pousse -->
    <g v-if="name === 'charge'"><ellipse cx="22" cy="16" rx="6.4" ry="5" /><path d="M22 10v12M12.5 9.5c2 4 2 9 0 13M7 6.5c3.200 6 3.200 13 0 19" /></g>
    <!-- Le bouclier courbe qui renvoie l'écho -->
    <g v-else-if="name === 'parry'"><path d="M10 5c7 6 7 16 0 22" stroke-width="4" /><path d="M28 11h-6.500a5 5 0 0 0 0 10H28M24.500 17.500 28 21l-3.500 3.500" /></g>
    <path v-else-if="name === 'pause'" d="M11 7v18M21 7v18" stroke-width="4.500" />
    <path v-else-if="name === 'close'" d="m8 8 16 16M24 8 8 24" stroke-width="3" />
    <g v-else-if="name === 'lock'"><rect x="7" y="14" width="18" height="12" rx="2" /><path d="M11 14v-3a5 5 0 0 1 10 0v3" /></g>
    <path v-else-if="name === 'check'" d="m7 17 6 6L25 9" stroke-width="3.500" />
    <g v-else-if="name === 'rotate'"><rect x="11" y="4" width="10" height="17" rx="2" /><path d="M6 24c5 4.500 15 4.500 20 0M26 24l-.5 4M26 24l-4-.5" /></g>
  </svg>
</template>
