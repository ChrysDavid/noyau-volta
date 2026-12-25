<script setup lang="ts">
/** Pictogrammes dessinés pour le jeu : chacun montre le geste ou l'objet réel. */
defineProps<{ name: 'charge' | 'parry' | 'feint' | 'echo' | 'pause' | 'close' | 'lock' | 'check' | 'rotate' | 'alert' | 'offline' | 'install' | 'share' | 'update' | 'trophy' }>()
</script>

<template>
  <svg viewBox="0 0 32 32" width="1.5em" height="1.5em" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true" focusable="false">
    <!-- Le noyau et l'onde qui le pousse -->
    <g v-if="name === 'charge'"><ellipse cx="22" cy="16" rx="6.4" ry="5" /><path d="M22 10v12M12.5 9.5c2 4 2 9 0 13M7 6.5c3.200 6 3.200 13 0 19" /></g>
    <!-- Le bouclier courbe qui renvoie l'écho -->
    <g v-else-if="name === 'parry'"><path d="M10 5c7 6 7 16 0 22" stroke-width="4" /><path d="M28 11h-6.500a5 5 0 0 0 0 10H28M24.500 17.500 28 21l-3.500 3.500" /></g>
    <!-- L'élan qui part, puis se dérobe -->
    <g v-else-if="name === 'feint'"><path d="M4 16h12" stroke-width="4" stroke-dasharray="4.500 5.500" /><path d="M20 24 27 8M19 13.500 27 8l1.500 9.500" /></g>
    <!-- Le noyau et son fantôme qui revient -->
    <g v-else-if="name === 'echo'"><ellipse cx="16" cy="16" rx="5.4" ry="4.300" /><path d="M16 5.500A10.500 10.500 0 1 1 5.500 16" stroke-dasharray="5.500 4.200" /><path d="M2.500 19.500 5.500 16l3.700 2.800" /></g>
    <path v-else-if="name === 'pause'" d="M11 7v18M21 7v18" stroke-width="4.500" />
    <path v-else-if="name === 'close'" d="m8 8 16 16M24 8 8 24" stroke-width="3" />
    <g v-else-if="name === 'lock'"><rect x="7" y="14" width="18" height="12" rx="2" /><path d="M11 14v-3a5 5 0 0 1 10 0v3" /></g>
    <path v-else-if="name === 'check'" d="m7 17 6 6L25 9" stroke-width="3.500" />
    <path v-else-if="name === 'alert'" d="M16 7v11M16 24.500v.5" stroke-width="4" />
    <!-- Ondes barrées : ce navigateur ne garde pas le jeu -->
    <g v-else-if="name === 'offline'"><path d="M7 14c5-5.500 13-5.500 18 0M11 18.500c3-3 7-3 10 0M16 23.500v.2M6 27 26 5" /></g>
    <!-- Le jeu qui se pose sur l'écran -->
    <g v-else-if="name === 'install'"><path d="M16 5v13M10.500 13 16 18.500l5.500-5.500M6 21v5h20v-5" /></g>
    <g v-else-if="name === 'share'"><path d="M16 19V5M11 9.500 16 4.500l5 5M10.500 13H7v14h18V13h-3.500" /></g>
    <g v-else-if="name === 'update'"><path d="M25.500 13A10 10 0 0 0 7 12M6.500 19A10 10 0 0 0 25 20M7 6v6h6M25 26v-6h-6" /></g>
    <!-- Trois places, la plus haute au milieu -->
    <g v-else-if="name === 'trophy'"><path d="M4 27V18h8M12 27V9h8v18M20 21h8v6M3 27h26" /></g>
    <g v-else-if="name === 'rotate'"><rect x="11" y="4" width="10" height="17" rx="2" /><path d="M6 24c5 4.500 15 4.500 20 0M26 24l-.5 4M26 24l-4-.5" /></g>
  </svg>
</template>
