<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { ArenaId, GameEvent, PlayerId, ScoreCategory } from '@/contracts'
import { challenges, defaultConfig } from '@/contracts/config'
import { useI18n } from '@/i18n'
import { extra } from '@/i18n/extra'
import { useGame } from './context'
import type { Moment } from './highlight'
import Icon from './Icon.vue'
import { preview } from './previews'
import { categoryLabel, POINTS, type Score } from './score'
import Steps from './Steps.vue'

/** Pause et résultat : même place, même forme. Le panneau se met du côté du perdant pour laisser voir la victoire. */
export interface Outcome {
  winner: PlayerId | null
  rounds: [number, number]
  solo: boolean
  challenge: number | null
  score: Score | null
  /** Une arène vient de s'ouvrir. */
  unlocked: boolean
  finished: boolean
  /** Rang du score aujourd'hui, nul s'il n'entre pas au classement. */
  rank: number | null
  category?: ScoreCategory
  reason?: Extract<GameEvent, { type: 'round-over' }>['reason'] | null
  /** Le défi vient d'être gagné pour la première fois. */
  fresh: boolean
  moment: Moment | null
  /** Score juste au-dessus : points qui manquent, son auteur (vide : pas signé), sa place. */
  gap: { points: number; who: string; rank: number } | null
  /** Aucun point : le meilleur score à battre. */
  goal: { points: number; who: string } | null
  /** Matchs gagnés par chaque camp depuis le début du duel, à partir du deuxième. */
  series: [number, number] | null
}
/** Mode stand : niveau du robot et secondes avant le retour à l'accueil. */
export interface Stand {
  level: number
  max: number
  solo: boolean
  back: number | null
  /** Arène du match suivant. */
  next: ArenaId
}
/** `lesson` : 'on' pendant le tutoriel, 'done' quand les trois gestes sont acquis. */
const props = defineProps<{ outcome: Outcome | null; lesson?: '' | 'on' | 'done'; stand?: Stand | null; signed?: string | null; boothMode?: boolean }>()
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
const told = computed(() => {
  const m = o.value?.moment, w = t.value.moment
  if (!m) return null
  const text = m.kind === 'fast' ? w.fast(m.n, true) : m.kind === 'reversed' || m.kind === 'run' ? w[m.kind](m.n) : m.kind === 'overtime' || m.kind === 'echo' ? w[m.kind](true) : w[m.kind]
  return { text, who: o.value!.solo ? w.mine : w.of(t.value.team[m.player]), icon: m.kind === 'reversed' ? 'parry' : m.kind === 'echo' ? 'echo' : m.kind === 'run' ? 'charge' : 'trophy' } as const
})
const chase = computed(() => {
  const v = o.value, r = t.value.result
  if (v?.gap) return r.gap(nf.value.format(v.gap.points), v.gap.who, v.gap.rank)
  return v?.goal ? r.goal(nf.value.format(v.goal.points), v.goal.who) : ''
})
/** Ce qui attend le joueur : la prochaine arène, et ce qu'il reste à gagner pour l'ouvrir. */
const ahead = computed(() => {
  const v = o.value, r = t.value.result, name = t.value.arena
  if (!v) return null
  if (props.stand) return { kind: 'open', arena: props.stand.next, title: name[props.stand.next], text: x.value.booth.upNext } as const
  const c = game.progress.cleared
  if (v.finished) return { kind: 'new', arena: 'ebrie', title: r.pathDone, text: r.pathAll } as const
  if (v.challenge === null || c >= challenges.length) return null
  const here = challenges[c]!.arena
  if (v.unlocked) return { kind: 'new', arena: here, title: name[here], text: r.opened } as const
  const next = challenges.findIndex((d, i) => i > c && d.arena !== here)
  if (next < 0) return { kind: 'open', arena: here, title: r.left(challenges.length - c), text: r.toEnd } as const
  const to = challenges[next]!.arena
  return { kind: 'shut', arena: to, title: r.left(next - c), text: r.toOpen[to] } as const
})
// Le total réel est lisible dès l'affichage : aucune animation de 0 à N ne peut être confondue avec un score nul.
// Délai : une touche de jeu encore enfoncée ne doit pas valider l'écran
onMounted(() => setTimeout(() => main.value?.focus({ preventScroll: true }), o.value || props.lesson === 'done' ? 500 : 0))
</script>

<template>
  <div class="layer" :class="o ? ['end', o.winner === 0 ? 'right' : 'left'] : lesson === 'done' ? 'learned' : 'mid'" role="dialog" aria-modal="true" :aria-label="title">
    <div class="panel">
      <h2 class="display">{{ title }}</h2>
      <div v-if="o" class="told">
        <p class="rounds"><span class="display tnum">{{ t.result.score(o.rounds[0], o.rounds[1]) }}</span><span v-if="stand?.solo">{{ x.booth.level(stand.level, stand.max) }}</span><span v-else-if="o.series" class="tnum">{{ t.result.series(...o.series) }}</span></p>
        <p v-if="o.reason" class="round-reason">{{ t.play.reason[o.reason] }}</p>
        <div v-if="o.score && o.score.points > 0" class="points">
          <p class="sum"><span class="display tnum" :aria-label="`${o.score.points} ${t.result.points}`">{{ nf.format(o.score.points) }}</span><small>{{ t.result.points }}</small></p>
          <button v-if="signed == null && o.rank !== null" class="btn" @click="emit('sign')">{{ x.scores.sign }}</button>
          <p v-else-if="signed != null" class="signed"><Icon name="check" />{{ signed ? x.scores.signed(signed) : x.scores.saved }}</p>
          <p v-else class="outside" role="status">{{ x.scores.outside20 }}</p>
          <p v-if="o.rank || chase" class="rank"><b v-if="o.rank">{{ x.scores.rank(o.rank) }}</b><small v-if="o.category">{{ categoryLabel(o.category, game.settings.lang) }}</small><span v-if="chase">{{ chase }}</span></p>
          <dl>
            <div v-for="l in lines" :key="l.name"><dt>{{ l.name }}</dt><dd class="tnum">{{ l.calc }}</dd></div>
          </dl>
        </div>
        <p v-else-if="chase" class="rank alone"><small v-if="o.category">{{ categoryLabel(o.category, game.settings.lang) }}</small>{{ chase }}</p>
        <p v-if="told" class="fact"><Icon :name="told.icon" /><span class="two"><b>{{ told.text }}</b><small>{{ told.who }}</small></span></p>
        <p v-if="tip" class="note">{{ tip }}</p>
      </div>
      <div v-if="o" class="then">
        <div v-if="ahead" class="ahead" :class="ahead.kind" :style="{ '--view': preview(ahead.arena, game.flat()) }">
          <span v-if="ahead.kind === 'shut'" class="shutter"><Icon name="lock" /></span>
          <p><b class="display">{{ ahead.title }}</b> <span>{{ ahead.text }}</span></p>
          <Steps v-if="!stand" :cleared="game.progress.cleared" :fresh="o.fresh ? o.challenge : null" />
        </div>
        <div class="acts">
          <button v-if="stand" ref="main" class="btn main" @click="emit('next')">{{ x.booth.next }}</button>
          <button v-else-if="hasNext" ref="main" class="btn main" @click="emit('next')">{{ t.result.next }}</button>
          <button v-if="hasNext && !stand" class="btn" @click="emit('replay')">{{ t.result.replay }}</button>
          <button v-else-if="!stand" ref="main" class="btn main" @click="emit('replay')">{{ t.result.replay }}</button>
          <button class="btn" @click="emit('quit')">{{ t.result.menu }}</button>
        </div>
        <p v-if="stand && stand.back !== null" class="back tnum" role="timer">{{ x.booth.backIn(stand.back) }}</p>
      </div>
      <template v-else-if="lesson === 'done'">
        <p class="note">{{ t.learn.goal }}</p>
        <p class="note memo"><Icon name="feint" /><span><b>{{ t.play.fake }}</b> {{ t.memo.feint(keptPct) }}</span></p>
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
          <button v-if="!boothMode" class="btn" @click="emit('settings')">{{ t.pause.settings }}</button>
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
/* Le panneau de résultat ne recouvre pas le bandeau des deux camps. */
@media (min-height: 461px) { .end { padding-top: max(var(--top), calc(var(--top) * .7 + clamp(46px, 7.4vmin, 78px) + 16px)); } }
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
.rank { grid-column: 1 / -1; display: grid; line-height: 1.32; }
.rank b { font-weight: 700; }
.rank b + span { color: var(--mist); }
.rank.alone { margin-top: 0.7em; padding-top: 0.7em; border-top: 2px solid var(--line); font-weight: 650; }
/* Un souvenir du match : l'icône du geste, ce qui s'est passé, à qui */
.fact { display: grid; grid-template-columns: auto 1fr; align-items: center; gap: 0.8em; margin-top: 0.75em; }
.fact svg { width: 2em; height: 2em; color: var(--core); }
.fact .two { display: grid; line-height: 1.22; }
.fact b { font-weight: 700; font-size: 1.1em; }
.fact small { color: var(--mist); font-size: 0.9em; }
/* La suite : l'arène à ouvrir, en vraie image, et le chemin qui reste */
.ahead { position: relative; display: grid; align-content: end; gap: 0.4em; min-height: clamp(104px, 21vmin, 210px); margin: 1.1em 9px 0; padding: 0.6em 0.95em 0.8em; background: linear-gradient(0deg, var(--night) 18%, rgb(11 36 35 / 0.72) 46%, rgb(11 36 35 / 0) 76%), var(--view) 50% 34% / cover; border-radius: 6px 22px 6px 22px; }
.ahead p { display: grid; line-height: 1.22; }
.ahead b { font-size: 1.4em; -webkit-text-stroke: 0.2em var(--night); paint-order: stroke fill; }
.ahead p span { font-weight: 550; text-shadow: 0 0 4px var(--night), 0 0 4px var(--night); }
/* Encore fermée : un cadenas, sans cacher l'image */
.shutter { position: absolute; top: -1px; right: -1px; display: grid; place-items: center; width: 2.6em; height: 2.6em; background: var(--night); border-radius: 0 22px 0 14px; }
.new { box-shadow: 0 0 0 3px var(--night), 0 0 0 6px var(--core); animation: reveal 0.7s 0.45s cubic-bezier(0.3, 0.8, 0.3, 1) backwards; }
.new b { color: var(--core); }
@keyframes reveal { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(-8px); } }
.signed { display: flex; align-items: center; gap: 0.4em; font-weight: 650; }
.outside { color: var(--mist); font-size: .92em; }
/* Le détail du calcul, seulement s'il y a la place */
dl { grid-column: 1 / -1; margin-top: 0.35em; font-size: 0.92em; }
@media (max-height: 799px), (max-width: 640px) { dl { display: none; } }
dl > div { display: flex; justify-content: space-between; gap: 1em; padding: 0.12em 0; }
dt, dd { color: var(--mist); }
.round-reason { color: var(--mist); font-size: .88em; line-height: 1.3; }
.rank small { display: block; color: var(--mist); font-size: .85em; }
.back { margin-top: 0.9em; text-align: center; color: var(--mist); }
.note { margin-top: 0.8em; }
.memos { display: grid; gap: 0.5em; margin-top: 1.2em; padding-top: 0.9em; border-top: 2px solid var(--line); }
.memo { display: grid; grid-template-columns: auto 1fr; align-items: center; gap: 0.7em; font-size: 0.94em; line-height: 1.3; }
.memo svg { color: var(--core); }
.acts { display: grid; gap: 0.75em; margin-top: 1.4em; padding: 0 9px; }
.acts .main { min-height: clamp(56px, 7.6vmin, 76px); font: 800 1.35em / 1.15 'Anybody', sans-serif; white-space: normal; text-wrap: balance; }
.end .acts, .learned .acts { grid-template-columns: 1fr 1fr; }
.end .acts .main, .learned .acts .main { grid-column: 1 / -1; margin-bottom: 0.4em; }
.end .acts .main + .btn:last-child { grid-column: 1 / -1; }
/* Deux cadres clairs l'un sur l'autre se confondraient */
.end .new + .acts { margin-top: 2em; }
@keyframes up { from { transform: translateY(18px); opacity: 0; } }
@media (max-height: 460px) {
  .panel { padding: 0.8em 1.2em 1em; }
  .mid .panel { width: min(38em, 82vw); }
  .mid .acts { grid-template-columns: 1fr 1fr; }
  .acts { margin-top: 1em; }
  .points, .rank.alone { margin-top: 0.45em; padding-top: 0.45em; }
  .note, .fact { margin-top: 0.55em; }
  /* Téléphone couché : ce qui s'est passé à gauche, la suite à droite */
  .end .panel { width: min(41em, 74vw); display: grid; grid-template: auto 1fr / 1fr 1fr; column-gap: 1.5em; }
  .end h2, .told { grid-column: 1; }
  .then { grid-area: 1 / 2 / 3; display: grid; align-content: space-between; }
  .told { align-content: start; }
  .ahead { min-height: 120px; margin-top: 0.3em; }
  .end .new + .acts { margin-top: 1.6em; }
  .ahead .steps9 { display: none; }
}
/* Fenêtre étroite : le panneau passe en bas, la scène reste visible au-dessus */
@media (max-width: 640px) and (min-height: 461px) {
  .end.right, .end.left, .learned { align-items: flex-end; justify-content: center; background: linear-gradient(0deg, rgb(11 36 35 / 0.8), rgb(11 36 35 / 0) 62%); }
  .panel, .mid .panel { width: min(25em, 100%); }
}
</style>
