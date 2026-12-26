import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Plugin } from 'vite'
import { VitePWA, type VitePWAOptions } from 'vite-plugin-pwa'

/** Fichier écrit dans le build et précaché : liste exacte des URL du précache, relue par `verifyCache`. */
export const PRECACHE_LIST_FILE = 'precache-manifest.json'
export const PRECACHE_GLOB = '**/*.{js,ico,css,html,woff2,png,webp,jpg,svg,glb,ktx2,bin,wasm,json}'
export const MAX_PRECACHE_BYTES = 15 * 1024 * 1024

interface ManifestEntryLike {
  url: string
  revision: string | null
  size: number
}

/**
 * Transformation du manifeste de précache Workbox : écrit la liste des URL dans `outDir` et
 * ajoute ce fichier lui-même au précache (la vérification reste donc possible hors ligne).
 */
export function createPrecacheListTransform(getOutDir: () => string | undefined) {
  return async (entries: ManifestEntryLike[]) => {
    const rest = entries.filter((e) => e.url !== PRECACHE_LIST_FILE)
    const body = JSON.stringify({ version: 1, urls: rest.map((e) => e.url).sort() })
    const outDir = getOutDir()
    if (outDir) {
      mkdirSync(outDir, { recursive: true })
      writeFileSync(resolve(outDir, PRECACHE_LIST_FILE), body)
    }
    const revision = createHash('md5').update(body).digest('hex')
    return { manifest: [...rest, { url: PRECACHE_LIST_FILE, revision, size: body.length }], warnings: [] as string[] }
  }
}

export const pwaManifest = {
  name: 'Noyau Volta',
  short_name: 'Noyau Volta',
  description: "Duel à deux boutons autour d'un noyau d'énergie dont les poussées reviennent en échos.",
  lang: 'fr',
  id: './',
  start_url: './',
  scope: './',
  display: 'fullscreen' as const,
  display_override: ['fullscreen' as const, 'standalone' as const],
  orientation: 'landscape' as const,
  background_color: '#0b1418',
  theme_color: '#0b1418',
  categories: ['games'],
  icons: [
    { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
}

export const createPwaOptions = (getOutDir: () => string | undefined): Partial<VitePWAOptions> => ({
  registerType: 'prompt',
  injectRegister: false,
  manifest: pwaManifest,
  devOptions: { enabled: false },
  workbox: {
    importScripts: ['sw-vary.js'],
    globPatterns: [PRECACHE_GLOB],
    maximumFileSizeToCacheInBytes: MAX_PRECACHE_BYTES,
    cleanupOutdatedCaches: true,
    clientsClaim: true,
    skipWaiting: false,
    navigateFallback: 'index.html',
    manifestTransforms: [createPrecacheListTransform(getOutDir)],
  },
})

export const pwa = (): Plugin[] => {
  let outDir: string | undefined
  const tracker: Plugin = {
    name: 'noyau-volta:pwa-outdir',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
    },
  }
  return [tracker, ...(VitePWA(createPwaOptions(() => outDir)) as Plugin[])]
}