<script setup lang="ts">
import type { ArenaId } from '@/contracts'
import { useI18n } from '@/i18n'
import { useGame } from './context'
import Icon from './Icon.vue'
import { preview } from './previews'
import Sheet from './Sheet.vue'

const emit = defineEmits<{ close: []; start: [arena: ArenaId] }>()
const game = useGame()
const t = useI18n()
/** Une arène s'ouvre au duel quand le parcours l'atteint. */
const arenas: { id: ArenaId; from: number }[] = [{ id: 'vonkoro', from: 0 }, { id: 'bassam', from: 3 }, { id: 'ebrie', from: 6 }]
</script>

<template>
  <Sheet :title="t.duel.title" @close="emit('close')">
    <p>{{ t.duel.intro }}</p>
    <ul>
      <li v-for="(a, i) in arenas" :key="a.id">
        <button class="btn" :disabled="game.progress.cleared < a.from" :data-first="i === 0 ? '' : undefined" @click="emit('start', a.id)">
          <span class="pic" :style="{ backgroundImage: preview(a.id, game.flat()) }" />
          <span class="two"><span class="display">{{ t.arena[a.id] }}</span><small v-if="game.progress.cleared >= a.from">{{ t.arenaPlace[a.id] }}</small>
            <small v-else class="lock"><Icon name="lock" />{{ t.duel.locked(a.from) }}</small></span>
        </button>
      </li>
    </ul>
  </Sheet>
</template>

<style scoped>
ul { display: grid; gap: 0.9em; margin-top: 1.1em; }
.btn { width: 100%; justify-content: flex-start; padding: 0; overflow: hidden; gap: 1em; min-height: 6em; }
.pic { align-self: stretch; width: 42%; background: 50% 60% / cover; }
.btn:disabled .pic { opacity: 0.35; }
.display { font-size: 1.4em; }
.lock { display: flex; align-items: center; gap: 0.35em; }
</style>
