import { createApp } from 'vue'
import { createSession } from '@/app/session'
import { createAudio } from '@/audio'
import type { OfflineStatus, PwaService } from '@/contracts'
import { createBot } from '@/game/bots'
import { createEngine } from '@/game/core'
import { createTutorial } from '@/game/tutorial'
import { createInput } from '@/input'
import { createStore } from '@/storage'
import App from '@/ui/App.vue'

/** `?pwa=ready,install,update,ios` : faux service pour voir les états d'installation, qui n'existent pas en développement. */
const want = new URLSearchParams(location.search).get('pwa')?.split(',')
if (!want) void import('@/main')
else {
  const has = (k: string) => want.includes(k)
  const pwa: PwaService = {
    offline: (['ready', 'error', 'installing'].find(has) ?? 'unsupported') as OfflineStatus,
    canInstall: has('install'), updateReady: has('update'), needsManualInstall: has('ios'),
    subscribe: () => () => undefined, install: async () => false, applyUpdate: async () => console.info('mise à jour demandée'), verifyCache: async () => 'error',
  }
  const audio = createAudio(), store = createStore(), input = createInput()
  input.setBindings(store.settings.keys)
  createApp(App, { session: createSession({ engine: createEngine(), input, audio, createBot, createTutorial }), audio, store, pwa }).mount('#app')
}
