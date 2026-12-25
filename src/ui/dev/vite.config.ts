import { fileURLToPath } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

// Banc d'essai du rendu : npx vite --config src/ui/dev/vite.config.ts
export default defineConfig({
  root: fileURLToPath(new URL('../../..', import.meta.url)),
  cacheDir: 'node_modules/.vite-banc',
  plugins: [vue()],
  resolve: { alias: { '@': fileURLToPath(new URL('../..', import.meta.url)) } },
  optimizeDeps: { entries: ['src/ui/dev/index.html'], include: ['three', 'three/examples/jsm/loaders/GLTFLoader.js', 'vue'] },
  server: { port: 5181, strictPort: true, hmr: false, watch: { ignored: ['**/docs/**', '**/_raw/**', '**/tests/**'] } },
})
