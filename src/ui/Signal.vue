<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import type { GameEvent, GameState, PlayerId } from '@/contracts'
import { defaultConfig } from '@/contracts/config'
import type { GameSession } from '@/contracts/session'
import { useI18n } from '@/i18n'
import type { ScreenPoint } from '@/render'
import { beats, gap, LAST_BEAT } from '@/render/cue'
import { useGame } from './context'
import Icon from './Icon.vue'
import { keyName } from './keys'

/**
 * Le moment de parer, posé sur le champion menacé : un anneau se referme en trois temps, et au troisième il touche.
 * Dessiné une seule fois, au-dessus de l'image : le même signe en 3D et en 2D.
 * `mine` : ce camp est joué par une personne. Sinon l'anneau reste discret et sans mots.
 */
export type Feed = Pick<GameSession, 'onFrame' | 'onEvent'>
const props = defineProps<{ p: PlayerId; mine: boolean; touch: boolean; bare?: boolean; feed?: Feed }>()
const game = useGame()
const t = useI18n()
const { tickMs, parry } = defaultConfig

/** Écartement de l'anneau au premier temps, en rayons de la cible. Un écho plus long attend au large. */
const SPREAD = 0.85
const WIDEST = 1.7
const reach = (ms: number) => 1 + SPREAD * Math.min(gap(ms), WIDEST)
/** Assez large pour se voir sur une petite fenêtre (pixels CSS). */
const MIN_R = 40

const root = ref<HTMLElement>()
const hoop = ref<SVGGElement>()
const crack = ref<SVGGElement>()
const ring = ref<SVGGElement>()
const mark = ref<SVGCircleElement>()
const go = ref<HTMLElement>()
const drop = ref<HTMLElement>()
const plate = ref<HTMLElement>()
const verdict = ref<{ kind: 'early' | 'late' | 'hit'; text: string; sub?: string } | null>(null)

const at: ScreenPoint = { of: props.p, x: 0, y: 0, r: 0 }
let size = 0, state = '', beat = -1, radius = '', spot = ''
let tick = 0
/** Temps de jeu restant à l'affichage du verdict et de l'anneau figé. */
let sayMs = 0, markMs = 0
/** Appui en cours de jugement : où était l'anneau. */
let missed = false
let sinceHit = Infinity
let skilled = false

function set(name: 'state' | 'beat' | 'mark', v: string) {
  const el = root.value
  if (!el) return
  if (v) el.dataset[name] = v
  else delete el.dataset[name]
}
/** Garde une étiquette entière à l'écran quand le champion est près du bord. */
function seat(el: HTMLElement | undefined) {
  if (!el) return
  const half = el.offsetWidth / 2 + 8
  el.style.setProperty('--dx', `${(Math.min(Math.max(at.x, half), Math.max(innerWidth - half, half)) - at.x).toFixed(1)}px`)
}
function say(kind: 'early' | 'late' | 'hit', text: string, ms: number, sub?: string) {
  verdict.value = { kind, text, sub }
  sayMs = ms
  requestAnimationFrame(() => seat(plate.value))
}
const pop = (el: Element | undefined, frames: Keyframe[], duration: number) => {
  if (!game.settings.reducedMotion) el?.animate(frames, { duration, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' })
}
function freeze(kind: 'early' | 'late', r: number) {
  mark.value?.setAttribute('r', r.toFixed(3))
  set('mark', kind)
  markMs = 900
}
function clear() {
  sayMs = markMs = 0
  missed = false
  sinceHit = Infinity
  verdict.value = null
  set('mark', '')
  for (const el of [hoop.value, crack.value]) el?.getAnimations().forEach((a) => a.cancel())
}

function onEvent(e: GameEvent, s: GameState) {
  const { p } = props, w = t.value.play
  if (e.type === 'countdown' || e.type === 'round-start' || e.type === 'round-over') return clear()
  if (e.type === 'echo-fired' && (e.dir > 0 ? 1 : 0) === p) {
    sinceHit = 0
    pop(crack.value, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(1.55) rotate(9deg)' }], 520)
    if (props.mine && !missed) say('hit', w.hit, 1000, skilled || props.bare ? undefined : w.hitTip)
    else if (missed) sayMs = Math.max(sayMs, 700)
    missed = false
    return
  }
  if (!('player' in e) || e.player !== p) return
  if (e.type === 'echo-reversed' || e.type === 'echo-dissipated') {
    skilled = true
    clear()
    pop(hoop.value, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(1.9)' }], 420)
  }
  if (!props.mine) return
  if (e.type === 'parry-start') {
    const echo = s.echo?.target === p ? s.echo : null
    // Durée lue dans l'état : le tutoriel l'allonge après plusieurs essais
    if (echo && echo.remainingMs > s.players[p].phaseDurationMs) freeze('early', reach(echo.remainingMs))
    else if (!echo && sinceHit <= parry.lateMs) freeze('late', 0.55)
  }
  if (e.type === 'parry-miss' && e.timing !== 'none') {
    if (e.timing === 'early') missed = true
    say(e.timing, e.timing === 'early' ? w.early : w.late, 900)
    markMs = 900
  }
}

function onFrame(s: GameState) {
  const el = root.value
  if (!el) return
  // Nouveau match : le compteur de pas repart de zéro
  if (s.tick < tick) {
    clear()
    skilled = false
  }
  const dt = Math.max(0, s.tick - tick) * tickMs
  tick = s.tick
  sinceHit += dt
  if (sayMs > 0 && (sayMs -= dt) <= 0) verdict.value = null
  if (markMs > 0 && (markMs -= dt) <= 0) set('mark', '')

  const me = s.players[props.p], echo = s.phase === 'playing' && s.echo?.target === props.p ? s.echo : null
  const ms = echo?.remainingMs ?? 0, n = echo ? beats(ms) : 0
  const next = !echo ? '' : me.phase === 'parrying' && me.phaseDurationMs - me.phaseMs >= ms ? 'held' : n === LAST_BEAT && me.phase === 'idle' ? 'now' : n >= LAST_BEAT - 1 && me.phase === 'charging' ? 'drop' : 'near'
  if (next !== state) {
    set('state', (state = next))
    if (next === 'now') verdict.value = null
  }
  if (n !== beat) {
    set('beat', n ? String(n) : '')
    if (n > beat && n > 0 && n < LAST_BEAT) pop(hoop.value, [{ transform: 'scale(1.14)' }, { transform: 'none' }], 220)
    beat = n
  }
  if (!echo && !verdict.value && markMs <= 0) return

  const r = game.renderer()
  if (!r) return
  r.coreOnScreen(at)
  const px = Math.max(Math.round(at.r / 2) * 2, MIN_R)
  if (px !== size) el.style.fontSize = `${(size = px)}px`
  const place = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`
  if (place !== spot) el.style.transform = spot = place
  if (next === 'now') seat(go.value)
  if (next === 'drop') seat(drop.value)
  if (echo) {
    const v = reach(ms).toFixed(3)
    if (v !== radius && ring.value) for (const c of ring.value.children) c.setAttribute('r', (radius = v))
  }
}

let offs: (() => void)[] = []
onMounted(() => {
  const f = props.feed ?? game.session
  offs = [f.onFrame(onFrame), f.onEvent(onEvent)]
})
onBeforeUnmount(() => offs.forEach((f) => f()))
</script>

<template>
  <div ref="root" class="signal" :class="[p ? 'sea' : 'earth', { mute: !mine }]" aria-hidden="true">
    <svg viewBox="-3 -3 6 6">
      <g ref="crack" class="crack"><circle r="1.04" /><circle r="1.04" /></g>
      <circle class="rays" r="1.42" pathLength="32" />
      <g ref="hoop" class="hoop"><circle r="1" class="under" /><circle r="1" class="line" /></g>
      <circle ref="mark" class="mark" r="1.5" pathLength="60" />
      <g ref="ring" class="ring"><circle r="2" class="under" /><circle r="2" class="line" /></g>
    </svg>
    <template v-if="mine">
      <i class="lamp a" /><i class="lamp b" />
      <span class="top"><span class="cap"><Icon v-if="touch" name="parry" /><template v-else>{{ keyName(game.settings.keys.parry[p]) }}</template></span></span>
      <strong ref="go" class="plate go display">{{ t.play.now }}</strong>
      <strong ref="drop" class="plate drop display">{{ t.play.letGo }}</strong>
      <strong v-if="verdict" ref="plate" :key="verdict.text" class="plate verdict display" :data-kind="verdict.kind">{{ verdict.text }}<small v-if="verdict.sub">{{ verdict.sub }}</small></strong>
    </template>
  </div>
</template>

<style scoped>
/* Tout est mesuré en rayons de la cible : 1em = 1 rayon */
.signal { position: absolute; left: 0; top: 0; width: 0; height: 0; line-height: 1; will-change: transform; }
svg { position: absolute; left: -3em; top: -3em; width: 6em; height: 6em; overflow: visible; fill: none; }
/* Traits pleins en pixels, tirets en rayons : un tiret en pixels changerait de motif avec la taille */
.under, .line { vector-effect: non-scaling-stroke; }
g { transform-origin: 0 0; }
.hoop, .ring, .rays, .crack, .mark { opacity: 0; }
.under { stroke: var(--night); stroke-width: clamp(8px, 1.5vmin, 15px); }
.line { stroke: var(--kaolin); stroke-width: clamp(3.5px, 0.7vmin, 7px); }
.ring .line { stroke: var(--core); stroke-width: clamp(5px, 1vmin, 10px); }
.ring .under { stroke-width: clamp(9px, 1.8vmin, 18px); }
.crack circle { stroke: var(--kaolin); stroke-width: 0.08; stroke-dasharray: 0.62 0.28 0.36 0.3; }
.crack circle:first-child { stroke: var(--night); stroke-width: 0.18; }

/* L'écho approche */
.signal[data-state] .hoop, .signal[data-state] .ring { opacity: 1; transition: opacity 0.16s; }
.signal[data-state='held'] .ring { opacity: 0; transition: none; }
.signal[data-state='held'] .line { stroke: var(--core); stroke-width: clamp(7px, 1.4vmin, 14px); }

/* Deux temps, puis la commande : le troisième est le bon */
.lamp, .top { position: absolute; opacity: 0; }
.signal[data-state] .lamp, .signal[data-state] .top { opacity: 1; }
.top { left: 0; top: -1em; }
.lamp { width: 0.25em; height: 0.25em; min-width: 13px; min-height: 13px; border: 0.05em solid var(--night); border-radius: 50%; background: #54706b; translate: -50% -50%; outline: 0.025em solid var(--kaolin); }
.lamp.a { left: -0.809em; top: -0.588em; }
.lamp.b { left: -0.485em; top: -0.875em; }
.signal[data-beat='1'] .a, .signal[data-beat='2'] .lamp, .signal[data-beat='3'] .lamp { background: var(--core); scale: 1.3; }
.cap { position: absolute; translate: -50% -50%; display: grid; place-items: center; min-width: 1.5em; height: 1.5em; padding: 0 0.3em; font: 800 max(0.36em, 17px) / 1 'Atkinson Next', sans-serif; background: var(--kaolin); color: var(--night); border: 0.11em solid var(--night); border-radius: 0.2em 0.5em 0.2em 0.5em; box-shadow: 0 0.16em 0 #a59b86, 0 0.16em 0 0.09em var(--night); }
.cap svg { position: static; width: 1.05em; height: 1.05em; fill: none; }
.sea .cap svg { transform: scaleX(-1); }

/* PARE : la cible s'allume, rayonne et le mot éclate */
.rays { stroke: var(--core); stroke-width: 0.3; stroke-dasharray: 0.5 1.5; }
.signal[data-state='now'] .rays { opacity: 1; animation: burst 0.2s cubic-bezier(0.2, 1.4, 0.4, 1); }
.signal[data-state='now'] .hoop .line { stroke: var(--core); stroke-width: clamp(8px, 1.7vmin, 17px); }
.signal[data-state='now'] .hoop .under { fill: rgb(255 231 166 / 0.42); stroke-width: clamp(13px, 2.6vmin, 26px); }
.signal[data-state='now'] .ring { opacity: 0; transition: none; }
.signal[data-state='now'] .cap { background: var(--core); scale: 1.2; }
@keyframes burst { from { transform: scale(0.72); } }

.plate { position: absolute; left: 0; top: 0; translate: calc(-50% + var(--dx, 0px)) -50%; white-space: nowrap; text-align: center; visibility: hidden; }
.go { padding: 0.2em 0.42em 0.24em; font-size: max(0.56em, 25px); font-weight: 900; background: var(--core); color: var(--night); border: 0.09em solid var(--night); border-radius: 0.14em 0.5em 0.14em 0.5em; }
.signal[data-state='now'] .go { visibility: visible; animation: slam 0.16s cubic-bezier(0.2, 1.6, 0.4, 1); }
@keyframes slam { from { transform: scale(0.55); } }
/* Une charge tenue empêche de parer : la lâcher d'abord */
.drop, .verdict { padding: 0.3em 0.55em 0.36em; font-size: max(0.36em, 18px); background: var(--night); color: var(--kaolin); border: 0.09em solid var(--kaolin); border-radius: 0.2em 0.7em 0.2em 0.7em; }
.signal[data-state='drop'] .drop { visibility: visible; }

/* Verdict : l'anneau figé montre où l'on a appuyé */
.verdict { visibility: visible; animation: slam 0.18s cubic-bezier(0.2, 1.4, 0.4, 1); }
.verdict[data-kind='early'], .verdict[data-kind='late'] { border-style: dashed; }
.verdict small { display: block; margin-top: 0.3em; font: 600 max(0.62em, 14px) / 1.15 'Atkinson Next', sans-serif; color: var(--mist); }
.signal[data-state='now'] .verdict, .signal[data-state='drop'] .verdict { visibility: hidden; }
.mark { stroke: var(--kaolin); stroke-width: 0.07; stroke-dasharray: 1.6 1.4; filter: drop-shadow(0 0 0.03px var(--night)); }
.signal[data-mark] .mark { opacity: 1; }

/* Le camp du robot : on voit qu'il est visé, sans consigne */
.mute { --kaolin: var(--c); --core: var(--c); }
.mute.earth { --c: var(--earth); }
.mute.sea { --c: var(--sea); }
.mute .under { stroke-width: clamp(6px, 1.1vmin, 11px); }
.mute .line, .mute .ring .line { stroke-width: clamp(3px, 0.55vmin, 5.5px); }
.mute .rays { display: none; }
.mute.signal[data-state='now'] .hoop .under { fill: none; }
</style>
