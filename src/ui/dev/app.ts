import { createApp } from 'vue'
import { createSession } from '@/app/session'
import { createAudio } from '@/audio'
import type { OfflineStatus, PwaService } from '@/contracts'
import { createBot } from '@/game/bots'
import { createEngine } from '@/game/core'
import { createTutorial } from '@/game/tutorial'
import { createInput } from '@/input'
import { createPwa } from '@/pwa'
import { createStore } from '@/storage'
import App from '@/ui/App.vue'

/** `?pwa=ready,install,update,ios` : faux service pour voir les états d'installation, qui n'existent pas en développement. */
const want = new URLSearchParams(location.search).get('pwa')?.split(',')
const has = (k: string) => !!want?.includes(k)
const fake: PwaService = {
  offline: (['ready', 'error', 'installing'].find(has) ?? 'unsupported') as OfflineStatus,
  canInstall: has('install'), updateReady: has('update'), needsManualInstall: has('ios'),
  subscribe: () => () => undefined, install: async () => false, applyUpdate: async () => console.info('mise à jour demandée'), verifyCache: async () => 'error',
}
const audio = createAudio(), store = createStore(), input = createInput()
input.setBindings(store.settings.keys)
// `?robot=dort` : un adversaire qui ne joue pas, pour arriver vite aux écrans de victoire
const asleep = new URLSearchParams(location.search).get('robot') === 'dort'
const session = createSession({ engine: createEngine(), input, audio, createBot: asleep ? () => ({ decide: () => [], reset: () => undefined }) : createBot, createTutorial })
// Pour les captures : instant.mjs lit l'état et fige l'image
Object.assign(window, { jeu: { session, store } })
createApp(App, { session, audio, store, pwa: want ? fake : createPwa() }).mount('#app')
