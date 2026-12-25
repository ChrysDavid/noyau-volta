<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, provide, reactive, ref, watch } from 'vue'
import type { ArenaId, AudioEngine, GameEvent, GameState, PwaService, Settings, Store } from '@/contracts'
import { challenges } from '@/contracts/config'
import type { GameSession, MatchSetup } from '@/contracts/session'
import { createI18n, I18N } from '@/i18n'
import { createRenderer, type ArenaRenderer } from '@/render'
import { GAME, type Game } from './context'
import CreditsSheet from './CreditsSheet.vue'
import DuelSheet from './DuelSheet.vue'
import Hud from './Hud.vue'
import Icon from './Icon.vue'
import { learnKey } from './keys'
import MatchMenu, { type Outcome } from './MatchMenu.vue'
import PathSheet from './PathSheet.vue'
import { countEvent, newTally, scoreOf } from './score'
import SettingsSheet from './SettingsSheet.vue'
import './theme.css'
import Title from './Title.vue'

const props = defineProps<{ session: GameSession; audio: AudioEngine; store: Store; pwa: PwaService }>()
const { session, audio, store, pwa } = props

// ───────────── Partagé ─────────────
const settings = reactive<Settings>(structuredClone(store.settings))
const progress = reactive({ ...store.progress })
let renderer: ArenaRenderer | null = null
const t = createI18n(() => settings.lang)
const game: Game = {
  session, audio, store, pwa, settings, progress,
  renderer: () => renderer,
  save(patch) {
    store.saveSettings(patch)
    game.sync()
  },
  sync() {
    Object.assign(settings, structuredClone(store.settings))
    Object.assign(progress, store.progress)
  },
}
provide(GAME, game)
provide(I18N, t)

watch(() => ({ ...settings, keys: { charge: [...settings.keys.charge], parry: [...settings.keys.parry] } }), (s) => {
  audio.setVolumes({ effects: s.effects, ambience: s.ambience, muted: s.muted })
  session.input.setBindings(s.keys as Settings['keys'])
  document.documentElement.lang = s.lang
})
watch(() => settings.quality, (q) => renderer?.setQuality(q))
watch(() => settings.reducedMotion, (r) => renderer?.setReducedMotion(r))
watch(() => settings.cameraShake, (c) => renderer?.setShake(c))

// ───────────── Écrans ─────────────
type Panel = 'path' | 'duel' | 'settings' | 'credits'
const canvas = ref<HTMLCanvasElement>()
const screen = ref<'home' | 'match'>('home')
const panel = ref<Panel | null>(null)
const paused = ref(false)
const outcome = ref<Outcome | null>(null)
const setup = ref<MatchSetup | null>(null)
const ready = ref(false)
const starting = ref(false)
const failed = ref(false)
const lost = ref(false)
const touch = ref(matchMedia('(pointer: coarse)').matches)
const portrait = ref(innerHeight > innerWidth)

const nextIndex = computed(() => Math.min(progress.cleared, challenges.length - 1))
const allDone = computed(() => progress.cleared >= challenges.length)
const homeArena = computed<ArenaId>(() => challenges[nextIndex.value]!.arena)
const roles = computed<[string, string]>(() => {
  const s = setup.value
  return s?.bot ? [t.value.play.you, `${t.value.profile[s.bot.profile]}, ${t.value.level(s.bot.level).toLocaleLowerCase()}`] : ['', '']
})

let tally = [newTally(), newTally()] as [ReturnType<typeof newTally>, ReturnType<typeof newTally>]
let timer = 0

async function start(s: MatchSetup) {
  if (starting.value || failed.value) return
  audio.ui('tap')
  immersive()
  starting.value = true
  panel.value = null
  outcome.value = null
  paused.value = false
  clearTimeout(timer)
  tally = [newTally(), newTally()]
  setup.value = s
  try {
    screen.value = 'match'
    frame()
    await session.startMatch(s)
  } finally {
    starting.value = false
  }
}
const solo = (i: number) => start({ mode: 'solo', arena: challenges[i]!.arena, bot: { profile: challenges[i]!.profile, level: challenges[i]!.level }, challenge: i })
const duel = (arena: ArenaId) => start({ mode: 'duel', arena })

function replay() {
  audio.ui('tap')
  tally = [newTally(), newTally()]
  outcome.value = null
  paused.value = false
  clearTimeout(timer)
  session.rematch()
}
function quit() {
  audio.ui('back')
  clearTimeout(timer)
  outcome.value = null
  paused.value = false
  session.stop()
  screen.value = 'home'
  setup.value = null
  frame()
  if (renderer) void renderer.setArena(homeArena.value)
  audio.setArena(homeArena.value)
  void nextTick(() => document.querySelector<HTMLElement>('.home .main')?.focus({ preventScroll: true }))
}
function pause() {
  if (screen.value === 'match' && !outcome.value && !starting.value) session.pause()
}
function resume() {
  audio.ui('tap')
  paused.value = false
  session.resume()
}
function open(p: Panel) {
  audio.ui('tap')
  panel.value = p
}
function close() {
  audio.ui('back')
  panel.value = null
}

function onEvent(e: GameEvent, s: GameState) {
  countEvent(tally, e, s)
  if (e.type === 'paused') paused.value = true
  if (e.type === 'resumed') paused.value = false
  if (e.type !== 'match-over' || !setup.value) return
  const m = setup.value
  const solo = !!m.bot, i = m.challenge ?? null
  const win = solo && e.winner === 0
  const before = progress.cleared
  let unlocked: string | null = null
  if (win && i !== null && i + 1 > before) {
    store.saveProgress({ cleared: i + 1 })
    game.sync()
    const a = challenges[i + 1]?.arena
    if (a && a !== m.arena) unlocked = t.value.arena[a]
  }
  const side = solo ? 0 : e.winner
  const score = side === null || side === undefined ? null : scoreOf(tally[side], m.bot?.level ?? 1)
  const res: Outcome = {
    winner: e.winner, rounds: [s.players[0].roundsWon, s.players[1].roundsWon], solo, challenge: i, score, unlocked, finished: win && i === challenges.length - 1 && before < challenges.length,
  }
  // Le champion gagnant a le temps de fêter avant le panneau
  timer = window.setTimeout(() => {
    outcome.value = res
    if (unlocked) audio.ui('unlock')
  }, 1500)
}

// ───────────── Système ─────────────
/** Téléphone : plein écran et paysage quand le navigateur l'accepte. */
function immersive() {
  if (!touch.value || matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches) return
  document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).then(() => (screen_().orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape')).catch(() => undefined)
}
const screen_ = () => window.screen

function frame() {
  if (!renderer) return
  const low = innerHeight < 500
  renderer.setInsets(screen.value === 'home' ? { top: 0, bottom: low ? 0.12 : 0.1, left: 0, right: 0 } : { top: low ? 0.05 : 0.02, bottom: low && touch.value ? 0.1 : 0.04, left: 0, right: 0 })
}
function fit() {
  portrait.value = innerHeight > innerWidth
  renderer?.resize(innerWidth, innerHeight, devicePixelRatio)
  frame()
  if (portrait.value && touch.value) pause()
}
function onKey(e: KeyboardEvent) {
  learnKey(e)
  if (e.code === 'Escape' && screen.value === 'match' && !panel.value && !outcome.value) return paused.value ? resume() : pause()
  if (!e.code.startsWith('Arrow') || (e.target as HTMLElement).tagName === 'INPUT') return
  // Flèches : passer d'un bouton à l'autre dans l'écran courant
  const box = document.querySelector('[role="dialog"]:last-of-type') ?? document.querySelector('.home')
  const all = [...(box?.querySelectorAll<HTMLElement>('button:not(:disabled):not([tabindex="-1"])') ?? [])]
  if (!all.length || (screen.value === 'match' && !paused.value && !outcome.value)) return
  e.preventDefault()
  const i = all.indexOf(document.activeElement as HTMLElement), d = e.code === 'ArrowDown' || e.code === 'ArrowRight' ? 1 : -1
  all[(i + d + all.length) % all.length]!.focus()
}
const wake = () => audio.unlock()
const coarse = matchMedia('(pointer: coarse)')
const onPointer = () => (touch.value = coarse.matches)
let offs: (() => void)[] = []

onMounted(async () => {
  document.documentElement.lang = settings.lang
  audio.setVolumes({ effects: settings.effects, ambience: settings.ambience, muted: settings.muted })
  addEventListener('resize', fit)
  addEventListener('keydown', onKey)
  addEventListener('pointerdown', wake)
  addEventListener('keydown', wake)
  coarse.addEventListener('change', onPointer)
  offs = [session.onEvent(onEvent)]
  try {
    renderer = createRenderer(canvas.value!)
  } catch {
    failed.value = true
    return
  }
  offs.push(renderer.onLost((l) => (lost.value = l)))
  renderer.setQuality(settings.quality)
  renderer.setReducedMotion(settings.reducedMotion)
  renderer.setShake(settings.cameraShake)
  renderer.setView('menu')
  fit()
  session.attachRenderer(renderer)
  audio.setArena(homeArena.value)
  if (!setup.value) await renderer.setArena(homeArena.value)
  ready.value = true
})
onBeforeUnmount(() => {
  offs.forEach((f) => f())
  removeEventListener('resize', fit)
  removeEventListener('keydown', onKey)
  removeEventListener('pointerdown', wake)
  removeEventListener('keydown', wake)
  coarse.removeEventListener('change', onPointer)
  clearTimeout(timer)
  session.dispose()
  renderer = null
})
</script>

<template>
  <main class="nv" :class="{ calm: settings.reducedMotion }">
    <canvas ref="canvas" class="view" aria-hidden="true" />
    <div class="cover" :class="{ gone: ready && !starting }" aria-hidden="true" />

    <template v-if="failed">
      <section class="fault" role="alert"><h1 class="display">{{ t.webgl.title }}</h1><p>{{ t.webgl.text }}</p></section>
    </template>

    <template v-else-if="screen === 'home'">
      <section class="home" :inert="!!panel">
        <Title v-if="ready" />
        <div class="low">
          <p class="tag">{{ t.home.tagline }}</p>
          <div class="modes">
            <button class="btn" @click="open('duel')"><span class="two">{{ t.home.duel }}<small>{{ t.home.duelSub }}</small></span></button>
            <button class="btn main" @click="solo(nextIndex)"><span class="two"><b class="display">{{ t.home.play }}</b><small>{{ allDone ? t.home.playDone : t.home.playSub(nextIndex + 1, t.arena[homeArena]) }}</small></span></button>
            <button class="btn" @click="open('path')"><span class="two">{{ t.home.path }}<small>{{ t.home.pathSub(progress.cleared, challenges.length) }}</small></span></button>
          </div>
          <nav>
            <button class="btn quiet" @click="open('settings')">{{ t.home.settings }}</button>
            <button class="btn quiet" @click="open('credits')">{{ t.home.credits }}</button>
            <button class="btn quiet" :lang="settings.lang === 'fr' ? 'en' : 'fr'" @click="game.save({ lang: settings.lang === 'fr' ? 'en' : 'fr' })">{{ settings.lang === 'fr' ? 'English' : 'Français' }}</button>
          </nav>
        </div>
      </section>
    </template>

    <template v-else>
      <Hud :key="String(!!setup?.bot)" :solo="!!setup?.bot" :touch="touch" :roles="roles" :class="{ ended: !!outcome }" :inert="paused || !!outcome" @pause="pause" />
      <MatchMenu v-if="paused || outcome" :key="outcome ? 'fin' : 'pause'" :outcome="outcome" :inert="!!panel" @resume="resume" @replay="replay" @next="solo(nextIndex)" @settings="open('settings')" @quit="quit" />
    </template>

    <PathSheet v-if="panel === 'path'" @close="close" @start="solo" />
    <DuelSheet v-else-if="panel === 'duel'" @close="close" @start="duel" />
    <SettingsSheet v-else-if="panel === 'settings'" @close="close" />
    <CreditsSheet v-else-if="panel === 'credits'" @close="close" />

    <p v-if="(!ready || starting) && !failed" class="wait" role="status">{{ t.loading }}</p>
    <p v-if="lost" class="wait" role="alert">{{ t.webgl.lost }}</p>
    <section v-if="portrait && touch" class="rotate" role="alert"><Icon name="rotate" /><h2 class="display">{{ t.rotate.title }}</h2><p>{{ t.rotate.text }}</p></section>
  </main>
</template>

<style scoped>
.view { position: absolute; inset: 0; width: 100%; height: 100%; display: block; touch-action: none; }
.cover { position: absolute; inset: 0; background: var(--night); transition: opacity 0.5s; pointer-events: none; }
.cover.gone { opacity: 0; }
.home { position: absolute; inset: 0; }
.low { position: absolute; inset: auto 0 0; display: grid; justify-items: center; gap: clamp(8px, 1.8vmin, 20px); padding: clamp(50px, 14vmin, 150px) var(--right) var(--bottom) var(--left); background: linear-gradient(0deg, var(--night) 34%, rgb(11 36 35 / 0.82) 62%, rgb(11 36 35 / 0)); }
.tag { max-width: 44em; text-align: center; font-size: clamp(1em, 2.3vmin, 1.35em); font-weight: 550; text-wrap: balance; }
.modes { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: clamp(20px, 3.4vmin, 40px); }
.modes .btn { min-height: clamp(58px, 8.4vmin, 84px); padding-inline: 1.5em; }
.modes .btn:first-child { justify-self: end; }
.modes .btn:last-child { justify-self: start; border-radius: var(--hull-r); }
.modes .main { min-width: 13em; justify-content: center; text-align: center; padding-block: 0.7em; }
.modes .main b { font-size: clamp(1.7em, 4.6vmin, 2.5em); line-height: 1; }
nav { display: flex; flex-wrap: wrap; justify-content: center; gap: 0.3em; }
.wait { position: absolute; left: 50%; bottom: 46%; transform: translateX(-50%); padding: 0.6em 1.2em; background: var(--night); border-radius: var(--hull); z-index: 40; font-weight: 600; }
.fault { position: absolute; inset: 0; display: grid; align-content: center; justify-items: center; gap: 1em; padding: 2em; text-align: center; max-width: 40em; margin: auto; }
.rotate { position: absolute; inset: 0; z-index: 60; display: grid; align-content: center; justify-items: center; gap: 0.8em; background: var(--night); text-align: center; font-size: 1.2em; }
.rotate svg { width: 5em; height: 5em; color: var(--core); }
@media (max-height: 460px) {
  .low { gap: 6px; padding-top: 46px; }
  .tag { display: none; }
  .modes .btn { min-height: 56px; }
  nav .btn { min-height: 44px; }
}
</style>
