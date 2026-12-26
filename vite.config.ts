import { fileURLToPath } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'
import { pwa } from './src/pwa/plugin.ts'

export default defineConfig({
  base: './',
  plugins: [vue(), pwa()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: { port: 5190, strictPort: true },
  // Mêmes en-têtes que Render : sans eux, un cache hors ligne qui dépend de Vary passe en local et échoue en ligne.
  preview: { headers: { Vary: 'Accept, Accept-Encoding' } },
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
  test: { include: ['tests/unit/**/*.test.ts'], testTimeout: 120_000 },
})
