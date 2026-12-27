<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, provide, reactive, ref, shallowRef, watch } from 'vue'
import { createGameRenderer, type ResilientRenderer } from '@/app/renderer'
import type { ArenaId, AudioEngine, GameEvent, GameMode, GameState, PlayerId, PwaService, ScoreEntry, ScoreCategory, Settings, Store } from '@/contracts'
import { challenges } from '@/contracts/config'
import type { GameSession, MatchSetup } from '@/contracts/session'
import type { DemoStage } from '@/game/demo'
import { createI18n, I18N } from '@/i18n'
import { extra } from '@/i18n/extra'
import Board from './Board.vue'
import { BOOTH_ARENAS, BOOTH_IDLE_MS, BOOTH_MAX_LEVEL, createBooth, type BoothPlayers } from './booth'
import { GAME, type Game } from './context'
import CreditsSheet from './CreditsSheet.vue'
import DuelSheet from './DuelSheet.vue'
import { Moments } from './highlight'
import Hud from './Hud.vue'
import Icon from './Icon.vue'
import { createIntro, type IntroLine } from './intro'
import Intro from './Intro.vue'
import Lesson from './Lesson.vue'
import { learnKey } from './keys'
import MatchMenu, { type Outcome } from './MatchMenu.vue'
import PathSheet from './PathSheet.vue'
import { usePwa } from './pwa'
import { categoryLabel, countEvent, newTally, scoreOf } from './score'
import ScoresSheet from './ScoresSheet.vue'
import SettingsSheet from './SettingsSheet.vue'
import { createShow } from './show'
import Signal, { type Feed } from './Signal.vue'
import Steps from './Steps.vue'
import './theme.css'
import Title from './Title.vue'

const props = defineProps<{ session: GameSession; audio: AudioEngine; store: Store; pwa: PwaService }>()
const { session, audio, store, pwa } = props

// ───────────── Partagé ─────────────
const settings = reactive<Settings>(structuredClone(store.settings))
const progress = reactive({ ...store.progress })
let renderer: ResilientRenderer | null = null
const t = createI18n(() => settings.lang)
const x = computed(() => extra[settings.lang])
const { snap } = usePwa(pwa)
const game: Game = {
  session, audio, store, pwa, settings, progress,
  moments: new Moments(),
  renderer: () => renderer,
  flat: () => flat.value,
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
type Panel = 'path' | 'duel' | 'settings' | 'credits' | 'scores'
const canvas = ref<HTMLCanvasElement>()
const screen = ref<'home' | 'intro' | 'match'>('home')
const panel = ref<Panel | null>(null)
const paused = ref(false)
const outcome = ref<Outcome | null>(null)
const setup = ref<MatchSetup | null>(null)
/** Tutoriel : 'on' pendant les trois gestes, 'done' sur l'écran de fin. */
const lesson = ref<'' | 'on' | 'done'>('')
const ready = ref(false)
const starting = ref(false)
const lost = ref(false)
const flat = ref(false)
/** Ni 3D ni 2D n'ont pu charger le décor (fichier manquant hors connexion) : on propose de recharger, sans bloquer les menus. */
const missing = ref(false)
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
/** Duel : matchs gagnés par chaque camp depuis qu'ils jouent ensemble. */
let series: [number, number] = [0, 0]
/** Vainqueur, dès la fin du match : la caméra lui garde la place que le panneau laissera. */
let ending: PlayerId | null = null
let endingReason: Extract<GameEvent, { type: 'round-over' }>['reason'] | null = null
let timer = 0

/** `s` nul : tutoriel, dans l'arène déjà affichée. */
async function start(s: MatchSetup | null) {
  if (starting.value) return
  audio.ui('tap')
  immersive()
  starting.value = true
  operator.value = false
  cancelOperatorHold()
  back.value = null
  panel.value = null
  outcome.value = null
  paused.value = false
  clearTimeout(timer)
  keepScore()
  tally = [newTally(), newTally()]
  game.moments.reset()
  series = [0, 0]
  ending = null
  endingReason = null
  setup.value = s
  lesson.value = s ? '' : 'on'
  try {
    screen.value = 'match'
    frame()
    await (s ? session.startMatch(s) : session.startTutorial(homeArena.value))
  } catch {
    missing.value = true
    quit()
  } finally {
    starting.value = false
  }
}
const solo = (i: number) => beforeMatch(() => start({ mode: 'solo', arena: challenges[i]!.arena, bot: { profile: challenges[i]!.profile, level: challenges[i]!.level }, challenge: i }))
const duel = (arena: ArenaId) => beforeMatch(() => start({ mode: 'duel', arena }))

// ───────────── Tutoriel ─────────────
/** Toutes les entrées vers une première partie passent par le vrai tutoriel.
 * Le choix de partie est conservé, même pour un duel local ou le stand. */
type MatchContinuation = () => Promise<void>
let thenPlay: MatchContinuation | null = null
const beforeMatch = (then: MatchContinuation) => progress.helpSeen ? then() : learn(then)
const first = () => solo(nextIndex.value)
const play = () => (progress.introSeen ? first() : playIntro(first))

// ───────────── Introduction ─────────────
const story = ref<IntroLine>('brothers')
let afterIntro: () => unknown = () => {}
function playIntro(then: () => unknown) {
  if (!renderer || !ready.value) return then()
  audio.ui('tap')
  immersive()
  panel.value = null
  story.value = 'brothers'
  afterIntro = then
  screen.value = 'intro'
  frame()
  renderer.setView('match')
  renderer.setSource(createIntro((l) => (story.value = l), (e) => audio.onEvent(e), endIntro))
}
function endIntro() {
  if (screen.value !== 'intro') return
  renderer?.setSource(null)
  store.saveProgress({ introSeen: true })
  game.sync()
  afterIntro()
}
function learn(then: MatchContinuation | null = null) {
  thenPlay = then
  return start(null)
}
function continueLesson() {
  const then = thenPlay
  thenPlay = null
  return then ? then() : quit()
}
function learned() {
  if (stand.value) standLearned = true
  if (progress.helpSeen) return
  store.saveProgress({ helpSeen: true })
  game.sync()
}
function skipLesson() {
  learned()
  return continueLesson()
}
function endLesson() {
  learned()
  lesson.value = 'done'
  // Le moteur du tutoriel ne finit pas de match : la fête est demandée ici
  const e = { type: 'match-over', winner: 0 } as const
  renderer?.onEvent(e)
  audio.onEvent(e)
}

// ───────────── Score de la partie ─────────────
/** Fini mais pas signé. Rejouer, quitter ou fermer l'onglet le garde quand même, sans alias. Un seul enregistrement par partie. */
const pending = ref<{ points: number; mode: GameMode; category: ScoreCategory } | null>(null)
const lastCategory = ref<ScoreCategory | null>(null)
const signed = ref<string | null>(null)
const standCategory: ScoreCategory = 'booth-solo-1'
const today = ref<readonly ScoreEntry[]>(store.todayScores(standCategory))
function keepScore() {
  if (pending.value) store.addScore({ alias: '', ...pending.value, at: Date.now() })
  pending.value = null
  signed.value = null
  today.value = store.todayScores(standCategory)
}
function onSaved(e: ScoreEntry) {
  signed.value = e.alias
  pending.value = null
  today.value = store.todayScores(standCategory)
}

function replay() {
  audio.ui('tap')
  keepScore()
  tally = [newTally(), newTally()]
  game.moments.reset()
  outcome.value = null
  paused.value = false
  if (lesson.value) lesson.value = 'on'
  clearTimeout(timer)
  ending = null
  endingReason = null
  frame()
  session.rematch()
}
function quit() {
  audio.ui('back')
  clearTimeout(timer)
  outcome.value = null
  paused.value = false
  panel.value = null
  operator.value = false
  cancelOperatorHold()
  if (stand.value) {
    booth.reset()
    standLearned = false
    back.value = null
    stirred = performance.now()
  }
  keepScore()
  // Quitter pendant une leçon n'est pas l'avoir réussie ou l'avoir explicitement passée.
  thenPlay = null
  lesson.value = ''
  session.stop()
  ending = null
  screen.value = 'home'
  setup.value = null
  frame()
  void scenery()
  audio.setArena(homeArena.value)
  void nextTick(() => document.querySelector<HTMLElement>('.home .main')?.focus({ preventScroll: true }))
}
/** Décor de l'accueil. */
async function scenery() {
  try {
    await renderer?.setArena(homeArena.value)
    missing.value = false
  } catch {
    missing.value = true
  }
}
const reload = () => location.reload()
function pause() {
  if (screen.value === 'match' && !outcome.value && lesson.value !== 'done' && !starting.value) session.pause()
}
function resume() {
  audio.ui('tap')
  paused.value = false
  session.resume()
}
function open(p: Panel) {
  if (p === 'settings' && stand.value && !operator.value) return
  audio.ui('tap')
  panel.value = p
}
function close() {
  audio.ui('back')
  panel.value = null
  operator.value = false
  cancelOperatorHold()
  today.value = store.todayScores(standCategory)
  // Le bouton d'origine a pu disparaître (score signé) : le clavier repart du bouton principal
  void nextTick(() => document.activeElement === document.body && document.querySelector<HTMLElement>('.layer .main, .home .main')?.focus({ preventScroll: true }))
}

// ───────────── Mode stand ─────────────
/** L'accueil devient une borne : deux boutons, les meilleurs scores, une démonstration quand personne ne joue. */
const booth = createBooth()
const stand = ref(location.hash === '#stand')
const operator = ref(false)
let standLearned = false
let operatorTimer = 0
function cancelOperatorHold() {
  clearTimeout(operatorTimer)
  operatorTimer = 0
}
/** Protection contre les clics accidentels au stand, pas une authentification. */
function holdOperator(e: PointerEvent | KeyboardEvent) {
  if (!stand.value || screen.value !== 'home' || panel.value || operatorTimer) return
  if (e instanceof KeyboardEvent && (e.repeat || !['Space', 'Enter'].includes(e.code))) return
  if (e instanceof PointerEvent && (e.button !== 0 || !e.isPrimary)) return
  e.preventDefault()
  if (e instanceof PointerEvent) (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
  operatorTimer = window.setTimeout(() => {
    cancelOperatorHold()
    operator.value = true
    open('settings')
  }, 1500)
}
const scoresInitialCategory = computed<ScoreCategory>(() => stand.value ? standCategory : lastCategory.value ?? `solo-${challenges[nextIndex.value]?.level ?? 1}`)
const back = ref<number | null>(null)
const show = ref<DemoStage | null>(null)
const feed = shallowRef<Feed | null>(null)
const SHOW_AFTER_MS = 15_000
let stirred = 0

function setStand(on: boolean) {
  if (!on && !operator.value) return
  cancelOperatorHold()
  operator.value = false
  standLearned = false
  panel.value = null
  stopShow()
  audio.ui(on ? 'tap' : 'back')
  stand.value = on
  booth.reset()
  stirred = performance.now()
  history.replaceState(null, '', on ? '#stand' : location.pathname + location.search)
  if (on) document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => undefined)
  else if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
  void nextTick(() => document.querySelector<HTMLElement>('.home .main')?.focus({ preventScroll: true }))
}
function playBooth(p: BoothPlayers) {
  if (starting.value) return
  const play = () => start(booth.start(p, performance.now()))
  return standLearned ? play() : learn(play)
}
function next() {
  if (starting.value) return
  if (lesson.value) {
    // Une leçon lancée depuis l'accueil n'a pas de match sélectionné.
    if (!thenPlay) return stand.value ? playBooth('solo') : solo(nextIndex.value)
    return continueLesson()
  }
  return stand.value ? playBooth(booth.state.players ?? 'solo') : solo(nextIndex.value)
}

function startShow() {
  if (!renderer || !ready.value || starting.value) return
  show.value = 'charge'
  renderer.setView('match')
  const source = createShow((s) => (show.value = s), stopShow)
  feed.value = source.feed
  renderer.setSource(source)
}
function stopShow() {
  stirred = performance.now()
  if (!show.value) return
  show.value = feed.value = null
  renderer?.setSource(null)
  if (screen.value === 'home') renderer?.setView('menu')
}
/** Toute action : quelqu'un est là. */
function stir() {
  stirred = performance.now()
  booth.touch(stirred)
  back.value = null
  stopShow()
}
function watchStand() {
  if (!stand.value || starting.value || document.hidden) return
  const now = performance.now()
  const idle = now - stirred
  if (screen.value === 'match') {
    // Partie abandonnée, pause ou tutoriel oubliés : la borne se libère comme après un résultat
    const left = booth.idleRemainingMs(now)
    // Le temps de signature est indépendant de l'inactivité pendant la manche.
    if (left !== null ? booth.tick(now) : idle > BOOTH_IDLE_MS) return quit()
    back.value = left !== null && left <= 10_000 ? Math.ceil(left / 1000) : null
  } else if (panel.value) {
    if (idle > BOOTH_IDLE_MS) close()
  } else if (!show.value && idle > SHOW_AFTER_MS) startShow()
}

function onEvent(e: GameEvent, s: GameState) {
  countEvent(tally, e, s)
  game.moments.onEvent(e, s)
  if (e.type === 'paused') paused.value = true
  if (e.type === 'resumed') paused.value = false
  if (e.type === 'round-over') endingReason = e.reason
  if (e.type !== 'match-over' || !setup.value) return
  const m = setup.value
  const solo = !!m.bot, i = m.challenge ?? null
  const win = solo && e.winner === 0
  const before = progress.cleared
  let unlocked = false
  if (win && i !== null && i + 1 > before) {
    store.saveProgress({ cleared: i + 1 })
    game.sync()
    const a = challenges[i + 1]?.arena
    unlocked = !!a && a !== m.arena
  }
  const side = solo ? 0 : e.winner
  const score = side === null || side === undefined ? null : scoreOf(tally[side], m.bot?.level ?? 1)
  const points = score?.points ?? 0
  const category: ScoreCategory = m.mode === 'booth' ? m.bot ? `booth-solo-${m.bot.level}` : 'booth-duel' : m.bot ? `solo-${m.bot.level}` : 'duel'
  lastCategory.value = category
  const board = store.todayScores(category)
  const rank = points ? board.filter((r) => r.points >= points).length + 1 : null
  const above = points ? board.findLastIndex((r) => r.points > points) : -1
  if (!solo && e.winner !== null) series[e.winner]++
  pending.value = points && rank !== null && rank <= 20 ? { points, mode: m.mode, category } : null
  signed.value = null
  if (stand.value) booth.finish(e.winner, performance.now())
  const res: Outcome = {
    rank: rank && rank <= 20 ? rank : null, category, reason: endingReason, fresh: win && i === before,
    gap: above < 0 ? null : { points: board[above]!.points - points, who: board[above]!.alias, rank: above + 1 },
    goal: !points && board[0] ? { points: board[0].points, who: board[0].alias } : null,
    moment: game.moments.match(solo ? 0 : (e.winner ?? 0)) ?? (solo ? null : game.moments.match(e.winner === 0 ? 1 : 0)),
    series: solo || series[0] + series[1] < 2 ? null : [...series],
    winner: e.winner, rounds: [s.players[0].roundsWon, s.players[1].roundsWon], solo, challenge: i, score, unlocked, finished: win && i === challenges.length - 1 && before < challenges.length,
  }
  ending = e.winner
  frame()
  // Le champion gagnant a le temps de fêter avant le panneau
  timer = window.setTimeout(() => {
    outcome.value = res
    // Les 20 s commencent à l'affichage, pas pendant la célébration.
    if (stand.value) booth.touch(performance.now())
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
  if (screen.value === 'intro') return renderer.setInsets({ top: 0.085, bottom: 0.17, left: 0, right: 0 })
  if (ending !== null) {
    // Le panneau de résultat prend le bas d'une fenêtre étroite, ou la moitié d'un téléphone couché : le vainqueur reste à côté
    if (innerHeight <= 460) return renderer.setInsets({ top: 0.02, bottom: 0.04, left: ending ? 0.3 : 0.03, right: ending ? 0.03 : 0.3 })
    if (innerWidth <= 640) return renderer.setInsets({ top: 0.1, bottom: 0.54, left: ending ? 0 : 0.08, right: ending ? 0.08 : 0 })
    if (innerWidth <= 1440) return renderer.setInsets({ top: 0.02, bottom: 0.04, left: ending ? .28 : .03, right: ending ? .03 : .28 })
  }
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
  if (e.code === 'Escape' && screen.value === 'match' && !lost.value && !panel.value && !outcome.value && lesson.value !== 'done') return paused.value ? resume() : pause()
  const target = e.target as HTMLElement | null
  if (!e.code.startsWith('Arrow') || (target && (['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName) || target.isContentEditable))) return
  // Flèches : passer d'un bouton à l'autre dans l'écran courant
  const box = document.querySelector('[role="dialog"]:last-of-type') ?? document.querySelector('.home')
  const all = [...(box?.querySelectorAll<HTMLElement>('button:not(:disabled):not([tabindex="-1"])') ?? [])]
  if (!all.length || (screen.value === 'match' && !paused.value && !outcome.value && lesson.value !== 'done')) return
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
  offs = [session.onEvent(onEvent), session.onFrame((s) => game.moments.onFrame(s))]
  for (const n of ['pointerdown', 'pointermove', 'keydown'] as const) {
    addEventListener(n, stir, { passive: true })
    offs.push(() => removeEventListener(n, stir))
  }
  addEventListener('pagehide', keepScore)
  offs.push(() => removeEventListener('pagehide', keepScore))
  const clock = setInterval(watchStand, 250)
  offs.push(() => clearInterval(clock))
  // Sans WebGL, ou si un décor ne charge pas, le rendu passe de lui-même en 2D
  renderer = createGameRenderer(canvas.value!)
  offs.push(
    renderer.onLost((l) => {
      lost.value = l
      // Personne ne perd une manche devant un écran noir : le match attend, puis propose de reprendre
      if (l) pause()
    }),
    renderer.onMode((m) => (flat.value = m === '2d')),
  )
  flat.value = renderer.mode === '2d'
  renderer.setQuality(settings.quality)
  renderer.setReducedMotion(settings.reducedMotion)
  renderer.setShake(settings.cameraShake)
  renderer.setView('menu')
  fit()
  session.attachRenderer(renderer)
  audio.setArena(homeArena.value)
  if (!setup.value) await scenery()
  ready.value = true
})
onBeforeUnmount(() => {
  cancelOperatorHold()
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

    <template v-if="screen === 'home'">
      <section class="home" :class="{ away: show }" :inert="!!panel || !!show">
        <Title v-if="ready" />
        <aside class="notes">
          <span v-if="snap.offline === 'ready'" class="chip"><Icon name="check" />{{ x.offline.chip }}</span>
          <button v-if="!stand && snap.updateReady" class="btn" @click="pwa.applyUpdate()"><Icon name="update" /><span class="two">{{ x.offline.apply }}<small>{{ x.offline.updateTitle }}</small></span></button>
          <button v-else-if="!stand && snap.canInstall" class="btn" @click="pwa.install()"><Icon name="install" />{{ x.offline.install }}</button>
        </aside>
        <div v-if="stand" class="low stand">
          <div class="podium-wrap"><p class="stand-ranking-label">{{ categoryLabel(standCategory, settings.lang) }}</p><Board class="podium" :rows="today" :limit="3" :aria-label="categoryLabel(standCategory, settings.lang)" /></div>
          <div class="modes">
            <button class="btn main" @click="playBooth('solo')"><span class="two"><b class="display">{{ x.booth.solo }}</b><small>{{ x.booth.soloSub }}</small></span></button>
            <button class="btn big" @click="playBooth('duel')"><span class="two"><b class="display">{{ x.booth.duel }}</b><small>{{ x.booth.duelSub }}</small></span></button>
          </div>
          <nav>
            <button class="btn quiet operator" data-testid="booth-operator" @pointerdown="holdOperator" @pointerup="cancelOperatorHold" @pointercancel="cancelOperatorHold" @lostpointercapture="cancelOperatorHold" @keydown="holdOperator" @keyup="cancelOperatorHold" @blur="cancelOperatorHold" @contextmenu.prevent>{{ settings.lang === 'fr' ? 'Opérateur (maintenir 1,5 s)' : 'Operator (hold 1.5 s)' }}</button>
            <button class="btn quiet learn-link" @click="learn()"><Icon name="charge" />{{ t.learn.name }}</button>
            <button class="btn quiet" @click="open('scores')">{{ x.scores.title }}</button>
            <button class="btn quiet" :lang="settings.lang === 'fr' ? 'en' : 'fr'" @click="game.save({ lang: settings.lang === 'fr' ? 'en' : 'fr' })">{{ settings.lang === 'fr' ? 'English' : 'Français' }}</button>
          </nav>
        </div>
        <div v-else class="low">
          <p class="tag">{{ t.home.tagline }}</p>
          <div class="modes">
            <button class="btn" @click="open('duel')"><span class="two">{{ t.home.duel }}<small>{{ t.home.duelSub }}</small></span></button>
            <button class="btn main" @click="play"><span class="two"><b class="display">{{ t.home.play }}</b><small>{{ !progress.helpSeen ? t.learn.first : allDone ? t.home.playDone : t.home.playSub(nextIndex + 1, t.arena[homeArena]) }}</small></span></button>
            <button class="btn" @click="open('path')"><span class="two"><span class="road">{{ t.home.path }}<Steps :cleared="progress.cleared" /></span><small>{{ t.home.pathSub(progress.cleared, challenges.length) }}</small></span></button>
          </div>
          <nav>
            <button class="btn quiet" @click="open('settings')">{{ t.home.settings }}</button>
            <button class="btn quiet learn-link" @click="learn()"><Icon name="charge" />{{ t.learn.name }}</button>
            <button class="btn quiet" @click="open('scores')">{{ x.scores.title }}</button>
            <button class="btn quiet" @click="setStand(true)">{{ x.booth.title }}</button>
            <button class="btn quiet" @click="open('credits')">{{ t.home.credits }}</button>
            <button class="btn quiet" :lang="settings.lang === 'fr' ? 'en' : 'fr'" @click="game.save({ lang: settings.lang === 'fr' ? 'en' : 'fr' })">{{ settings.lang === 'fr' ? 'English' : 'Français' }}</button>
          </nav>
        </div>
      </section>
      <template v-if="feed"><Signal v-for="p in 2" :key="p" :p="(p - 1) as PlayerId" :mine="p === 1" :touch="touch" :feed="feed" bare /></template>
      <div v-if="show" class="show">
        <p class="say display long"><span class="sign" data-move="down"><span class="cap"><Icon :name="show" /></span></span><span :key="show" class="words">{{ x.booth.show[show] }}</span></p>
        <p class="call display">{{ x.booth.call }}</p>
      </div>
    </template>

    <Intro v-else-if="screen === 'intro'" :line="story" @skip="endIntro" />

    <template v-else>
      <Lesson v-if="lesson" :touch="touch" :ended="lesson === 'done'" :inert="paused || starting || lesson === 'done'" @skip="skipLesson" @done="endLesson" />
      <Hud v-else :key="String(!!setup?.bot)" :solo="!!setup?.bot" :touch="touch" :roles="roles" :class="{ ended: !!outcome, off: starting }" :inert="paused || !!outcome || starting" @pause="pause" />
      <MatchMenu v-if="(paused && !lost) || outcome || lesson === 'done'" :key="outcome || lesson === 'done' ? 'fin' : 'pause'" :outcome="outcome" :lesson="lesson" :signed="signed" :booth-mode="stand"
        :stand="stand && !lesson && outcome ? { level: setup?.bot?.level ?? 1, max: BOOTH_MAX_LEVEL, solo: !!setup?.bot, back, next: BOOTH_ARENAS[booth.state.matches % BOOTH_ARENAS.length]! } : null" :inert="!!panel" @resume="resume" @replay="replay" @next="next" @sign="open('scores')" @settings="open('settings')" @quit="quit" />
    </template>

    <PathSheet v-if="panel === 'path'" @close="close" @start="solo" />
    <DuelSheet v-else-if="panel === 'duel'" @close="close" @start="duel" />
    <SettingsSheet v-else-if="panel === 'settings'" :in-match="screen === 'match'" :flat="flat" :stand="stand" :operator="operator" @close="close" @leave-stand="setStand(false)" />
    <ScoresSheet v-else-if="panel === 'scores'" :last="pending" :initial-category="scoresInitialCategory" :stand="stand" @close="close" @saved="onSaved" />
    <CreditsSheet v-else-if="panel === 'credits'" @close="close" @intro="playIntro(quit)" />

    <p v-if="!ready || starting" class="wait" role="status">{{ t.loading }}</p>
    <p v-else-if="lost" class="wait" role="alert">{{ t.scene.lost }}</p>
    <p v-else-if="missing && screen === 'home' && !panel" class="wait ask" role="alert">{{ t.scene.missing }}<button class="btn" @click="reload">{{ t.scene.reload }}</button></p>
    <section v-if="portrait && touch" class="rotate" role="alert"><Icon name="rotate" /><h2 class="display">{{ t.rotate.title }}</h2><p>{{ t.rotate.text }}</p></section>
  </main>
</template>

<style scoped>
.view { position: absolute; inset: 0; width: 100%; height: 100%; display: block; touch-action: none; }
.cover { position: absolute; inset: 0; background: var(--night); transition: opacity 0.5s; pointer-events: none; }
.cover.gone { opacity: 0; }
.home { position: absolute; inset: 0; transition: opacity 0.35s; }
.home.away { opacity: 0; }
.notes { position: absolute; top: var(--top); left: var(--left); display: flex; align-items: center; gap: 0.7em; }
.chip { display: flex; align-items: center; gap: 0.5em; padding: 0.4em 0.9em 0.4em 0.7em; background: var(--night); border-radius: 4px 14px 4px 14px; font-weight: 600; font-size: 0.92em; }
.low { position: absolute; inset: auto 0 0; display: grid; grid-template-columns: minmax(0, 1fr); justify-items: center; gap: clamp(8px, 1.8vmin, 20px); padding: clamp(50px, 14vmin, 150px) var(--right) var(--bottom) var(--left); background: linear-gradient(0deg, var(--night) 34%, rgb(11 36 35 / 0.82) 62%, rgb(11 36 35 / 0)); }
.tag { max-width: 44em; text-align: center; font-size: clamp(1em, 2.3vmin, 1.35em); font-weight: 550; text-wrap: balance; }
.podium-wrap { width: min(62em, 100%); min-width: 0; }
.stand-ranking-label { margin: 0 0 .35em; color: var(--mist); font-size: .85rem; text-align: center; }
.podium :deep(.who small) { display: none; }
.modes { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: clamp(20px, 3.4vmin, 40px); }
.modes .btn { min-height: clamp(58px, 8.4vmin, 84px); padding-inline: 1.5em; }
.modes .btn:first-child { justify-self: end; }
.modes .btn:last-child { justify-self: start; border-radius: var(--hull-r); }
.modes .main { min-width: 13em; justify-content: center; text-align: center; padding-block: 0.7em; }
.modes .main b { font-size: clamp(1.7em, 4.6vmin, 2.5em); line-height: 1; }
.modes .road { display: flex; align-items: center; justify-content: space-between; gap: 1em; }
.stand .modes { grid-template-columns: 1fr 1fr; }
.stand .modes .btn { justify-self: stretch; justify-content: center; text-align: center; border-radius: var(--hull); min-width: 13em; padding-block: 0.7em; }
.stand .modes b { font-size: clamp(1.5em, 4vmin, 2.2em); line-height: 1.05; }
.podium { grid-template-columns: repeat(3, minmax(0, 1fr)); width: 100%; }
.podium :deep(li) { background: var(--night); }
.podium :deep(small) { display: none; }
/* Démonstration : la piste seule, une phrase, et l'invitation à jouer */
.show { position: absolute; inset: calc(var(--top) + 2vmin) 0 calc(var(--bottom) + 3vmin); display: grid; align-content: space-between; justify-items: center; pointer-events: none; }
.call { padding: 0.5em 1.3em 0.55em; background: var(--core); color: var(--night); border-radius: var(--hull); font-size: clamp(1.4em, 4.2vmin, 2.6em); animation: call 1.6s ease-in-out infinite; }
@keyframes call { 50% { transform: scale(1.05); } }
nav { display: flex; flex-wrap: wrap; justify-content: center; gap: 0.3em; }
nav .operator { font-size: .85em; touch-action: none; user-select: none; }
nav .btn.learn-link { border: 1px solid var(--core); color: var(--core); font-weight: 750; }
.learn-link svg { width: 1.15em; height: 1.15em; }
.wait { position: absolute; left: 50%; bottom: 46%; transform: translateX(-50%); padding: 0.6em 1.2em; background: var(--night); border-radius: var(--hull); z-index: 40; font-weight: 600; }
.wait.ask { display: flex; align-items: center; gap: 1em; padding: 0.5em 0.5em 0.5em 1.3em; white-space: nowrap; }
.rotate { position: absolute; inset: 0; z-index: 60; display: grid; align-content: center; justify-items: center; gap: 0.8em; background: var(--night); text-align: center; font-size: 1.2em; }
.rotate p { max-width: 28em; padding-inline: 1em; }
.rotate svg { width: 5em; height: 5em; color: var(--core); }
/* Fenêtre étroite : Jouer d'abord, sur toute la largeur, les deux autres dessous */
@media (max-width: 760px) and (min-height: 461px) {
  .modes, .stand .modes { grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: stretch; width: min(32em, 100%); gap: 20px 14px; }
  .modes .btn, .modes .btn:first-child, .modes .btn:last-child, .stand .modes .btn { justify-self: stretch; min-width: 0; padding-inline: 1em; }
  .low:not(.stand) .modes .main { grid-column: 1 / -1; order: -1; }
  .modes .road { flex-wrap: wrap; gap: 0.35em 1em; }
  .tag { margin-bottom: 8px; }
  .podium-wrap { max-width: 32em; }
  .podium { grid-template-columns: minmax(0, 1fr); width: 100%; margin-bottom: 8px; }
}
/* Téléphone couché : trois cartes étroites. Les points passent sous l'alias, qui garde toute la largeur */
@media (max-height: 460px) and (min-width: 480px) {
  .podium :deep(li) { grid-template-columns: 1.5em minmax(0, 1fr); gap: 0 0.6em; min-height: 3.1em; padding: 0.25em 0.7em 0.25em 0.4em; }
  .podium :deep(b) { grid-row: 1 / 3; }
  .podium :deep(.free .who) { grid-row: 1 / 3; }
  .podium :deep(.pts) { grid-column: 2; font-size: 1.1em; }
  .podium :deep(li:not(.free, .draft)::before) { inset: 0; }
}
@media (max-height: 460px) {
  .low { gap: 6px; padding-top: 46px; }
  .tag { display: none; }
  .modes .btn { min-height: 56px; }
  nav .btn { min-height: 44px; }
}
/* Petites fenêtres paysage : les trois actions doivent rester atteignables.
   Les tailles intrinsèques des trois cartes dépassaient 568 px en français. */
@media (max-height: 460px) and (max-width: 760px) {
  .modes, .stand .modes { width: 100%; gap: 10px; grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr) minmax(0, 1fr); }
  .stand .modes { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .modes .btn, .modes .btn:first-child, .modes .btn:last-child, .stand .modes .btn {
    min-width: 0; width: 100%; justify-self: stretch; padding-inline: .65em;
  }
  .modes .road { flex-wrap: wrap; gap: .25em; }
  .modes .road :deep(.steps9) { font-size: .85em; }
  nav .btn.quiet { padding-inline: .55em; }
}
</style>
