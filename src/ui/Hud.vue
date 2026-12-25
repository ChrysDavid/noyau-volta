<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { GameEvent, GameState, PlayerId } from '@/contracts'
import { defaultConfig } from '@/contracts/config'
import { useI18n } from '@/i18n'
import { beats, gap, Kept } from '@/render/cue'
import { useGame } from './context'
import Icon from './Icon.vue'
import { keyName } from './keys'
import Signal from './Signal.vue'

/** Tableau de marque et commandes. Tout ce qui change à chaque image passe par le DOM direct. */
/** `bare` : sans marque ni mots, pour le tutoriel. `cue` fait battre une commande, `rest` éteint l'autre. */
const props = defineProps<{ solo: boolean; touch: boolean; roles: [string, string]; bare?: boolean; cue?: string; rest?: string }>()
const emit = defineEmits<{ pause: [] }>()
const game = useGame()
const t = useI18n()
const { echoMs, overloadMs } = defaultConfig.charge

const rounds = ref<[number, number]>([0, 0])
const humans = computed<PlayerId[]>(() => (props.solo ? [0] : [0, 1]))
/** Solo au doigt : une commande par pouce. */
const split = computed(() => props.solo && props.touch)

const clock = ref<HTMLElement>()
const centre = ref<HTMLElement>()
const stake = ref<HTMLElement>()
const words = ref<HTMLElement[]>([])
const charge = ref<HTMLElement[]>([])
const parry = ref<HTMLElement[]>([])
const kept = [new Kept(0), new Kept(1)] as const
let tick = 0
let shown = -1
let last = ''

// ───────────── Mots ─────────────
const calm = () => game.settings.reducedMotion
function say(el: HTMLElement | undefined, text: string, ms: number, kind = '') {
  if (!el) return
  el.textContent = text
  el.dataset.kind = kind
  el.getAnimations().forEach((a) => a.cancel())
  const grow = calm() ? 'none' : 'scale(0.6)'
  el.animate([{ opacity: 0, transform: grow }, { opacity: 1, transform: calm() ? 'none' : 'scale(1.08)', offset: 0.1 }, { opacity: 1, transform: 'none', offset: 0.18 }, { opacity: 1, transform: 'none', offset: 0.82 }, { opacity: 0, transform: 'none' }], { duration: ms, easing: 'ease-out', fill: 'forwards' })
}
const player = (p: PlayerId, text: string, kind = '', ms = 1000) => say(words.value[p], text, ms, kind)

/** Ce que cette manche a eu de marquant, ou à défaut pourquoi elle est gagnée. */
function told(reason: string) {
  const m = game.moments.round, w = t.value.moment
  if (!m) return t.value.play.reason[reason as keyof typeof t.value.play.reason]
  return m.kind === 'fast' ? w.fast(m.n, false) : m.kind === 'reversed' || m.kind === 'run' ? w[m.kind](m.n) : m.kind === 'overtime' || m.kind === 'echo' ? w[m.kind](false) : w[m.kind]
}
/** L'enjeu de la manche qui commence. */
function risk([a, b]: [number, number]) {
  const p = t.value.play
  if (a === b) return a ? p.decider : ''
  return props.solo ? (a ? p.youCanWin : p.mustWin) : p.canWin(t.value.team[a ? 0 : 1])
}
/** Nouvelle partie : aucun mot, aucune marque de la précédente. */
function wipe(s: GameState) {
  tick = s.tick
  kept.forEach((k) => k.clear())
  rounds.value = [0, 0]
  for (const el of [centre.value, stake.value, ...words.value]) {
    if (!el) continue
    el.getAnimations().forEach((a) => a.cancel())
    el.textContent = ''
  }
}

function onEvent(e: GameEvent, s: GameState) {
  // Le compteur du moteur recule : le premier événement du nouveau match passe avant l'image
  if (s.tick < tick) wipe(s)
  for (const k of kept) k.onEvent(e)
  if (props.bare) return
  const p = t.value.play
  switch (e.type) {
    case 'countdown':
      rounds.value = [s.players[0].roundsWon, s.players[1].roundsWon]
      if (e.value === 3) say(stake.value, risk(rounds.value), s.phaseRemainingMs + 250)
      return say(centre.value, String(e.value), 760, 'count')
    case 'round-start':
      return say(centre.value, p.go, 900, 'go')
    case 'overtime':
      return say(centre.value, p.overtime, 1500, 'go')
    case 'echo-armed':
      return player(e.player, p.armed, 'armed', 900)
    case 'feint':
      return player(e.player, kept[e.player].ms ? `${p.feint}\n${p.kept}` : p.feint, '', 1200)
    case 'overload':
      return player(e.player, p.overload, 'bad', 1100)
    case 'echo-refused':
      return player(e.player, p.refused)
    case 'echo-reversed':
      return player(e.player, p.reversed, 'good', 1300)
    case 'echo-dissipated':
      return player(e.player, p.dissipated, 'good', 1300)
    case 'round-over':
      rounds.value = [s.players[0].roundsWon, s.players[1].roundsWon]
      // Fin du match : le mot laisse la place au panneau
      return say(centre.value, `${e.winner === null ? p.roundNull : p.roundWon(t.value.team[e.winner])}\n${told(e.reason)}`, s.phase === 'match-over' ? 1450 : 2100, 'round')
  }
}

const memo: Record<string, string> = {}
function set(el: HTMLElement | undefined, key: string, value: string, id: string) {
  if (!el || memo[id] === value) return
  memo[id] = value
  if (key.startsWith('--')) el.style.setProperty(key, value)
  else el.dataset[key] = value
}
function onFrame(s: GameState) {
  const sec = s.phase === 'playing' ? Math.max(0, Math.ceil(s.roundRemainingMs / 1000)) : s.phase === 'countdown' ? defaultConfig.roundMs / 1000 : shown
  if (sec !== shown && clock.value) {
    shown = sec
    clock.value.textContent = String(Math.max(sec, 0))
  }
  const urgent = s.overtime ? 'over' : sec <= 5 && s.phase === 'playing' ? 'end' : ''
  if (urgent !== last && clock.value) clock.value.dataset.state = last = urgent
  if (s.tick < tick) wipe(s)
  const dt = (s.tick - tick) * (defaultConfig.tickMs / 1000)
  tick = s.tick
  for (const p of humans.value) {
    const c = charge.value[p], d = parry.value[p], ps = s.players[p], k = kept[p]
    const on = ps.phase === 'charging'
    k.update(ps, dt)
    set(c, '--p', on ? Math.min(ps.phaseMs / overloadMs, 1).toFixed(2) : k.ms ? k.level.toFixed(2) : '0', `p${p}`)
    set(c, '--k', k.ms ? k.time.toFixed(2) : '0', `k${p}`)
    set(c, 'state', !on ? (ps.phase === 'stunned' ? 'stun' : k.ms ? 'kept' : '') : ps.phaseMs > overloadMs - 450 ? 'risk' : ps.echoArmed ? 'armed' : 'on', `s${p}`)
    const e = s.echo && s.echo.target === p && s.phase === 'playing' ? s.echo.remainingMs / s.echo.totalMs : 0
    set(d, '--e', e.toFixed(2), `e${p}`)
    set(d, '--g', e ? gap(s.echo!.remainingMs).toFixed(2) : '0', `g${p}`)
    set(d, 'beat', e ? String(ps.phase === 'idle' || on ? beats(s.echo!.remainingMs) : Math.min(beats(s.echo!.remainingMs), 2)) : '', `b${p}`)
    // Pendant une charge, la même commande pare si un écho arrive, sinon elle feinte
    set(d, 'state', e > 0 ? 'threat' : ps.phase === 'parrying' ? 'on' : (on && !props.bare) || ps.phase === 'feinting' ? 'feint' : '', `t${p}`)
  }
}

let offs: (() => void)[] = []
onMounted(() => {
  const { session } = game
  offs = [session.onFrame(onFrame), session.onEvent(onEvent)]
  for (const p of humans.value) offs.push(session.input.bindButton(charge.value[p]!, p, 'charge'), session.input.bindButton(parry.value[p]!, p, 'parry'))
})
onBeforeUnmount(() => offs.forEach((f) => f()))
</script>

<template>
  <div class="hud" :class="{ touch, split }">
    <Signal v-for="p in 2" :key="p" :p="(p - 1) as PlayerId" :mine="humans.includes((p - 1) as PlayerId)" :touch="touch" :bare="bare" />
    <div v-if="!bare" class="board">
      <div class="side earth">
        <span class="who"><strong class="display">{{ t.team[0] }}</strong><small>{{ roles[0] }}</small></span>
        <span class="pips"><i v-for="n in 2" :key="n" :class="{ won: rounds[0] >= n }" /><span class="sr">{{ t.play.rounds(rounds[0]) }}</span></span>
      </div>
      <div ref="clock" class="clock display tnum" role="timer" :aria-label="t.play.seconds">25</div>
      <div class="side sea">
        <span class="pips"><i v-for="n in 2" :key="n" :class="{ won: rounds[1] >= n }" /><span class="sr">{{ t.play.rounds(rounds[1]) }}</span></span>
        <span class="who"><strong class="display">{{ t.team[1] }}</strong><small>{{ roles[1] }}</small></span>
      </div>
    </div>
    <button v-if="!bare" class="btn square pause" :aria-label="t.play.pause" @click="emit('pause')"><Icon name="pause" /></button>

    <p ref="centre" class="centre display" role="status" />
    <p ref="stake" class="stake display" />
    <p v-for="p in 2" :key="p" ref="words" class="word display" :class="p === 1 ? 'l' : 'r'" />

    <div v-for="p in humans" :key="p" class="pad" :class="p ? 'r' : 'l'" @contextmenu.prevent>
      <button ref="charge" class="act charge" :class="{ cue: cue === 'charge', rest: rest === 'charge' }" tabindex="-1" :aria-label="t.play.charge">
        <span class="fill" /><span class="mark" :style="{ '--m': echoMs / overloadMs }" />
        <Icon name="charge" /><span class="lab">{{ t.play.charge }}</span><kbd v-if="!touch">{{ keyName(game.settings.keys.charge[p]) }}</kbd>
      </button>
      <button ref="parry" class="act parry" :class="{ cue: cue === 'parry', rest: rest === 'parry' }" tabindex="-1" :aria-label="t.play.parry">
        <span class="ring" />
        <Icon name="parry" /><Icon class="alt" name="feint" /><span class="lab">{{ t.play.parry }}</span><span class="lab alt" aria-hidden="true">{{ t.play.fake }}</span><span class="lab go" aria-hidden="true">{{ t.play.now }}</span><span class="dots" aria-hidden="true"><i /><i /><i /></span><kbd v-if="!touch">{{ keyName(game.settings.keys.parry[p]) }}</kbd>
      </button>
    </div>
  </div>
</template>

<style scoped>
.hud { position: absolute; inset: 0; pointer-events: none; }
/* L'arène se prépare : pas de marques du match d'avant sur le rideau */
.hud.off { opacity: 0; }
.hud button { pointer-events: auto; }

/* Tableau de marque : une coque, le chrono au milieu */
.board { position: absolute; top: calc(var(--top) * 0.7); left: 50%; transform: translateX(-50%); display: grid; grid-template-columns: 1fr auto 1fr; align-items: stretch; min-width: min(34em, 62vw); height: clamp(46px, 7.4vmin, 78px); background: var(--night); border-radius: 8px 8px 30px 30px; border-bottom: 3px solid var(--kaolin); }
.side { display: flex; align-items: center; gap: 0.6em; padding-inline: 1.3em; }
.side.sea { justify-content: flex-end; }
.who { display: flex; align-items: baseline; gap: 0.6em; white-space: nowrap; }
.sea .who { flex-direction: row-reverse; }
.side strong { font-size: clamp(1.15em, 3vmin, 1.7em); }
.side small { color: var(--mist); font-size: 0.88em; }
.earth .pips { margin-left: auto; }
.sea .pips { margin-right: auto; }
.pips { display: flex; gap: 0.35em; }
.pips i { width: clamp(0.95em, 2.4vmin, 1.5em); aspect-ratio: 1; border: 2px solid var(--kaolin); border-radius: 50%; }
.earth i { transform: scaleX(1.12); }
.earth i.won { background: var(--earth); border-color: var(--earth); box-shadow: inset 0 0 0 3px var(--night), 0 0 0 2px var(--earth); }
.sea i.won { background: var(--sea); border-color: var(--sea); box-shadow: inset 0 0 0 3px var(--night), 0 0 0 2px var(--sea); }
.clock { min-width: 2.2em; display: grid; place-items: center; font-size: clamp(1.9em, 5.6vmin, 3.3em); background: var(--kaolin); color: var(--night); border-radius: 0 0 16px 16px; margin-bottom: -10px; }
.clock[data-state='end'] { background: var(--core); }
.clock[data-state='over'] { background: var(--night); color: var(--core); box-shadow: inset 0 0 0 4px var(--core); }
.pause { position: absolute; top: calc(var(--top) * 0.7); right: var(--right); }

/* Annonces */
.centre { position: absolute; left: 50%; top: calc(var(--top) * 0.7 + clamp(46px, 7.4vmin, 78px) + 1.6vmin); width: 90vw; margin-left: -45vw; text-align: center; white-space: pre-line; opacity: 0; font-size: clamp(2em, 9vmin, 6em); color: var(--kaolin); -webkit-text-stroke: 0.16em var(--night); paint-order: stroke fill; }
.centre[data-kind='count'] { font-size: clamp(3.2em, 17vmin, 11em); font-weight: 900; line-height: 0.9; color: var(--core); }
.centre[data-kind='round']::first-line { font-size: 1em; }
.centre[data-kind='round'] { font-size: clamp(1.6em, 6.4vmin, 4.2em); }
/* L'enjeu, sous les chiffres du départ */
.stake { position: absolute; left: 0; right: 0; top: calc(var(--top) * 0.7 + clamp(46px, 7.4vmin, 78px) + clamp(3.2em, 17vmin, 11em) * 0.92 + 1.6vmin); padding: 0 4vw; text-align: center; text-wrap: balance; opacity: 0; font-size: clamp(1.25em, 4vmin, 2.6em); color: var(--kaolin); -webkit-text-stroke: 0.2em var(--night); paint-order: stroke fill; }
.word { position: absolute; top: 31%; width: 34vw; opacity: 0; white-space: pre-line; font-size: clamp(1.3em, 4.4vmin, 2.9em); text-align: center; -webkit-text-stroke: 0.2em var(--night); paint-order: stroke fill; }
.word.l { left: 3vw; }
.word.r { right: 3vw; }
.word[data-kind='good'], .word[data-kind='armed'] { color: var(--core); }

/* Commandes */
.pad { position: absolute; bottom: var(--bottom); display: flex; align-items: flex-end; gap: clamp(24px, 3vmin, 32px); transition: opacity 0.25s; }
.hud.ended .pad, .hud.ended .pause { opacity: 0; }
.pad.l { left: var(--left); }
.pad.r { right: var(--right); flex-direction: row-reverse; }
.act { --size: clamp(76px, 13vmin, 128px); position: relative; width: var(--size); height: var(--size); display: grid; align-content: center; justify-items: center; gap: 0.15em; padding: 0; border: 3px solid var(--kaolin); border-radius: 10px 30px 10px 30px; background: rgb(11 36 35 / 0.86); color: var(--kaolin); cursor: pointer; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; overflow: visible; }
.pad.r .act { border-radius: 30px 10px 30px 10px; }
.act svg { position: relative; width: 46%; height: auto; }
.pad.r .charge svg, .pad.r .parry svg { transform: scaleX(-1); }
.act.parry { --size: clamp(66px, 10.4vmin, 104px); }
.lab { position: relative; font-weight: 700; font-size: clamp(13px, 2vmin, 19px); line-height: 1.1; }
.touch .act { --size: clamp(86px, 25vmin, 150px); }
.touch .act.parry { --size: clamp(76px, 21vmin, 128px); }
.touch .lab { font-size: clamp(14px, 3.6vmin, 20px); }
kbd { position: absolute; top: -0.85em; left: 50%; transform: translateX(-50%); min-width: 1.9em; padding: 0.05em 0.45em; border: 2px solid var(--night); border-bottom-width: 4px; border-radius: 7px; background: var(--kaolin); color: var(--night); font: 750 clamp(15px, 2.3vmin, 22px) / 1.45 'Atkinson Next', sans-serif; text-align: center; }

/* Jauge dans le bouton : remplissage, seuil d'écho marqué, risque hachuré */
.fill { position: absolute; inset: 3px; border-radius: inherit; background: linear-gradient(var(--c), var(--c)) no-repeat bottom / 100% calc(var(--p, 0) * 100%); opacity: 0.62; }
.pad.l { --c: #c04f1d; }
.pad.r { --c: #0d7f7b; }
/* Seuil d'écho : deux encoches et le même anneau que sur la jauge du champion */
.mark { position: absolute; inset-inline: -3px; bottom: calc(var(--m) * 100%); height: 4px; margin-bottom: -2px; background: linear-gradient(90deg, var(--core) 17%, transparent 17% 83%, var(--core) 83%); opacity: 0; }
.mark::after { content: ''; position: absolute; top: 50%; width: 15px; height: 15px; margin-top: -7.5px; border: 3px solid var(--core); border-radius: 50%; background: var(--night); }
.pad.l .mark::after { left: -9px; }
.pad.r .mark::after { right: -9px; }
.charge[data-state='on'] .mark, .charge[data-state='armed'] .mark { opacity: 1; }
.charge[data-state='on'], .charge[data-state='armed'], .charge[data-state='risk'] { transform: scale(0.95); }
.charge[data-state='armed'] { border-color: var(--core); box-shadow: 0 0 0 5px var(--night), 0 0 0 8px var(--core); }
.charge[data-state='risk'] { border-color: var(--core); border-style: dashed; }
.charge[data-state='risk'] .fill { background: repeating-linear-gradient(-45deg, var(--c) 0 9px, var(--night) 9px 16px); opacity: 1; }
.charge[data-state='stun'] { opacity: 0.45; border-style: dashed; }
/* Feinte : la charge gardée reste dans le bouton, rayée, et pâlit */
.charge[data-state='kept'] .fill { background: repeating-linear-gradient(0deg, var(--c) 0 6px, transparent 6px 11px) no-repeat bottom / 100% calc(var(--p, 0) * 100%); opacity: calc(0.35 + var(--k, 0) * 0.65); }
.charge[data-state='kept'] { border-color: var(--core); }
.parry[data-state='on'] { background: var(--kaolin); color: var(--night); }
/* L'écho menace : le même anneau que sur le champion se resserre, trois points battent la mesure */
.ring { position: absolute; inset: calc(-5px - var(--g, 0) * 17px); border: 4px solid var(--core); border-radius: calc(12px + var(--g, 0) * 16px) calc(32px + var(--g, 0) * 16px); outline: 2px solid var(--night); opacity: 0; }
.parry[data-state='threat'] .ring { opacity: 1; }
.parry[data-state='threat'] { border-color: var(--core); }
.dots { display: flex; gap: 0.26em; height: 0; opacity: 0; font-size: clamp(13px, 2vmin, 19px); }
.dots i { width: 0.6em; height: 0.6em; border: 2px solid currentColor; border-radius: 50%; }
.parry[data-state='threat'] .dots { opacity: 1; height: 0.6em; }
.parry[data-beat='1'] i:nth-child(1), .parry[data-beat='2'] i:nth-child(-n + 2), .parry[data-beat='3'] i { background: currentColor; }
/* La touche monte d'un cran : elle ne couvre plus le dessin quand les trois points s'ajoutent */
.parry[data-state='threat'] kbd { top: -1.3em; }
.hud:not(.touch) .parry[data-state='threat'] svg { width: 40%; }
.lab.go, .alt { display: none; }
/* Pendant une charge sans écho en face : la même commande feinte */
.parry[data-state='feint'] > * { display: none; }
.parry[data-state='feint'] > .alt, .parry[data-state='feint'] > kbd { display: block; }
.parry[data-state='feint'] { border-style: dashed; }
/* PARE : le bouton se retourne, grossit et rayonne */
.parry[data-beat='3'] { background: var(--core); color: var(--night); border-color: var(--night); transform-origin: 50% 100%; transform: scale(1.14); box-shadow: 0 0 0 5px var(--core), 0 0 0 9px var(--night), 0 0 0 12px var(--core); }
.parry[data-beat='3'] .ring { opacity: 0; }
.parry[data-beat='3'] .lab { display: none; }
.parry[data-beat='3'] .lab.go { display: block; font-size: clamp(15px, 2.4vmin, 23px); font-weight: 800; }

/* Tutoriel : la commande attendue bat, l'autre s'éteint */
.act { transition: opacity 0.2s; }
.act.rest { opacity: 0.38; }
.act.cue { border-color: var(--core); }
.act.cue::after { content: ''; position: absolute; inset: -9px; border: 3px solid var(--core); border-radius: 17px 37px 17px 37px; animation: call 1.05s ease-out infinite; pointer-events: none; }
@keyframes call { from { transform: scale(0.96); opacity: 1; } to { transform: scale(1.34); opacity: 0; } }

/* Solo au doigt : charge à gauche, parade à droite */
.split .pad.l { left: var(--left); right: var(--right); justify-content: space-between; }

@media (max-height: 460px) {
  .board { min-width: min(30em, 56vw); }
  .side { padding-inline: 1.1em; }
  .who, .sea .who { flex-direction: column; align-items: flex-start; gap: 0; line-height: 1.12; }
  .sea .who { align-items: flex-end; }
  .hud.ended .board { opacity: 0; }
  .parry[data-beat='3'] { box-shadow: 0 0 0 4px var(--core), 0 0 0 7px var(--night), 0 0 0 9px var(--core); }
}
/* Fenêtre étroite : noms sur deux lignes, pause et annonces sous le tableau */
@media (max-width: 640px) and (min-height: 361px) {
  .board { width: calc(100vw - var(--left) - var(--right)); min-width: 0; }
  .side { padding-inline: 1em; }
  .who { flex-direction: column; align-items: flex-start; gap: 0; line-height: 1.12; }
  .sea .who { flex-direction: column; align-items: flex-end; }
  /* « Maître de l'écho, niveau 2 » passe sur deux lignes au lieu de sortir du tableau */
  .who strong { font-size: 1.05em; line-height: 1; }
  .who small { white-space: normal; text-wrap: balance; line-height: 1.05; font-size: 0.8em; }
  .sea small { text-align: right; }
  .pause { top: calc(var(--top) * 0.7 + clamp(46px, 7.4vmin, 78px) + 14px); }
  .centre { top: calc(var(--top) * 0.7 + clamp(46px, 7.4vmin, 78px) + 78px); }
  .stake { top: calc(var(--top) * 0.7 + clamp(46px, 7.4vmin, 78px) + 78px + 17vmin); }
}
</style>
