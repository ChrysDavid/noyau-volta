import { createApp } from 'vue'
import { createSession } from '@/app/session'
import { createAudio } from '@/audio'
import { createBot } from '@/game/bots'
import { createEngine } from '@/game/core'
import { createTutorial } from '@/game/tutorial'
import { createInput } from '@/input'
import { createPwa } from '@/pwa'
import { createStore } from '@/storage'
import App from '@/ui/App.vue'

const audio = createAudio()
const store = createStore()
const input = createInput()
input.setBindings(store.settings.keys)
const session = createSession({ engine: createEngine(), input, audio, createBot, createTutorial })

createApp(App, { session, audio, store, pwa: createPwa() }).mount('#app')
