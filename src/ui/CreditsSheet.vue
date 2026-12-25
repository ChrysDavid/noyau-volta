<script setup lang="ts">
import { useI18n } from '@/i18n'
import Sheet from './Sheet.vue'
const emit = defineEmits<{ close: [] }>()
const t = useI18n()
</script>

<template>
  <Sheet :title="t.credits.title" @close="emit('close')">
    <p class="tale" lang="fr">{{ t.credits.tale }}</p>
    <p>{{ t.credits.fiction }}</p>
    <p>{{ t.credits.design }}</p>
    <p>{{ t.credits.art }}</p>
    <p>{{ t.credits.fonts }}</p>
    <p>{{ t.credits.engine }}</p>
  </Sheet>
</template>

<style scoped>
p { margin-bottom: 0.9em !important; }
.tale { font-size: 1.3em; font-weight: 600; line-height: 1.35; }
</style>
