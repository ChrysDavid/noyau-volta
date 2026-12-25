<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { PlayerId } from '@/contracts'
import { challenges, defaultConfig } from '@/contracts/config'
import { useI18n } from '@/i18n'
import { extra } from '@/i18n/extra'
import { useGame } from './context'
import Icon from './Icon.vue'
import { POINTS, type Score } from './score'
import Steps from './Steps.vue'

/** Pause et résultat : même place, même forme. Le panneau se met du côté du perdant pour laisser voir la victoire. */
export interface Outcome {
  winner: PlayerId | null
  rounds: [number, number]
  solo: boolean
  challenge: number | null
  score: Score | null
  unlocked: string | null
  finished: boolean
  /** Rang du score aujourd'hui, nul s'il n'entre pas au classement. */
  rank: number | null
  /** Le défi vient d'être gagné pour la première fois. */
  fresh: boolean
}
/** Mode stand : niveau du robot et secondes avant le retour à l'accueil. */
export interface Stand {
  level: number
  max: number
  solo: boolean
  back: number | null
}
/** `lesson` : 'on' pendant le tutoriel, 'done' quand les trois gestes sont acquis. */
const props = defineProps<{ outcome: Outcome | null; lesson?: '' | 'on' | 'done'; stand?: Stand | null; signed?: string | null }>()
const emit = defineEmits<{ resume: []; replay: []; next: []; settings: []; quit: []; sign: [] }>()
const t = useI18n()
const game = useGame()
const x = computed(() => extra[game.settings.lang])
const nf = computed(() => new Intl.NumberFormat(game.settings.lang === 'fr' ? 'fr-FR' : 'en-GB'))
const main = ref<HTMLButtonElement>()
const keptPct = Math.round(defaultConfig.feint.keepRatio * 100)

const o = computed(() => props.outcome)
const won = computed(() => !!o.value?.solo && o.value.winner === 0)
const title = computed(() => {
  const v = o.value
  if (props.lesson === 'done') return t.value.learn.done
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
// Les points montent vite, puis se posent
const shown = ref(0)
let raf = 0
onMounted(() => {
  const goal = o.value?.score?.points ?? 0
  if (!goal || game.settings.reducedMotion) return void (shown.value = goal)
  const from = performance.now() + 250
  const roll = (now: number) => {
    const k = Math.min(Math.max((now - from) / 650, 0), 1)
    shown.value = Math.round((goal * (1 - (1 - k) ** 3)) / 10) * 10
    if (k < 1) raf = requestAnimationFrame(roll)
    else shown.value = goal
  }
  raf = requestAnimationFrame(roll)
})
onBeforeUnmount(() => cancelAnimationFrame(raf))
// Délai : une touche de jeu encore enfoncée ne doit pas valider l'écran
onMounted(() => setTimeout(() => main.value?.focus({ preventScroll: true }), o.value || props.lesson === 'done' ? 500 : 0))
</script>

<template>
  <div class="layer" :class="o ? ['end', o.winner === 0 ? 'right' : 'left'] : lesson === 'done' ? 'learned' : 'mid'" role="dialog" aria-modal="true" :aria-label="title">
    <div class="panel">
      <h2 class="display">{{ title }}</h2>
      <template v-if="o">
        <p class="rounds"><span class="display tnum">{{ t.result.score(o.rounds[0], o.rounds[1]) }}</span><span v-if="stand?.solo">{{ x.booth.level(stand.level, stand.max) }}</span></p>
        <div v-if="o.score && o.score.points > 0" class="points">
          <p class="sum"><span class="display tnum" :aria-label="`${o.score.points} ${t.result.points}`">{{ nf.format(shown) }}</span><small>{{ t.result.points }}</small></p>
          <button v-if="signed == null" class="btn" @click="emit('sign')">{{ x.scores.sign }}</button>
          <p v-else class="signed"><Icon name="check" />{{ signed ? x.scores.signed(signed) : x.scores.saved }}</p>
          <p v-if="o.rank" class="rank">{{ x.scores.rank(o.rank) }}</p>
          <dl>
            <div v-for="l in lines" :key="l.name"><dt>{{ l.name }}</dt><dd class="tnum">{{ l.calc }}</dd></div>
          </dl>
        </div>
        <p v-if="o.challenge !== null" class="road"><Steps :cleared="game.progress.cleared" :fresh="o.fresh ? o.challenge : null" />{{ t.home.pathSub(game.progress.cleared, challenges.length) }}</p>
        <p v-if="o.finished" class="note">{{ t.result.pathDone }}</p>
        <p v-else-if="o.unlocked" class="note">{{ t.result.unlocked(o.unlocked) }}</p>
        <p v-if="tip" class="note">{{ tip }}</p>
        <div class="acts">
          <button v-if="stand" ref="main" class="btn main" @click="emit('next')">{{ x.booth.next }}</button>
          <button v-else-if="hasNext" ref="main" class="btn main" @click="emit('next')">{{ t.result.next }}</button>
          <button v-if="hasNext && !stand" class="btn" @click="emit('replay')">{{ t.result.replay }}</button>
          <button v-else-if="!stand" ref="main" class="btn main" @click="emit('replay')">{{ t.result.replay }}</button>
          <button class="btn" @click="emit('quit')">{{ t.result.menu }}</button>
        </div>
        <p v-if="stand && stand.back !== null" class="back tnum" role="timer">{{ x.booth.backIn(stand.back) }}</p>
      </template>
      <template v-else-if="lesson === 'done'">
        <p class="note">{{ t.learn.goal }}</p>
        <p class="note memo"><Icon name="feint" /><span>{{ t.memo.after }}</span></p>
        <div class="acts">
          <button ref="main" class="btn main" @click="emit('next')">{{ t.home.play }}</button>
          <button class="btn" @click="emit('replay')">{{ t.learn.again }}</button>
          <button class="btn" @click="emit('quit')">{{ t.result.menu }}</button>
        </div>
      </template>
      <template v-else>
        <div class="acts">
          <button ref="main" class="btn main" @click="emit('resume')">{{ t.pause.resume }}</button>
          <button class="btn" @click="emit('replay')">{{ lesson ? t.learn.restart : t.pause.restart }}</button>
          <button class="btn" @click="emit('settings')">{{ t.pause.settings }}</button>
          <button class="btn" @click="emit('quit')">{{ lesson ? t.learn.quit : t.pause.quit }}</button>
        </div>
        <div v-if="!lesson" class="memos">
          <p class="memo"><Icon name="parry" /><span><b>{{ t.play.parry }}</b> {{ t.memo.parry }}</span></p>
          <p class="memo"><Icon name="feint" /><span><b>{{ t.play.fake }}</b> {{ t.memo.feint(keptPct) }}</span></p>
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.layer { position: absolute; inset: 0; z-index: 20; display: flex; align-items: center; justify-content: center; padding: var(--top) var(--right) var(--bottom) var(--left); }
.mid { background: rgb(11 36 35 / 0.72); }
.end.right, .learned { justify-content: flex-end; background: linear-gradient(270deg, rgb(11 36 35 / 0.8), rgb(11 36 35 / 0) 62%); }
.end.left { justify-content: flex-start; background: linear-gradient(90deg, rgb(11 36 35 / 0.8), rgb(11 36 35 / 0) 62%); }
.panel { width: min(25em, 46vw); max-height: 100%; overflow: auto; padding: 1.3em 1.6em 1.6em; background: var(--night); border-radius: 10px 34px 10px 34px; animation: up 0.3s cubic-bezier(0.2, 0.9, 0.3, 1); }
.mid .panel { width: min(25em, 70vw); }
.end .panel, .learned .panel { animation-delay: 0.1s; animation-fill-mode: backwards; }
h2 { font-size: clamp(2em, 7.4vmin, 3.6em); font-weight: 900; }
.rounds { display: flex; align-items: baseline; justify-content: space-between; gap: 1em; margin-top: 0.15em; color: var(--mist); }
.rounds .display { font-size: clamp(1.3em, 3.8vmin, 1.9em); }
/* Points : le nombre, la signature à côté, le rang dessous */
.points { display: grid; grid-template-columns: 1fr auto; align-items: center; column-gap: 1em; margin-top: 0.7em; padding-top: 0.7em; border-top: 2px solid var(--line); }
.sum { display: flex; align-items: baseline; gap: 0.4em; }
.sum .display { font-size: clamp(2.1em, 5.4vmin, 3em); color: var(--core); }
.sum small { color: var(--mist); }
.rank { grid-column: 1 / -1; font-weight: 650; }
.signed { display: flex; align-items: center; gap: 0.4em; font-weight: 650; }
dl { grid-column: 1 / -1; margin-top: 0.35em; font-size: 0.92em; }
dl > div { display: flex; justify-content: space-between; gap: 1em; padding: 0.12em 0; }
dt, dd { color: var(--mist); }
.road { display: flex; align-items: center; gap: 0.9em; margin-top: 0.9em; padding-top: 0.8em; border-top: 2px solid var(--line); }
.back { margin-top: 0.9em; text-align: center; color: var(--mist); }
.note { margin-top: 0.8em; }
.memos { display: grid; gap: 0.5em; margin-top: 1.2em; padding-top: 0.9em; border-top: 2px solid var(--line); }
.memo { display: grid; grid-template-columns: auto 1fr; align-items: center; gap: 0.7em; font-size: 0.94em; line-height: 1.3; }
.memo svg { color: var(--core); }
.acts { display: grid; gap: 0.75em; margin-top: 1.4em; padding: 0 9px; }
.acts .main { min-height: clamp(56px, 7.6vmin, 76px); font: 800 1.35em / 1 'Anybody', sans-serif; }
.end .acts, .learned .acts { grid-template-columns: 1fr 1fr; }
.end .acts .main, .learned .acts .main { grid-column: 1 / -1; margin-bottom: 0.4em; }
.end .acts .main + .btn:last-child { grid-column: 1 / -1; }
@keyframes up { from { transform: translateY(18px); opacity: 0; } }
@media (max-height: 460px) {
  .panel { padding: 0.8em 1.2em 1em; }
  .mid .panel { width: min(38em, 82vw); }
  .mid .acts { grid-template-columns: 1fr 1fr; }
  .acts { margin-top: 1em; }
  dl { display: none; }
  .points, .road { margin-top: 0.45em; padding-top: 0.45em; }
  .note { margin-top: 0.45em; }
}
/* Fenêtre étroite : le panneau passe en bas, la scène reste visible au-dessus */
@media (max-width: 640px) and (min-height: 461px) {
  .end.right, .end.left, .learned { align-items: flex-end; justify-content: center; background: linear-gradient(0deg, rgb(11 36 35 / 0.8), rgb(11 36 35 / 0) 62%); }
  .panel, .mid .panel { width: min(25em, 100%); }
}
</style>
