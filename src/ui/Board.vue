<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, onUpdated, ref } from 'vue'
import { scoreCategory, type ScoreEntry } from '@/contracts'
import { extra } from '@/i18n/extra'
import { useGame } from './context'
import { categoryLabel } from './score'

/**
 * Classement du jour. Chaque ligne est une piste : la barre va aussi loin que les points par rapport au meilleur.
 * `draft` : score pas encore signé, montré à sa vraie place, avec le champ de l'alias dans la ligne.
 */
const props = defineProps<{ rows: readonly ScoreEntry[]; mine?: number | null; draft?: number | null; limit?: number }>()
const game = useGame()
const t = computed(() => extra[game.settings.lang].scores)
const nf = computed(() => new Intl.NumberFormat(game.settings.lang === 'fr' ? 'fr-FR' : 'en-GB'))

type Line = { rank: number; points: number; entry: ScoreEntry | null; draft?: true }
const lines = computed<Line[]>(() => {
  const all: Line[] = props.rows.map((entry) => ({ rank: 0, points: entry.points, entry }))
  if (props.draft != null) {
    const at = all.findIndex((l) => l.points < props.draft!)
    all.splice(at < 0 ? all.length : at, 0, { rank: 0, points: props.draft, entry: null, draft: true })
  }
  // Les trois premières places existent toujours : libres, elles donnent envie
  while (all.length < 3) all.push({ rank: 0, points: 0, entry: null })
  all.forEach((l, i) => (l.rank = i + 1))
  return props.limit ? all.slice(0, props.limit) : all
})
const best = computed(() => Math.max(1, ...lines.value.map((l) => l.points)))
const name = (e: ScoreEntry) => e.alias || t.value.anonymous

// Un alias reste entier : s'il dépasse sa place, il rapetisse juste assez
const list = ref<HTMLElement>()
function fit() {
  for (const el of list.value?.querySelectorAll<HTMLElement>('.name') ?? []) {
    el.style.fontSize = ''
    const k = el.clientWidth / el.scrollWidth
    if (k < 1) el.style.fontSize = `${Math.max(1.1 * k - 0.01, 0.6).toFixed(3)}em`
  }
}
onMounted(() => {
  fit()
  void document.fonts.ready.then(fit)
  addEventListener('resize', fit)
})
onUpdated(fit)
onBeforeUnmount(() => removeEventListener('resize', fit))
</script>

<template>
  <ol ref="list" class="board tnum">
    <li v-for="l in lines" :key="l.entry ? `${l.entry.at}:${l.rank}` : l.draft ? 'essai' : `libre${l.rank}`" :class="{ top: l.rank === 1 && l.points, mine: l.draft || (l.entry && l.entry.at === mine), draft: l.draft, free: !l.entry && !l.draft }"
      :style="{ '--w': l.points / best }" :aria-label="l.entry ? t.row(l.rank, name(l.entry), categoryLabel(scoreCategory(l.entry), game.settings.lang), l.points) : undefined">
      <b class="display">{{ l.rank }}</b>
      <span v-if="l.draft" class="who"><slot name="draft" /></span>
      <span v-else-if="l.entry" class="who"><span class="name" :class="{ anon: !l.entry.alias }">{{ name(l.entry) }}</span><small>{{ categoryLabel(scoreCategory(l.entry), game.settings.lang) }}</small></span>
      <span v-else class="who">{{ t.free }}</span>
      <span v-if="l.points" class="pts display">{{ nf.format(l.points) }}</span>
    </li>
  </ol>
</template>

<style scoped>
.board { display: grid; gap: 0.45em; }
li { position: relative; display: grid; grid-template-columns: 1.7em 1fr auto; align-items: center; gap: 0.8em; min-height: 3.3em; padding: 0.3em 1em 0.3em 0.9em; border-radius: 4px 14px 4px 14px; overflow: hidden; isolation: isolate; background: rgb(93 129 124 / 0.14); }
/* La piste gagnée, du bord jusqu'à la colonne des points */
li::before { content: ''; position: absolute; inset: 0 5.4em 0 0; z-index: -1; background: linear-gradient(90deg, #17403f, #2b6360); border-radius: 0 10px 3px 0; transform-origin: left; transform: scaleX(var(--w)); }
li.draft::before { content: none; }
li.free { background: none; border: 2px dashed var(--line); color: var(--mist); }
li.free::before { content: none; }
li b { font-size: 1.55em; text-align: center; }
.who { display: flex; align-items: baseline; gap: 0.7em; min-width: 0; }
.name { font-weight: 700; font-size: 1.1em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.name.anon { font-weight: 500; }
small { color: var(--mist); font-size: 0.88em; white-space: nowrap; }
.pts { font-size: 1.35em; font-weight: 750; }
li.mine { box-shadow: inset 0 0 0 3px var(--core); }
li.mine .pts { color: var(--core); }
</style>
