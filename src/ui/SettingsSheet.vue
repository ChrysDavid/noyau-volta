<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import type { Lang, PlayerId, Quality } from '@/contracts'
import { messages, useI18n } from '@/i18n'
import { extra } from '@/i18n/extra'
import { useGame } from './context'
import { keyName, RESERVED } from './keys'
import OfflinePanel from './OfflinePanel.vue'
import Sheet from './Sheet.vue'

/** `flat` : l'appareil affiche la version 2D. */
const props = defineProps<{ inMatch: boolean; flat: boolean; stand?: boolean; operator?: boolean }>()
const emit = defineEmits<{ close: []; leaveStand: [] }>()
const game = useGame()
const t = useI18n()
const s = game.settings
const qualities: Quality[] = ['auto', 'low', 'medium', 'high']
const langs: Lang[] = ['fr', 'en']
const forcedFlat = new URLSearchParams(location.search).get('render') === '2d'
function chooseRenderer(flat: boolean) {
  if (props.inMatch || (props.stand && !props.operator)) return
  const url = new URL(location.href)
  if (flat) url.searchParams.set('render', '2d')
  else url.searchParams.delete('render')
  location.assign(url.href)
}

// ───────────── Touches ─────────────
type Slot = { action: 'charge' | 'parry'; p: PlayerId }
const slots: Slot[] = [{ action: 'charge', p: 0 }, { action: 'parry', p: 0 }, { action: 'charge', p: 1 }, { action: 'parry', p: 1 }]
const listening = ref<Slot | null>(null)
const same = (a: Slot | null, b: Slot) => a?.action === b.action && a.p === b.p

function capture(e: KeyboardEvent) {
  const l = listening.value
  if (!l) return
  e.preventDefault()
  e.stopImmediatePropagation()
  if (e.code === 'Escape') return void (listening.value = null)
  if (RESERVED.has(e.code)) return
  const keys = { charge: [...s.keys.charge] as [string, string], parry: [...s.keys.parry] as [string, string] }
  const old = keys[l.action][l.p]
  // Touche déjà prise : les deux commandes échangent leurs touches
  for (const o of slots) if (keys[o.action][o.p] === e.code) keys[o.action][o.p] = old
  keys[l.action][l.p] = e.code
  game.save({ keys })
  listening.value = null
}
const resetKeys = () => game.save({ keys: { charge: ['KeyA', 'KeyK'], parry: ['KeyS', 'KeyL'] } })
onMounted(() => addEventListener('keydown', capture, true))
onBeforeUnmount(() => removeEventListener('keydown', capture, true))

// ───────────── Effacement ─────────────
const asking = ref(false)
const erased = ref(false)
const eraseMode = ref<'all' | 'scores'>('all')
const keep = ref<HTMLButtonElement>()
const again = ref<HTMLButtonElement>()
async function ask(mode: 'all' | 'scores' = 'all') {
  if (props.stand && !props.operator) return
  eraseMode.value = mode
  erased.value = false
  asking.value = true
  await nextTick()
  keep.value?.focus()
}
async function answer(yes: boolean) {
  if (props.stand && !props.operator) return
  if (yes) {
    if (eraseMode.value === 'scores') game.store.clearScores()
    else { game.store.resetAll(); game.sync() }
    erased.value = true
  }
  asking.value = false
  await nextTick()
  again.value?.focus()
}
</script>

<template>
  <Sheet :title="t.settings.title" @close="emit('close')">
    <p v-if="stand && !operator" role="status">{{ s.lang === 'fr' ? 'Réglages réservés à l’opérateur. Maintiens le bouton Opérateur sur l’accueil.' : 'Settings are reserved for the booth operator. Hold Operator on the home screen.' }}</p>
    <template v-else>
    <fieldset>
      <legend class="display">{{ t.settings.language }}</legend>
      <div class="seg">
        <label v-for="l in langs" :key="l"><input type="radio" name="lang" :checked="s.lang === l" @change="game.save({ lang: l })" /><span :lang="l">{{ messages[l].lang }}</span></label>
      </div>
    </fieldset>

    <fieldset>
      <legend class="display">{{ t.settings.sound }}</legend>
      <label class="row"><span>{{ t.settings.effects }}</span><input type="range" min="0" max="1" step="0.05" :value="s.effects" @input="game.save({ effects: +($event.target as HTMLInputElement).value })" @change="game.audio.ui('tap')" /></label>
      <label class="row"><span>{{ t.settings.ambience }}</span><input type="range" min="0" max="1" step="0.05" :value="s.ambience" @input="game.save({ ambience: +($event.target as HTMLInputElement).value })" /></label>
      <label class="row"><span>{{ t.settings.muted }}</span><input type="checkbox" class="sw" :checked="s.muted" @change="game.save({ muted: ($event.target as HTMLInputElement).checked })" /></label>
    </fieldset>

    <fieldset>
      <legend class="display">{{ t.settings.keys }}</legend>
      <div class="keys">
        <div v-for="p in [0, 1] as PlayerId[]" :key="p">
          <p>{{ t.settings.player(t.team[p]!) }}</p>
          <button v-for="k in slots.filter((x) => x.p === p)" :key="k.action" class="btn key" :class="{ live: same(listening, k) }" :aria-label="t.settings.keyFor(t.play[k.action], t.team[p]!, keyName(s.keys[k.action][p]))" @click="listening = k">
            <template v-if="same(listening, k)">{{ t.settings.press }}</template>
            <template v-else>{{ t.play[k.action] }}<kbd>{{ keyName(s.keys[k.action][p]) }}</kbd></template>
          </button>
        </div>
      </div>
      <button class="btn quiet" @click="resetKeys">{{ t.settings.keysReset }}</button>
    </fieldset>

    <fieldset>
      <legend class="display">{{ t.settings.picture }}</legend>
      <p v-if="flat" class="flat">{{ t.scene.flat }}</p>
      <div v-else class="seg" role="radiogroup" :aria-label="t.settings.quality">
        <label v-for="q in qualities" :key="q"><input type="radio" name="quality" :checked="s.quality === q" @change="game.save({ quality: q })" /><span>{{ t.settings.qualityName[q] }}</span></label>
      </div>
      <button v-if="!inMatch && (!flat || forcedFlat)" class="btn render-choice" @click="chooseRenderer(!flat)">{{ flat ? (s.lang === 'fr' ? 'Essayer la 3D automatique' : 'Try automatic 3D') : (s.lang === 'fr' ? 'Passer en 2D légère' : 'Switch to lightweight 2D') }}</button>
      <p v-if="!inMatch && (!flat || forcedFlat)" class="flat">{{ s.lang === 'fr' ? 'Recharge l’arène sans effacer les scores ni la progression.' : 'Reloads the arena without erasing scores or progress.' }}</p>
      <label class="row"><span>{{ t.settings.reduced }}</span><input type="checkbox" class="sw" :checked="s.reducedMotion" @change="game.save({ reducedMotion: ($event.target as HTMLInputElement).checked })" /></label>
      <label class="row"><span>{{ t.settings.shake }}</span><input type="checkbox" class="sw" :checked="s.cameraShake" @change="game.save({ cameraShake: ($event.target as HTMLInputElement).checked })" /></label>
    </fieldset>

    <OfflinePanel :in-match="inMatch" />

    <fieldset>
      <legend class="display">{{ t.settings.data }}</legend>
      <div v-if="asking" class="ask" role="alert">
        <p>{{ eraseMode === 'scores' ? extra[s.lang].scores.resetAsk : t.settings.eraseAsk }}</p>
        <button ref="keep" class="btn" @click="answer(false)">{{ t.settings.eraseNo }}</button>
        <button class="btn" @click="answer(true)">{{ t.settings.eraseYes }}</button>
      </div>
      <template v-else><button v-if="stand && operator" class="btn" @click="ask('scores')">{{ extra[s.lang].scores.reset }}</button>
      <button ref="again" class="btn" @click="ask()">{{ t.settings.erase }}</button></template>
      <p v-if="erased" role="status">{{ eraseMode === 'scores' ? extra[s.lang].scores.resetDone : t.settings.erased }}</p>
    </fieldset>
    <fieldset v-if="stand && operator"><button class="btn" @click="emit('leaveStand')">{{ extra[s.lang].booth.leave }}</button></fieldset>
    </template>
  </Sheet>
</template>

<style scoped>
fieldset { margin: 0 0 1.5em; padding: 0; border: 0; min-width: 0; }
legend { padding: 0; margin-bottom: 0.5em; font-size: 1.25em; }
.seg { display: flex; flex-wrap: wrap; gap: 0.5em; }
.seg label { position: relative; cursor: pointer; }
.seg input { position: absolute; inset: 0; opacity: 0; width: 100%; height: 100%; margin: 0; cursor: pointer; }
.seg span { display: grid; place-items: center; min-height: 52px; min-width: 5em; padding: 0 1.1em; border: 2px solid var(--line); border-radius: var(--hull); }
.seg input:checked + span { background: var(--kaolin); color: var(--night); border-color: var(--kaolin); font-weight: 700; }
.seg input:focus-visible + span { outline: 3px solid var(--kaolin); outline-offset: 3px; }
.flat { color: var(--mist); margin-bottom: 0.4em; }
.render-choice { margin-block: .65em .35em; }
.row { display: flex; align-items: center; justify-content: space-between; gap: 1.2em; min-height: 52px; cursor: pointer; }
input[type='range'] { width: 55%; height: 44px; accent-color: var(--kaolin); cursor: pointer; }
.sw { appearance: none; position: relative; width: 62px; height: 34px; flex: none; margin: 0; border: 2px solid var(--line); border-radius: 8px 18px; cursor: pointer; }
.sw::before { content: ''; position: absolute; top: 4px; left: 4px; width: 24px; height: 22px; border-radius: 5px 11px; background: var(--mist); transition: transform 0.16s; }
.sw:checked { background: var(--kaolin); border-color: var(--kaolin); }
.sw:checked::before { transform: translateX(27px); background: var(--night); }
.keys { display: grid; grid-template-columns: 1fr 1fr; gap: 1em; }
.keys p { color: var(--mist); margin-bottom: 0.4em; }
.key { width: 100%; justify-content: space-between; margin-bottom: 0.5em; padding-inline: 0.9em 0.7em; }
.key.live { border-color: var(--core); border-style: dashed; justify-content: center; color: var(--core); }
kbd { min-width: 2em; padding: 0.15em 0.5em; border-radius: 6px; background: var(--kaolin); color: var(--night); font: 750 1em 'Atkinson Next', sans-serif; text-align: center; }
.ask { display: grid; grid-template-columns: 1fr 1fr; gap: 0.6em; }
.ask p { grid-column: 1 / -1; font-weight: 650; }
</style>
