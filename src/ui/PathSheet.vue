<script setup lang="ts">
import { challenges } from '@/contracts/config'
import type { ArenaId } from '@/contracts'
import { useI18n } from '@/i18n'
import { useGame } from './context'
import Icon from './Icon.vue'
import Sheet from './Sheet.vue'
import { SKIES } from './skies'

/** Le parcours est une vraie suite : trois arènes dans l'ordre, trois adversaires chacune. */
const emit = defineEmits<{ close: []; start: [index: number] }>()
const game = useGame()
const t = useI18n()
const groups = (['vonkoro', 'bassam', 'ebrie'] as ArenaId[]).map((arena) => ({ arena, items: challenges.map((c, i) => ({ ...c, i })).filter((c) => c.arena === arena) }))
const state = (i: number) => (i < game.progress.cleared ? 'done' : i === game.progress.cleared ? 'next' : 'locked')
</script>

<template>
  <Sheet :title="t.path.title" @close="emit('close')">
    <p>{{ t.path.intro }}</p>
    <section v-for="g in groups" :key="g.arena">
      <h3 :style="{ backgroundImage: `url(${SKIES[g.arena]})` }"><span class="display">{{ t.arena[g.arena] }}</span></h3>
      <p class="place">{{ t.arenaPlace[g.arena] }}</p>
      <ol>
        <li v-for="c in g.items" :key="c.i">
          <button class="btn" :class="state(c.i)" :disabled="state(c.i) === 'locked'" :data-first="state(c.i) === 'next' ? '' : undefined"
            :aria-label="state(c.i) === 'locked' ? t.path.lockedHint(c.i) : t.path.start(c.i + 1)" @click="emit('start', c.i)">
            <b class="display">{{ c.i + 1 }}</b>
            <span class="two">{{ t.profile[c.profile] }}<small>{{ t.level(c.level) }}</small></span>
            <span class="st"><Icon v-if="state(c.i) !== 'next'" :name="state(c.i) === 'done' ? 'check' : 'lock'" />{{ t.path[state(c.i) as 'done' | 'next' | 'locked'] }}</span>
          </button>
        </li>
      </ol>
    </section>
  </Sheet>
</template>

<style scoped>
section { margin-top: 1.3em; }
h3 { display: flex; align-items: end; height: 4.2em; padding: 0 0 0.35em 0.1em; background: center 70% / cover; border-radius: 4px 14px 4px 14px; overflow: hidden; }
h3 span { padding: 0.15em 0.7em 0.2em; background: var(--night); font-size: 1.25em; border-radius: 0 12px 12px 0; }
.place { margin: 0.35em 0 0.6em; color: var(--mist); }
ol { display: grid; gap: 0.5em; }
.btn { width: 100%; justify-content: flex-start; gap: 0.9em; padding: 0.35em 1em; }
b { font-size: 1.5em; min-width: 1.1em; }
.st { margin-left: auto; display: flex; align-items: center; gap: 0.4em; font-weight: 550; font-size: 0.92em; }
.done { border-color: var(--line); }
.next { border-color: var(--core); border-width: 3px; }
.next .st { color: var(--core); font-weight: 700; }
</style>
