import { describe, expect, it, vi } from 'vitest'
import { createPwa, normalizeCacheUrl, type CacheStorageLike, type PwaDeps, type RegistrationLike, type ServiceWorkerContainerLike } from '@/pwa'

const BASE = 'https://exemple.test/jeu/index.html'
const SCOPE = 'https://exemple.test/jeu/'
const URLS = ['index.html', 'assets/app-abc.js', 'assets/app-abc.css', 'icons/icon-192.png', 'precache-manifest.json']

const flush = () => new Promise<void>((r) => setTimeout(r, 0))

class Emitter {
  handlers = new Map<string, Array<(e?: any) => void>>()
  addEventListener(type: string, cb: (e?: any) => void) {
    this.handlers.set(type, [...(this.handlers.get(type) ?? []), cb])
  }
  emit(type: string, e?: unknown) {
    for (const cb of this.handlers.get(type) ?? []) cb(e)
  }
}

class FakeWorker extends Emitter {
  state = 'installing'
  messages: unknown[] = []
  postMessage(m: unknown) {
    this.messages.push(m)
  }
}

class FakeRegistration extends Emitter implements RegistrationLike {
  installing: FakeWorker | null = null
  waiting: FakeWorker | null = null
  active: FakeWorker | null = null
  updates = 0
  async update() {
    this.updates++
  }
}

class FakeSw extends Emitter implements ServiceWorkerContainerLike {
  controller: unknown = null
  registered: Array<{ url: string; scope?: string }> = []
  constructor(public reg: FakeRegistration) {
    super()
  }
  ready = new Promise<RegistrationLike>(() => {})
  async register(url: string, options?: { scope?: string }) {
    this.registered.push({ url, scope: options?.scope })
    return this.reg
  }
}

class FakeCaches implements CacheStorageLike {
  stores = new Map<string, Map<string, unknown>>()
  files = new Map<string, unknown>()
  put(name: string, url: string, body?: unknown) {
    const s = this.stores.get(name) ?? new Map()
    s.set(url, body)
    this.stores.set(name, s)
    if (body !== undefined) this.files.set(url, body)
  }
  async keys() {
    return [...this.stores.keys()]
  }
  async open(name: string) {
    return { keys: async () => [...(this.stores.get(name)?.keys() ?? [])].map((url) => ({ url })) }
  }
  async match(url: string) {
    return this.files.has(url) ? { json: async () => this.files.get(url) } : undefined
  }
}

const PRECACHE = 'workbox-precache-v2-https://exemple.test/jeu/'
const fillCache = (c: FakeCaches, urls: string[], withManifest = true) => {
  for (const u of urls) c.put(PRECACHE, new URL(u, SCOPE).href + (u.endsWith('.html') ? '?__WB_REVISION__=1a2b' : ''))
  if (withManifest) c.put(PRECACHE, SCOPE + 'precache-manifest.json', { version: 1, urls: URLS })
}

function setup(over: PwaDeps = {}) {
  const reg = new FakeRegistration()
  const sw = new FakeSw(reg)
  const caches = new FakeCaches()
  const events = new Emitter()
  const reload = vi.fn()
  const deps: PwaDeps = {
    isDev: false,
    navigator: { userAgent: 'Mozilla/5.0 Chrome', serviceWorker: sw },
    caches,
    fetch: async () => ({ ok: false, json: async () => null }),
    events,
    baseUrl: BASE,
    reload,
    isStandalone: () => false,
    whenLoaded: async () => {},
    ...over,
  }
  return { reg, sw, caches, events, reload, pwa: createPwa(deps) }
}

describe('sans service worker', () => {
  it('en dev : unsupported, aucun enregistrement, aucune erreur', async () => {
    const { pwa, sw } = setup({ isDev: true })
    await flush()
    expect(pwa.offline).toBe('unsupported')
    expect(await pwa.verifyCache()).toBe('unsupported')
    expect(sw.registered).toHaveLength(0)
    await expect(pwa.applyUpdate()).resolves.toBeUndefined()
    await expect(pwa.install()).resolves.toBe(false)
  })
  it('navigateur sans service worker ou sans caches', async () => {
    expect(setup({ navigator: { userAgent: 'x' } }).pwa.offline).toBe('unsupported')
    expect(setup({ caches: undefined as never }).pwa.offline).toBe('unsupported')
  })
  it('createPwa() sans argument en environnement node ne lève rien', async () => {
    const pwa = createPwa()
    expect(pwa.offline).toBe('unsupported')
    expect(pwa.canInstall).toBe(false)
    expect(pwa.updateReady).toBe(false)
    await expect(pwa.verifyCache()).resolves.toBe('unsupported')
  })
})

describe('verifyCache', () => {
  it('enregistre sw.js avec la portée de l’application', async () => {
    const { sw } = setup()
    await flush()
    expect(sw.registered).toEqual([{ url: 'https://exemple.test/jeu/sw.js', scope: SCOPE }])
  })
  it('ready seulement si tout le précache est présent', async () => {
    const { pwa, reg, caches, events } = setup()
    reg.active = new FakeWorker()
    fillCache(caches, URLS.slice(0, 3)) // il manque icône et liste
    await flush()
    expect(await pwa.verifyCache()).toBe('error')
    expect(pwa.offline).toBe('error')
    expect(reg.updates).toBeGreaterThan(0)
    fillCache(caches, URLS)
    events.emit('online')
    await flush()
    expect(pwa.offline).toBe('ready')
  })
  it('compare vraiment le contenu : un seul fichier manquant suffit à refuser', async () => {
    const { pwa, reg, caches } = setup()
    reg.active = new FakeWorker()
    fillCache(caches, URLS.filter((u) => u !== 'assets/app-abc.css'))
    await flush()
    expect(await pwa.verifyCache()).toBe('error')
  })
  it('ignore ?__WB_REVISION__ et accepte un cache plus gros que la liste', async () => {
    const { pwa, reg, caches } = setup()
    reg.active = new FakeWorker()
    fillCache(caches, [...URLS, 'autre.js'])
    await flush()
    expect(await pwa.verifyCache()).toBe('ready')
    expect(normalizeCacheUrl(SCOPE + 'index.html?__WB_REVISION__=zz#x')).toBe(SCOPE + 'index.html')
  })
  it('installing tant que le service worker n’est pas actif', async () => {
    const { pwa, reg, caches } = setup()
    reg.installing = new FakeWorker()
    fillCache(caches, URLS.slice(0, 2))
    await flush()
    expect(await pwa.verifyCache()).toBe('installing')
    expect(pwa.offline).toBe('installing')
  })
  it('relancé après activation, avec notification des abonnés', async () => {
    const { pwa, reg, caches } = setup()
    const worker = new FakeWorker()
    reg.installing = worker
    await flush()
    expect(pwa.offline).toBe('installing')
    const cb = vi.fn()
    pwa.subscribe(cb)
    fillCache(caches, URLS)
    reg.installing = null
    reg.active = worker
    worker.state = 'activated'
    worker.emit('statechange')
    await flush()
    expect(pwa.offline).toBe('ready')
    expect(cb).toHaveBeenCalled()
  })
  it('liste lue sur le réseau si elle n’est pas encore en cache', async () => {
    const fetch = vi.fn(async () => ({ ok: true, json: async () => ({ version: 1, urls: URLS }) }))
    const { pwa, reg, caches } = setup({ fetch })
    reg.active = new FakeWorker()
    fillCache(caches, URLS, false)
    await flush()
    expect(await pwa.verifyCache()).toBe('ready')
    expect(fetch).toHaveBeenCalled()
  })
  it('liste introuvable ou invalide : jamais ready', async () => {
    const { pwa, reg, caches } = setup({ fetch: async () => ({ ok: true, json: async () => ({ urls: 'non' }) }) })
    reg.active = new FakeWorker()
    fillCache(caches, URLS, false)
    await flush()
    expect(await pwa.verifyCache()).toBe('error')
  })
  it('échec d’enregistrement : error, sans exception', async () => {
    const reg = new FakeRegistration()
    const sw = new FakeSw(reg)
    sw.register = async () => {
      throw new Error('SecurityError')
    }
    const { pwa } = setup({ navigator: { userAgent: 'x', serviceWorker: sw } })
    await flush()
    expect(pwa.offline).toBe('error')
    expect(await pwa.verifyCache()).toBe('error')
  })
  it('appels simultanés partagés', async () => {
    const { pwa, reg, caches } = setup()
    reg.active = new FakeWorker()
    fillCache(caches, URLS)
    await flush()
    const keys = vi.spyOn(caches, 'keys')
    await Promise.all([pwa.verifyCache(), pwa.verifyCache(), pwa.verifyCache()])
    expect(keys).toHaveBeenCalledTimes(1)
  })
})

describe('mise à jour', () => {
  it('updateReady quand une nouvelle version attend et que la page est contrôlée', async () => {
    const { pwa, reg, sw } = setup()
    sw.controller = {}
    reg.active = new FakeWorker()
    const next = new FakeWorker()
    reg.installing = next
    await flush()
    expect(pwa.updateReady).toBe(false)
    next.state = 'installed'
    reg.waiting = next
    reg.installing = null
    next.emit('statechange')
    expect(pwa.updateReady).toBe(true)
  })
  it('pas d’updateReady à la toute première installation', async () => {
    const { pwa, reg } = setup()
    const first = new FakeWorker()
    reg.installing = first
    await flush()
    first.state = 'installed'
    first.emit('statechange')
    expect(pwa.updateReady).toBe(false)
  })
  it('applyUpdate active la nouvelle version puis recharge', async () => {
    const { pwa, reg, sw, reload } = setup()
    sw.controller = {}
    reg.active = new FakeWorker()
    reg.waiting = new FakeWorker()
    await flush()
    expect(pwa.updateReady).toBe(true)
    const done = pwa.applyUpdate()
    await flush()
    expect(reg.waiting!.messages).toEqual([{ type: 'SKIP_WAITING' }])
    expect(reload).not.toHaveBeenCalled()
    sw.emit('controllerchange')
    await done
    expect(reload).toHaveBeenCalledTimes(1)
  })
  it('applyUpdate recharge quand même si controllerchange n’arrive pas', async () => {
    vi.useFakeTimers()
    try {
      const { pwa, reg, sw, reload } = setup()
      sw.controller = {}
      reg.active = new FakeWorker()
      reg.waiting = new FakeWorker()
      await vi.advanceTimersByTimeAsync(0)
      const done = pwa.applyUpdate()
      await vi.advanceTimersByTimeAsync(5000)
      await done
      expect(reload).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('installation', () => {
  const promptEvent = (outcome: string) => ({
    preventDefault: vi.fn(),
    prompt: vi.fn(async () => {}),
    userChoice: Promise.resolve({ outcome }),
  })
  it('beforeinstallprompt capturé puis install()', async () => {
    const { pwa, events } = setup()
    const cb = vi.fn()
    pwa.subscribe(cb)
    const e = promptEvent('accepted')
    events.emit('beforeinstallprompt', e)
    expect(e.preventDefault).toHaveBeenCalled()
    expect(pwa.canInstall).toBe(true)
    expect(cb).toHaveBeenCalled()
    expect(await pwa.install()).toBe(true)
    expect(e.prompt).toHaveBeenCalled()
    expect(pwa.canInstall).toBe(false)
    expect(await pwa.install()).toBe(false)
  })
  it('refus de l’utilisateur', async () => {
    const { pwa, events } = setup()
    events.emit('beforeinstallprompt', promptEvent('dismissed'))
    expect(await pwa.install()).toBe(false)
  })
  it('appinstalled retire l’offre', () => {
    const { pwa, events } = setup()
    events.emit('beforeinstallprompt', promptEvent('accepted'))
    events.emit('appinstalled')
    expect(pwa.canInstall).toBe(false)
  })
  it('désabonnement', () => {
    const { pwa, events } = setup()
    const cb = vi.fn()
    pwa.subscribe(cb)()
    events.emit('beforeinstallprompt', promptEvent('accepted'))
    expect(cb).not.toHaveBeenCalled()
  })
  it('iOS : installation manuelle', () => {
    const ios = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1'
    expect(setup({ navigator: { userAgent: ios } }).pwa.needsManualInstall).toBe(true)
    expect(setup({ navigator: { userAgent: 'x', platform: 'MacIntel', maxTouchPoints: 5 } }).pwa.needsManualInstall).toBe(true)
    expect(setup({ navigator: { userAgent: ios }, isStandalone: () => true }).pwa.needsManualInstall).toBe(false)
    expect(setup({ navigator: { userAgent: 'Windows Chrome', platform: 'Win32' } }).pwa.needsManualInstall).toBe(false)
    expect(setup({ navigator: { userAgent: 'Mac', platform: 'MacIntel', maxTouchPoints: 0 } }).pwa.needsManualInstall).toBe(false)
  })
  it('l’installation fonctionne aussi en dev (sans service worker)', async () => {
    const { pwa, events } = setup({ isDev: true })
    events.emit('beforeinstallprompt', promptEvent('accepted'))
    expect(pwa.canInstall).toBe(true)
    expect(pwa.offline).toBe('unsupported')
  })
})
