<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import type { GameMode, ScoreEntry } from '@/contracts'
import { extra } from '@/i18n/extra'
import { useGame } from './context'
import { cleanAlias } from './booth'
import Sheet from './Sheet.vue'

/** `last` : partie qui vient de finir, pas encore enregistrée. Le composant l'enregistre (addScore) quand la personne valide. */
const props = defineProps<{ last?: { points: number; mode: GameMode } | null }>()
const emit = defineEmits<{ close: []; saved: [entry: ScoreEntry] }>()
const game = useGame()
const t = computed(() => extra[game.settings.lang].scores)

const MAX = 12
const rows = ref<readonly ScoreEntry[]>(game.store.todayScores())
const refresh = () => (rows.value = game.store.todayScores())

// ───────────── Alias du score qui vient d'être fait ─────────────
const alias = ref('')
const savedAt = ref<number | null>(null)
const pending = computed(() => (props.last && savedAt.value === null ? props.last : null))
const count = computed(() => Array.from(alias.value).length)
function save() {
  if (!pending.value) return
  const entry: ScoreEntry = { alias: cleanAlias(alias.value, MAX), points: pending.value.points, mode: pending.value.mode, at: Date.now() }
  game.store.addScore(entry)
  savedAt.value = entry.at
  refresh()
  emit('saved', entry)
}

// ───────────── Remise à zéro en deux temps ─────────────
const asking = ref(false)
const erased = ref(false)
const keep = ref<HTMLButtonElement>()
const again = ref<HTMLButtonElement>()
async function ask() {
  asking.value = true
  erased.value = false
  await nextTick()
  keep.value?.focus()
}
async function answer(yes: boolean) {
  if (yes) {
    game.store.clearScores()
    refresh()
    erased.value = true
  }
  asking.value = false
  await nextTick()
  again.value?.focus()
}

const name = (e: ScoreEntry) => e.alias || t.value.anonymous
</script>

<template>
  <Sheet :title="t.title" @close="emit('close')">
    <p class="intro">{{ t.intro }}</p>

    <form v-if="pending" class="last" :aria-labelledby="'last-title'" @submit.prevent="save">
      <h3 id="last-title" class="display">{{ t.lastTitle }}</h3>
      <p class="big tnum">{{ t.lastPoints(pending.points) }} <span>{{ t.mode[pending.mode] }}</span></p>
      <label for="alias">{{ t.aliasLabel }}</label>
      <input id="alias" v-model="alias" data-first type="text" class="field" :maxlength="MAX" autocomplete="off" autocapitalize="off" spellcheck="false" aria-describedby="alias-hint alias-count" />
      <p id="alias-hint" class="hint">{{ t.aliasHint }}</p>
      <p id="alias-count" class="hint tnum" aria-live="polite">{{ t.aliasCount(count, MAX) }}</p>
      <button type="submit" class="btn main">{{ t.save }}</button>
    </form>
    <p v-else-if="savedAt !== null" class="status" role="status">{{ t.saved }}</p>

    <section :aria-label="t.listLabel">
      <table v-if="rows.length" class="board tnum">
        <caption class="sr">{{ t.listLabel }}</caption>
        <thead>
          <tr><th scope="col">{{ t.colRank }}</th><th scope="col">{{ t.colAlias }}</th><th scope="col">{{ t.colMode }}</th><th scope="col" class="num">{{ t.colPoints }}</th></tr>
        </thead>
        <tbody>
          <tr v-for="(e, i) in rows" :key="e.at + ':' + i" :class="{ mine: e.at === savedAt }" :aria-label="t.row(i + 1, name(e), t.mode[e.mode], e.points)">
            <th scope="row">{{ i + 1 }}</th>
            <td>{{ name(e) }}<small v-if="e.at === savedAt"> · {{ t.yours }}</small></td>
            <td>{{ t.mode[e.mode] }}</td>
            <td class="num">{{ e.points }}</td>
          </tr>
        </tbody>
      </table>
      <div v-else class="empty">
        <p class="display">{{ t.empty }}</p>
        <p>{{ t.emptyHint }}</p>
      </div>
    </section>

    <div class="reset">
      <div v-if="asking" class="ask" role="alert">
        <p>{{ t.resetAsk }}</p>
        <button ref="keep" type="button" class="btn" @click="answer(false)">{{ t.resetNo }}</button>
        <button type="button" class="btn" @click="answer(true)">{{ t.resetYes }}</button>
      </div>
      <button v-else ref="again" type="button" class="btn" :disabled="!rows.length" @click="ask">{{ t.reset }}</button>
      <p v-if="erased" role="status">{{ t.resetDone }}</p>
    </div>
  </Sheet>
</template>

<style scoped>
.intro { color: var(--mist); margin-bottom: 1em; }
.last { display: grid; gap: 0.5em; margin-bottom: 1.5em; padding: 1em; border: 2px solid var(--line); border-radius: var(--hull); }
.last h3 { font-size: 1.25em; }
.big { font-size: 1.5em; font-weight: 750; }
.big span { font-size: 0.6em; font-weight: 450; color: var(--mist); }
.last label { font-weight: 650; }
.field { min-height: 56px; padding: 0 0.9em; border: 2px solid var(--line); border-radius: var(--hull); background: var(--night); color: var(--kaolin); }
.field:focus-visible { outline: 3px solid var(--kaolin); outline-offset: 3px; border-color: var(--kaolin); }
.hint { color: var(--mist); font-size: 0.9em; }
.last .btn { justify-self: start; margin-top: 0.4em; }
.status { margin-bottom: 1em; font-weight: 650; }
.board { width: 100%; border-collapse: collapse; }
.board th, .board td { padding: 0.6em 0.5em; text-align: start; border-bottom: 2px solid var(--line); }
.board thead th { color: var(--mist); font-weight: 650; font-size: 0.9em; }
.board tbody th { font-weight: 800; width: 3.2em; }
.board .num { text-align: end; }
.board td.num { font-weight: 750; }
.board .mine td, .board .mine th { font-weight: 800; border-bottom-style: dashed; border-bottom-color: var(--core); }
.board small { font-weight: 650; color: var(--mist); }
.empty { display: grid; gap: 0.4em; padding: 1.5em 0; }
.empty .display { font-size: 1.4em; }
.empty p:last-child { color: var(--mist); }
.reset { margin-top: 1.5em; display: grid; gap: 0.6em; }
.reset .btn { justify-self: start; }
.ask { display: grid; grid-template-columns: 1fr 1fr; gap: 0.6em; }
.ask p { grid-column: 1 / -1; font-weight: 650; }
</style>
