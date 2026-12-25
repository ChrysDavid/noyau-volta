import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  MAX_PRECACHE_BYTES,
  PRECACHE_GLOB,
  PRECACHE_LIST_FILE,
  createPrecacheListTransform,
  createPwaOptions,
  pwa,
  pwaManifest,
} from '@/pwa/plugin'

describe('manifeste', () => {
  it('champs requis', () => {
    expect(pwaManifest).toMatchObject({
      name: 'Noyau Volta',
      start_url: './',
      scope: './',
      display: 'fullscreen',
      display_override: ['fullscreen', 'standalone'],
      orientation: 'landscape',
      background_color: '#0b1418',
      theme_color: '#0b1418',
    })
  })
  it('icônes relatives, dont une maskable', () => {
    const srcs = pwaManifest.icons.map((i) => i.src)
    expect(srcs).toEqual(['icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png'])
    expect(pwaManifest.icons.find((i) => i.src.includes('maskable'))!.purpose).toBe('maskable')
    expect(pwaManifest.icons.every((i) => !i.src.startsWith('/'))).toBe(true)
  })
})

describe('options PWA', () => {
  const o = createPwaOptions(() => undefined)
  it('mise à jour sur demande et précache complet', () => {
    expect(o.registerType).toBe('prompt')
    expect(o.injectRegister).toBe(false)
    expect(o.workbox?.maximumFileSizeToCacheInBytes).toBe(15 * 1024 * 1024)
    expect(MAX_PRECACHE_BYTES).toBe(15 * 1024 * 1024)
    expect(o.workbox?.cleanupOutdatedCaches).toBe(true)
    expect(o.workbox?.skipWaiting).toBe(false)
    expect(o.workbox?.globPatterns).toEqual([PRECACHE_GLOB])
    for (const ext of ['js', 'css', 'html', 'woff2', 'png', 'webp', 'jpg', 'svg', 'glb', 'ktx2', 'bin', 'wasm', 'json'])
      expect(PRECACHE_GLOB).toContain(ext)
    expect(o.manifest).toBe(pwaManifest)
  })
  it('pwa() renvoie des plugins Vite utilisables', () => {
    const list = pwa()
    expect(Array.isArray(list)).toBe(true)
    expect(list.length).toBeGreaterThan(1)
    expect(list.some((p) => p.name === 'vite-plugin-pwa')).toBe(true)
  })
})

describe('liste du précache', () => {
  it('écrit la liste dans le build et l’ajoute au précache', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'nv-pwa-'))
    try {
      const t = createPrecacheListTransform(() => dir)
      const out = await t([
        { url: 'index.html', revision: 'a', size: 1 },
        { url: 'assets/b.js', revision: null, size: 2 },
        { url: PRECACHE_LIST_FILE, revision: 'vieux', size: 0 },
      ])
      const written = JSON.parse(readFileSync(join(dir, PRECACHE_LIST_FILE), 'utf8'))
      expect(written.urls).toEqual(['assets/b.js', 'index.html'])
      expect(out.manifest.map((e) => e.url)).toEqual(['index.html', 'assets/b.js', PRECACHE_LIST_FILE])
      expect(out.manifest.filter((e) => e.url === PRECACHE_LIST_FILE)).toHaveLength(1)
      expect(out.manifest.at(-1)!.revision).toMatch(/^[0-9a-f]{32}$/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
  it('sans dossier de sortie connu : n’écrit rien mais ne plante pas', async () => {
    const out = await createPrecacheListTransform(() => undefined)([{ url: 'index.html', revision: 'r', size: 1 }])
    expect(out.manifest).toHaveLength(2)
    expect(existsSync('undefined')).toBe(false)
  })
})
