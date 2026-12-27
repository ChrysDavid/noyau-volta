<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { TutorialHint, TutorialStage } from '@/contracts/tutorial'
import { useI18n } from '@/i18n'
import { useGame } from './context'
import Hud from './Hud.vue'
import Icon from './Icon.vue'
import { keyName } from './keys'

/**
 * Trois gestes, sur la vraie piste et avec les vraies commandes. Le déroulé vient du moteur : ici on montre seulement.
 * Le signe à gauche des mots est la commande à toucher ; il s'enfonce, tient et se relève comme le geste demandé.
 */
defineProps<{ touch: boolean; ended: boolean }>()
const emit = defineEmits<{ skip: []; done: [] }>()
const game = useGame()
const t = useI18n()

type Step = Exclude<TutorialStage, 'done'>
const STEPS: readonly Step[] = ['push', 'echo', 'parry']
const ICON = { push: 'charge', echo: 'echo', parry: 'parry' } as const

const stage = ref<TutorialStage>('push')
const hint = ref<TutorialHint>('press')
/** Un écho adverse est en route : l'anneau se resserre autour du signe. */
const flying = ref(false)
const misses = ref(0)

const at = computed(() => (stage.value === 'done' ? STEPS.length : STEPS.indexOf(stage.value)))
const step = computed<Step>(() => STEPS[Math.min(at.value, 2)]!)
const words = computed(() => {
  const l = t.value.learn
  if (step.value === 'parry' && hint.value === 'get-ready') return flying.value ? l.say.parry['get-ready'] : l.say.parry.wait
  return (l.say[step.value] as Partial<Record<TutorialHint, string>>)[hint.value] ?? ''
})
/** Parade ratée : l'étape recommence jusqu'à réussir. Un mot change avec les essais. */
const cheer = computed(() => {
  const l = t.value.learn.cheer
  return step.value === 'parry' && misses.value && hint.value !== 'success' ? l[misses.value < 2 ? 0 : misses.value < 4 ? 1 : 2]! : ''
})
const action = computed(() => (step.value === 'parry' ? 'parry' : 'charge'))
/** Ce que fait le doigt : appuyer, tenir, lâcher, taper, ou rien. */
const move = computed(() => {
  switch (hint.value) {
    case 'hold': return 'held'
    case 'release': return 'up'
    case 'parry-now': return 'tap'
    case 'get-ready': case 'watch': return 'still'
    case 'success': return 'ok'
    default: return 'down'
  }
})
/** Commande à faire battre : seulement quand il faut la toucher. */
const cue = computed(() => (['success', 'watch'].includes(hint.value) || (step.value === 'parry' && !flying.value) ? '' : action.value))

watch(hint, (h) => h === 'success' && stage.value !== 'done' && game.audio.ui('unlock'))
let off = () => {}
onMounted(() => {
  off = game.session.onFrame((s) => {
    const l = game.session.tutorial
    if (!l) return
    if (l.hint !== hint.value) hint.value = l.hint
    if (l.misses !== misses.value) misses.value = l.misses
    if (l.stage !== stage.value) {
      stage.value = l.stage
      if (l.stage === 'done') emit('done')
    }
    const e = s.echo?.target === 0 ? s.echo : null
    if (!!e !== flying.value) flying.value = !!e
  })
})
onBeforeUnmount(() => off())
</script>

<template>
  <div class="lesson" :class="{ ended }">
    <Hud solo bare :touch="touch" :roles="['', '']" :cue="cue" :rest="action === 'charge' ? 'parry' : 'charge'" />
    <button class="btn skip" :class="{ offer: step === 'parry' && misses > 2 }" @click="emit('skip')">{{ t.learn.skip }}</button>
    <div class="head">
      <div class="coach-title"><b>{{ t.learn.training }}</b><span>{{ t.learn.objective }}</span></div>
      <ol class="steps">
        <li v-for="(s, i) in STEPS" :key="s" :class="{ done: i < at, now: i === at }" :aria-current="i === at ? 'step' : undefined">
          <span class="dot"><Icon :name="i < at ? 'check' : ICON[s]" /></span>{{ t.learn.steps[s] }}
        </li>
      </ol>
      <p class="say display" :class="{ long: words.length > 26 }" role="status">
        <span class="sign" :data-move="move" aria-hidden="true">
          <span class="cap"><Icon v-if="move === 'ok'" name="check" /><Icon v-else-if="hint === 'watch'" name="echo" /><Icon v-else-if="touch || step === 'parry'" :name="action" /><template v-else>{{ keyName(game.settings.keys[action][0]) }}</template></span>
        </span>
        <span :key="words" class="words">{{ words }}</span>
      </p>
      <p v-if="cheer" :key="cheer" class="cheer" role="status">{{ cheer }}</p>
    </div>
    <p v-if="!cheer" class="why">{{ t.learn.why[step] }}</p>
  </div>
</template>

<style scoped>
.lesson { position: absolute; inset: 0; pointer-events: none; transition: opacity 0.25s; }
.lesson.ended { opacity: 0; visibility: hidden; }
.skip { position: absolute; top: calc(var(--top) * 0.7); right: var(--right); pointer-events: auto; }

/* Après plusieurs essais, la sortie se montre sans presser */
.skip.offer { border-color: var(--core); box-shadow: 0 0 0 4px var(--night), 0 0 0 6px var(--core); }
.cheer { margin-top: -0.35em; padding: 0.3em 1em 0.36em; background: var(--night); border-radius: var(--hull); font-weight: 600; font-size: clamp(1.02em, 2.7vmin, 1.7em); text-align: center; text-wrap: balance; animation: word 0.22s ease-out; }

.coach-title { display: grid; justify-items: center; gap: 0.1em; padding: 0.35em 1em; color: var(--kaolin); background: var(--night); border-radius: var(--hull); text-align: center; font-size: 0.96em; max-width: 64vw; }
.coach-title b { color: var(--core); }
.why { position: absolute; bottom: var(--bottom); left: 50%; transform: translateX(-50%); padding: 0.25em 0.8em; background: var(--night); border-radius: var(--hull); text-align: center; font-weight: 650; width: max-content; max-width: 54vw; text-wrap: balance; }

/* Même coque suspendue que le tableau de marque */
.head { position: absolute; inset: calc(var(--top) * 0.7) 0 auto; display: grid; justify-items: center; gap: clamp(8px, 2.6vmin, 30px); }
.steps { display: flex; gap: 1.5em; padding: 0.45em 1.5em 0.5em; background: var(--night); border-radius: 8px 8px 30px 30px; border-bottom: 3px solid var(--kaolin); }
.steps li { display: flex; align-items: center; gap: 0.5em; font-weight: 650; color: var(--mist); white-space: nowrap; }
.dot { display: grid; place-items: center; width: 2.3em; height: 2.3em; border: 2px solid var(--line); border-radius: 6px 14px 6px 14px; }
.now { color: var(--kaolin); }
.now .dot { background: var(--kaolin); border-color: var(--kaolin); color: var(--night); }
.done .dot { border-color: var(--kaolin); color: var(--kaolin); }

/* Fenêtre étroite : la coque prend toute la largeur, Passer descend en bas à droite */
@media (max-width: 640px) and (min-height: 361px) {
  .skip { top: auto; bottom: var(--bottom); }
  .steps { gap: 1.1em; padding-inline: 1.1em; }
}
/* Sur une fenêtre de bureau verticale, les deux commandes clavier sont
   à gauche : le texte doit remonter au-dessus de leurs touches et halos. */
@media (max-width: 640px) and (orientation: portrait) and (pointer: fine) {
  .why { bottom: calc(var(--bottom) + clamp(112px, 18vmin, 160px)); max-width: calc(100vw - var(--left) - var(--right)); }
}
@media (max-height: 460px) {
  .head { gap: 4px; }
  .coach-title { padding: 0.2em 0.65em; font-size: 0.82em; max-width: 50vw; }
  .why { font-size: 0.9em; }
  .skip { font-size: 0.8em; }
  .steps { gap: 0.9em; padding: 0.3em 1em 0.35em; }
  .steps li:not(.now) { gap: 0; font-size: 0; }
  .dot { font-size: 14px; }
}
</style>
