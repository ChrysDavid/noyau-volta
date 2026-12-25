<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import type { OfflineStatus } from '@/contracts'
import { extra } from '@/i18n/extra'
import { useGame } from './context'

/** `inMatch` : tant qu'un match est en cours, la mise à jour est proposée mais jamais appliquée. */
const props = defineProps<{ inMatch?: boolean }>()
const emit = defineEmits<{ installed: [] }>()
const game = useGame()
const t = computed(() => extra[game.settings.lang].offline)
const pwa = game.pwa

// PwaService n'est pas réactif : on en garde une copie, relue à chaque notification
const snap = reactive({ offline: pwa.offline as OfflineStatus, canInstall: pwa.canInstall, updateReady: pwa.updateReady, needsManualInstall: pwa.needsManualInstall })
const read = () => {
  snap.offline = pwa.offline
  snap.canInstall = pwa.canInstall
  snap.updateReady = pwa.updateReady
  snap.needsManualInstall = pwa.needsManualInstall
}
let off: (() => void) | null = null
onMounted(() => {
  off = pwa.subscribe(read)
  read()
})
onBeforeUnmount(() => {
  off?.()
  off = null
})

const checking = ref(false)
const updating = ref(false)
const declined = ref(false)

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
  <section class="offline" aria-labelledby="off-title">
    <h3 id="off-title" class="display">{{ t.title }}</h3>

    <div class="state" role="status">
      <p class="name"><span class="mark" aria-hidden="true">{{ { installing: '…', ready: '✓', error: '!', unsupported: '–' }[snap.offline] }}</span> {{ t.status[snap.offline] }}</p>
      <p class="hint">{{ checking ? t.retrying : t.hint[snap.offline] }}</p>
    </div>
    <button v-if="snap.offline === 'error'" type="button" class="btn" :disabled="checking" @click="retry">{{ checking ? t.retrying : t.retry }}</button>

    <div v-if="snap.canInstall" class="block">
      <p class="hint">{{ t.installHint }}</p>
      <button type="button" class="btn main" @click="install">{{ t.install }}</button>
      <p v-if="declined" class="hint" role="status">{{ t.installNo }}</p>
    </div>

    <div v-if="snap.needsManualInstall" class="block">
      <h4 class="display">{{ t.iosTitle }}</h4>
      <ol class="steps">
        <li v-for="(s, i) in t.iosSteps" :key="i"><b class="tnum">{{ i + 1 }}.</b> {{ s }}</li>
      </ol>
    </div>

    <div v-if="snap.updateReady" class="block">
      <h4 class="display">{{ t.updateTitle }}</h4>
      <p>{{ t.updateText }}</p>
      <p v-if="inMatch" class="hint" role="status">{{ t.updateWait }}</p>
      <button type="button" class="btn" :disabled="inMatch || updating" @click="apply">{{ updating ? t.applying : t.apply }}</button>
    </div>
  </section>
</template>

<style scoped>
.offline { display: grid; gap: 0.9em; justify-items: start; }
.offline h3 { font-size: 1.25em; }
.block { display: grid; gap: 0.6em; justify-items: start; padding-top: 0.9em; border-top: 2px solid var(--line); width: 100%; }
.block h4 { font-size: 1.1em; }
.name { font-weight: 750; }
.mark { display: inline-grid; place-items: center; width: 1.6em; height: 1.6em; margin-inline-end: 0.3em; border: 2px solid var(--kaolin); border-radius: 6px 12px; font-weight: 800; }
.hint { color: var(--mist); }
.steps { display: grid; gap: 0.4em; }
</style>
