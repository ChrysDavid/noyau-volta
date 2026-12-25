<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { PlayerId } from '@/contracts'
import { challenges } from '@/contracts/config'
import { useI18n } from '@/i18n'
import { POINTS, type Score } from './score'

/** Pause et résultat : même place, même forme. Le panneau se met du côté du perdant pour laisser voir la victoire. */
export interface Outcome {
  winner: PlayerId | null
  rounds: [number, number]
  solo: boolean
  challenge: number | null
  score: Score | null
  unlocked: string | null
  finished: boolean
}
const props = defineProps<{ outcome: Outcome | null }>()
const emit = defineEmits<{ resume: []; replay: []; next: []; settings: []; quit: [] }>()
const t = useI18n()
const main = ref<HTMLButtonElement>()

const o = computed(() => props.outcome)
const won = computed(() => !!o.value?.solo && o.value.winner === 0)
const title = computed(() => {
  const v = o.value
  if (!v) return t.value.pause.title
  if (v.winner === null) return t.value.result.draw
  return v.solo ? (won.value ? t.value.result.win : t.value.result.lose) : t.value.result.teamWins(t.value.team[v.winner])
})
const hasNext = computed(() => won.value && o.value!.challenge !== null && o.value!.challenge < challenges.length - 1)
const tip = computed(() => (o.value?.solo && !won.value && o.value.challenge !== null ? t.value.result.tip[challenges[o.value.challenge]!.profile] : ''))
const lines = computed(() => {
  const s = o.value?.score
  if (!s) return []
  const l = t.value.result.line
  return [
    { name: l.rounds, calc: `${s.rounds} × ${POINTS.round}` },
    ...(s.reversed ? [{ name: l.reversed, calc: `${s.reversed} × ${POINTS.reversed}` }] : []),
    ...(s.seconds ? [{ name: l.time, calc: `${s.seconds} × ${POINTS.second}` }] : []),
    ...(s.factor > 1 ? [{ name: l.level, calc: `× ${s.factor.toLocaleString(t.value.lang === 'English' ? 'en' : 'fr')}` }] : []),
  ]
})
// Délai : une touche de jeu encore enfoncée ne doit pas valider l'écran
onMounted(() => setTimeout(() => main.value?.focus({ preventScroll: true }), o.value ? 500 : 0))
</script>

<template>
  <div class="layer" :class="o ? ['end', o.winner === 0 ? 'right' : 'left'] : 'mid'" role="dialog" aria-modal="true" :aria-label="title">
    <div class="panel">
      <h2 class="display">{{ title }}</h2>
      <template v-if="o">
        <p class="rounds"><span class="display tnum">{{ t.result.score(o.rounds[0], o.rounds[1]) }}</span></p>
        <template v-if="o.score && o.score.points > 0">
          <dl>
            <div v-for="l in lines" :key="l.name"><dt>{{ l.name }}</dt><dd class="tnum">{{ l.calc }}</dd></div>
            <div class="sum"><dt class="display">{{ t.result.points }}</dt><dd class="display tnum">{{ o.score.points }}</dd></div>
          </dl>
        </template>
        <p v-if="o.finished" class="note">{{ t.result.pathDone }}</p>
        <p v-else-if="o.unlocked" class="note">{{ t.result.unlocked(o.unlocked) }}</p>
        <p v-if="tip" class="note">{{ tip }}</p>
        <div class="acts">
          <button v-if="hasNext" ref="main" class="btn main" @click="emit('next')">{{ t.result.next }}</button>
          <button v-if="hasNext" class="btn" @click="emit('replay')">{{ t.result.replay }}</button>
          <button v-else ref="main" class="btn main" @click="emit('replay')">{{ t.result.replay }}</button>
          <button class="btn" @click="emit('quit')">{{ t.result.menu }}</button>
        </div>
      </template>
      <div v-else class="acts">
        <button ref="main" class="btn main" @click="emit('resume')">{{ t.pause.resume }}</button>
        <button class="btn" @click="emit('replay')">{{ t.pause.restart }}</button>
        <button class="btn" @click="emit('settings')">{{ t.pause.settings }}</button>
        <button class="btn" @click="emit('quit')">{{ t.pause.quit }}</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.layer { position: absolute; inset: 0; z-index: 20; display: flex; align-items: center; justify-content: center; padding: var(--top) var(--right) var(--bottom) var(--left); }
.mid { background: rgb(11 36 35 / 0.72); }
.end.right { justify-content: flex-end; background: linear-gradient(270deg, rgb(11 36 35 / 0.8), rgb(11 36 35 / 0) 62%); }
.end.left { justify-content: flex-start; background: linear-gradient(90deg, rgb(11 36 35 / 0.8), rgb(11 36 35 / 0) 62%); }
.panel { width: min(25em, 46vw); max-height: 100%; overflow: auto; padding: 1.3em 1.6em 1.6em; background: var(--night); border-radius: 10px 34px 10px 34px; animation: up 0.3s cubic-bezier(0.2, 0.9, 0.3, 1); }
.mid .panel { width: min(25em, 70vw); }
.end .panel { animation-delay: 0.1s; animation-fill-mode: backwards; }
h2 { font-size: clamp(2em, 7.4vmin, 3.6em); font-weight: 900; }
.rounds { margin-top: 0.15em; font-size: clamp(1.3em, 3.8vmin, 1.9em); color: var(--mist); }
dl { margin-top: 0.9em; }
dl > div { display: flex; justify-content: space-between; gap: 1em; padding: 0.24em 0; }
dt { color: var(--mist); }
.sum { align-items: baseline; margin-top: 0.3em; border-top: 2px solid var(--line); padding-top: 0.45em; }
.sum dt { color: inherit; font-size: 1.1em; }
.sum dd { font-size: 1.9em; color: var(--core); }
.note { margin-top: 0.8em; }
.acts { display: grid; gap: 0.75em; margin-top: 1.4em; padding: 0 9px; }
.acts .main { min-height: clamp(56px, 7.6vmin, 76px); font: 800 1.35em / 1 'Anybody', sans-serif; }
.end .acts { grid-template-columns: 1fr 1fr; }
.end .acts .main { grid-column: 1 / -1; margin-bottom: 0.4em; }
.end .acts .main + .btn:last-child { grid-column: 1 / -1; }
@keyframes up { from { transform: translateY(18px); opacity: 0; } }
@media (max-height: 460px) {
  .panel { padding: 0.8em 1.2em 1em; }
  .mid .panel { width: min(38em, 82vw); }
  .mid .acts { grid-template-columns: 1fr 1fr; }
  .acts { margin-top: 1em; }
  dl { margin-top: 0.4em; }
  dl > div { padding: 0.08em 0; }
  .note { margin-top: 0.45em; }
}
</style>
