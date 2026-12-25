<script setup lang="ts">
import { computed, ref } from 'vue'
import { extra } from '@/i18n/extra'
import { useGame } from './context'
import Icon from './Icon.vue'
import { usePwa } from './pwa'

/** `inMatch` : tant qu'un match est en cours, la mise à jour est proposée mais jamais appliquée. */
const props = defineProps<{ inMatch?: boolean }>()
const emit = defineEmits<{ installed: [] }>()
const game = useGame()
const t = computed(() => extra[game.settings.lang].offline)
const { pwa } = game
const { snap, read } = usePwa(pwa)

const checking = ref(false)
const updating = ref(false)
const declined = ref(false)
const mark = computed(() => (checking.value || snap.offline === 'installing' ? 'echo' : ({ ready: 'check', error: 'alert', unsupported: 'offline' } as const)[snap.offline]))

async function retry() {
  if (checking.value) return
  checking.value = true
  try {
    await pwa.verifyCache()
  } finally {
    read()
    checking.value = false
  }
}
async function install() {
  declined.value = false
  const ok = await pwa.install()
  read()
  if (ok) emit('installed')
  else declined.value = true
}
async function apply() {
  if (props.inMatch || updating.value) return
  updating.value = true
  try {
    await pwa.applyUpdate()
  } finally {
    read()
    updating.value = false
  }
}
</script>

<template>
  <section aria-labelledby="off-title">
    <h3 id="off-title" class="display">{{ t.title }}</h3>
    <div class="state" :data-state="checking ? 'installing' : snap.offline" role="status">
      <span class="mark"><Icon :name="mark" /></span>
      <p><strong>{{ t.status[snap.offline] }}</strong><span>{{ checking ? t.retrying : t.hint[snap.offline] }}</span></p>
      <button v-if="snap.offline === 'error'" type="button" class="btn" :disabled="checking" @click="retry">{{ t.retry }}</button>
    </div>

    <div v-if="snap.canInstall" class="state">
      <span class="mark"><Icon name="install" /></span>
      <p><strong>{{ t.installTitle }}</strong><span>{{ declined ? t.installNo : t.installHint }}</span></p>
      <button type="button" class="btn" @click="install">{{ t.install }}</button>
    </div>

    <template v-if="snap.manual">
      <h4>{{ t.iosTitle }}</h4>
      <ol>
        <li v-for="(s, i) in t.iosSteps" :key="i"><span class="mark"><Icon :name="(['share', 'install', 'check'] as const)[i] ?? 'check'" /></span>{{ s }}</li>
      </ol>
    </template>

    <div v-if="snap.updateReady" class="state">
      <span class="mark"><Icon name="update" /></span>
      <p><strong>{{ t.updateTitle }}</strong><span>{{ inMatch ? t.updateWait : t.updateText }}</span></p>
      <button type="button" class="btn" :disabled="inMatch || updating" @click="apply">{{ updating ? t.applying : t.apply }}</button>
    </div>
  </section>
</template>

<style scoped>
section { margin: 0 0 1.5em; }
h3 { margin-bottom: 0.5em; font-size: 1.25em; }
h4 { margin: 0.9em 0 0.5em; font-weight: 700; font-size: 1em; }
.state { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 0.9em; padding: 0.55em 0; }
.state + .state { border-top: 2px solid var(--night-2); }
.state p { display: grid; line-height: 1.3; }
.state p span { color: var(--mist); }
.mark { display: grid; place-items: center; width: 3em; height: 3em; flex: none; border: 2px solid var(--line); border-radius: 6px 16px 6px 16px; }
[data-state='ready'] .mark { background: var(--kaolin); border-color: var(--kaolin); color: var(--night); }
[data-state='error'] .mark { border-color: var(--kaolin); border-style: dashed; }
[data-state='installing'] .mark svg { animation: turn 2.4s linear infinite; }
@keyframes turn { to { transform: rotate(-360deg); } }
ol { display: grid; gap: 0.5em; }
li { display: flex; align-items: center; gap: 0.9em; }
</style>
