import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

const root = fileURLToPath(new URL('../../..', import.meta.url))

// Banc d'essai du rendu 2D : npx vite --config src/render2d/dev/vite.config.ts
export default defineConfig({
  root,
  cacheDir: 'node_modules/.vite-2d',
  plugins: [vue()],
  resolve: { alias: { '@': fileURLToPath(new URL('../..', import.meta.url)) } },
  optimizeDeps: { entries: ['src/render2d/dev/*.html'], include: ['three', 'three/examples/jsm/loaders/GLTFLoader.js', 'vue'] },
  server: { port: 5183, strictPort: true, hmr: false, fs: { allow: [root, realpathSync(root + 'node_modules')] }, watch: { ignored: ['**/docs/**', '**/_raw/**', '**/tests/**'] } },
})
