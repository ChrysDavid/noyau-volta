<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { SCORE_CATEGORIES, scoreCategory, type ScoreCategory, type ScoreEntry } from '@/contracts'
import { extra } from '@/i18n/extra'
import Board from './Board.vue'
import { cleanAlias } from './booth'
import { useGame } from './context'
import Sheet from './Sheet.vue'
import { categoryLabel } from './score'

/** `last` : partie qui vient de finir, pas encore enregistrée. Elle apparaît à sa place, il ne reste qu'à signer. */
const props = defineProps<{ last?: Pick<ScoreEntry, 'points' | 'mode' | 'category'> | null; initialCategory?: ScoreCategory; stand?: boolean }>()
const emit = defineEmits<{ close: []; saved: [entry: ScoreEntry] }>()
const game = useGame()
const t = computed(() => extra[game.settings.lang].scores)

const MAX = 12
const categories = computed(() => props.stand ? SCORE_CATEGORIES.filter(c => c.startsWith('booth')) : SCORE_CATEGORIES)
const category = ref<ScoreCategory>(props.last ? scoreCategory(props.last) : props.initialCategory ?? 'solo-1')
const rows = ref<readonly ScoreEntry[]>(game.store.todayScores(category.value))
const hasAnyScores = ref(game.store.todayScores().length > 0)
const refresh = () => {
  rows.value = game.store.todayScores(category.value)
  hasAnyScores.value = game.store.todayScores().length > 0
}
watch(category, refresh)

// ───────────── Signature ─────────────
/** Même personne, même appareil : l'alias du jour revient. Au stand, le champ reste vide pour la personne suivante. */
const known = props.last?.mode === 'booth' ? undefined : SCORE_CATEGORIES.flatMap(c => game.store.todayScores(c)).filter((e) => e.alias && e.mode !== 'booth').sort((a, b) => b.at - a.at)[0]?.alias
const alias = ref(known ?? '')
const savedAt = ref<number | null>(null)
const pending = computed(() => (props.last && savedAt.value === null ? props.last : null))
const count = computed(() => Array.from(alias.value).length)
const field = ref<HTMLInputElement>()
function save() {
  if (!pending.value) return
  const entry: ScoreEntry = { alias: cleanAlias(alias.value, MAX), points: pending.value.points, mode: pending.value.mode, category: scoreCategory(pending.value), at: Date.now() }
  game.store.addScore(entry)
  game.audio.ui('unlock')
  savedAt.value = entry.at
  refresh()
  emit('saved', entry)
  void nextTick(() => document.querySelector<HTMLElement>('.board .mine')?.scrollIntoView({ block: 'nearest' }))
}
onMounted(() => {
  field.value?.scrollIntoView({ block: 'center' })
  field.value?.select()
})

// ───────────── Remise à zéro en deux temps ─────────────
const asking = ref(false)
const erased = ref(false)
const keep = ref<HTMLButtonElement>()
const again = ref<HTMLButtonElement>()
async function ask() {
  if (props.stand) return
  asking.value = true
  erased.value = false
  await nextTick()
  keep.value?.focus()
}
async function answer(yes: boolean) {
  if (props.stand) return
  if (yes) {
    game.store.clearScores()
    refresh()
    erased.value = true
  }
  asking.value = false
  await nextTick()
  again.value?.focus()
}
</script>

<template>
  <Sheet :title="t.title" @close="emit('close')">
    <p class="intro">{{ t.intro }}</p>
    <label class="category">{{ game.settings.lang === 'fr' ? 'Catégorie' : 'Category' }}<select v-model="category" :disabled="!!pending"><option v-for="c in categories" :key="c" :value="c">{{ categoryLabel(c, game.settings.lang) }}</option></select></label>
    <form @submit.prevent="save">
      <Board :rows="rows" :mine="savedAt" :draft="pending?.points">
        <template #draft>
          <span class="sign">
            <label for="alias">{{ t.aliasLabel }}</label>
            <span class="line">
              <input id="alias" ref="field" v-model="alias" data-first type="text" :maxlength="MAX" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="done" aria-describedby="alias-hint" />
              <button type="submit" class="btn main">{{ t.save }}</button>
            </span>
            <small id="alias-hint" class="tnum">{{ t.aliasHint }}<span class="sr">{{ t.aliasCount(count, MAX) }}</span></small>
          </span>
        </template>
      </Board>
    </form>
    <p v-if="savedAt !== null" class="sr" role="status">{{ t.saved }}</p>

    <div v-if="!stand" class="reset">
      <div v-if="asking" class="ask" role="alert">
        <p>{{ t.resetAsk }}</p>
        <button ref="keep" type="button" class="btn" @click="answer(false)">{{ t.resetNo }}</button>
        <button type="button" class="btn" @click="answer(true)">{{ t.resetYes }}</button>
      </div>
      <button v-else-if="hasAnyScores || erased" ref="again" type="button" class="btn quiet" :disabled="!hasAnyScores" @click="ask">{{ t.reset }}</button>
      <p v-if="erased" role="status">{{ t.resetDone }}</p>
    </div>
  </Sheet>
</template>

<style scoped>
.intro { margin-bottom: .6em; color: var(--mist); }
.category { display: grid; gap: .3em; margin-bottom: .8em; color: var(--mist); }
.category select { min-width: 0; min-height: 44px; background: var(--night); color: var(--kaolin); border: 1px solid var(--line); border-radius: 6px; padding: .4em; font: inherit; }
.sign { display: grid; gap: 0.35em; padding: 0.55em 0 0.6em; width: 100%; }
.sign label { font-weight: 650; }
.line { display: flex; gap: 1.1em; align-items: center; padding-right: 9px; }
.line .btn { flex: none; padding-inline: 1em; }
input { flex: 1; width: 100%; min-width: 0; min-height: 56px; padding: 0 0.7em; border: 2px solid var(--kaolin); border-radius: var(--hull); background: var(--night); color: var(--kaolin); font: 700 1.25em 'Atkinson Next', sans-serif; }
small { color: var(--mist); }
.reset { display: grid; gap: 0.6em; justify-items: start; margin-top: 1.6em; }
.reset .quiet { margin-left: -0.85em; }
.reset .quiet:disabled { background: transparent; border-color: transparent; }
.ask { display: grid; grid-template-columns: 1fr 1fr; gap: 0.6em; width: 100%; }
.ask p { grid-column: 1 / -1; font-weight: 650; }
</style>
