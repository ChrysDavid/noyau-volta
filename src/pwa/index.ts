import type { OfflineStatus, PwaService } from '@/contracts'

const LIST_FILE = 'precache-manifest.json'
const SW_FILE = 'sw.js'
const UPDATE_TIMEOUT_MS = 3000

interface WorkerLike {
  state?: string
  postMessage(message: unknown): void
  addEventListener(type: string, cb: () => void): void
}
export interface RegistrationLike {
  installing: WorkerLike | null
  waiting: WorkerLike | null
  active: WorkerLike | null
  addEventListener(type: string, cb: () => void): void
  update?(): Promise<unknown>
}
export interface ServiceWorkerContainerLike {
  controller: unknown
  ready: Promise<RegistrationLike>
  register(url: string, options?: { scope?: string }): Promise<RegistrationLike>
  addEventListener(type: string, cb: () => void): void
}
export interface CacheLike {
  keys(): Promise<ReadonlyArray<{ url: string }>>
}
export interface CacheStorageLike {
  keys(): Promise<string[]>
  open(name: string): Promise<CacheLike>
  match(request: string): Promise<{ json(): Promise<unknown> } | undefined>
}
export interface InstallPromptEvent {
  preventDefault(): void
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: string }>
}
export interface EventSourceLike {
  addEventListener(type: string, cb: (e: any) => void): void
}
export interface NavigatorLike {
  userAgent?: string
  platform?: string
  maxTouchPoints?: number
  standalone?: boolean
  serviceWorker?: ServiceWorkerContainerLike
}

export interface PwaDeps {
  /** Vrai en développement : aucun service worker n'existe, le service reste « unsupported ». */
  isDev?: boolean
  navigator?: NavigatorLike
  caches?: CacheStorageLike
  fetch?: (url: string, init?: { cache?: string }) => Promise<{ ok: boolean; json(): Promise<unknown> }>
  /** `window` : beforeinstallprompt, appinstalled, online. */
  events?: EventSourceLike
  /** URL de base du document (document.baseURI). */
  baseUrl?: string
  reload?: () => void
  isStandalone?: () => boolean
  /** Résout quand la page est chargée, pour ne pas concurrencer le démarrage du jeu. */
  whenLoaded?: () => Promise<void>
}

const g = globalThis as any

function defaultDeps(): Required<PwaDeps> {
  const doc = g.document
  return {
    isDev: !!(import.meta as any).env?.DEV,
    navigator: g.navigator ?? {},
    caches: g.caches,
    fetch: g.fetch ? (u, i) => g.fetch(u, i) : (undefined as never),
    events: typeof g.addEventListener === 'function' ? { addEventListener: (t, c) => g.addEventListener(t, c) } : (undefined as never),
    baseUrl: doc?.baseURI ?? g.location?.href ?? '',
    reload: () => g.location?.reload(),
    isStandalone: () => {
      try {
        return g.matchMedia?.('(display-mode: standalone)').matches === true || g.navigator?.standalone === true
      } catch {
        return false
      }
    },
    whenLoaded: () =>
      !doc || doc.readyState === 'complete' || typeof g.addEventListener !== 'function'
        ? Promise.resolve()
        : new Promise<void>((res) => g.addEventListener('load', () => res(), { once: true })),
  }
}

/** Retire `?__WB_REVISION__=…` et le fragment pour comparer les URL de précache. */
export function normalizeCacheUrl(url: string): string {
  try {
    const u = new URL(url)
    u.searchParams.delete('__WB_REVISION__')
    u.hash = ''
    return u.href
  } catch {
    return url
  }
}

export function isIos(nav: NavigatorLike): boolean {
  const ua = nav.userAgent ?? ''
  return /iPad|iPhone|iPod/.test(ua) || (nav.platform === 'MacIntel' && (nav.maxTouchPoints ?? 0) > 1)
}

export function createPwa(overrides: PwaDeps = {}): PwaService {
  const d = { ...defaultDeps(), ...overrides }
  const nav = d.navigator
  const sw = nav.serviceWorker
  const supported = !d.isDev && !!sw && !!d.caches && !!d.baseUrl

  let offline: OfflineStatus = supported ? 'installing' : 'unsupported'
  let canInstall = false
  let updateReady = false
  let registration: RegistrationLike | null = null
  let registrationFailed = false
  let deferred: InstallPromptEvent | null = null
  let inflight: Promise<OfflineStatus> | null = null
  const listeners = new Set<() => void>()

  const notify = () => {
    for (const cb of [...listeners]) {
      try {
        cb()
      } catch {
        // un abonné défaillant ne doit pas bloquer les autres
      }
    }
  }
  const setOffline = (s: OfflineStatus) => {
    if (s !== offline) {
      offline = s
      notify()
    }
    return s
  }
  const setUpdateReady = () => {
    if (!updateReady) {
      updateReady = true
      notify()
    }
  }

  const scopeUrl = () => new URL('./', d.baseUrl).href

  async function loadList(): Promise<string[] | null> {
    const url = new URL(LIST_FILE, d.baseUrl).href
    const parse = (v: unknown): string[] | null =>
      v && typeof v === 'object' && Array.isArray((v as any).urls) && (v as any).urls.every((u: unknown) => typeof u === 'string')
        ? ((v as any).urls as string[])
        : null
    // Le cache d'abord : c'est la liste de la version réellement installée.
    try {
      const hit = await d.caches.match(url)
      const list = hit ? parse(await hit.json()) : null
      if (list) return list
    } catch {
      // repli réseau
    }
    try {
      const res = await d.fetch(url, { cache: 'no-store' })
      if (res.ok) return parse(await res.json())
    } catch {
      // hors ligne et pas en cache
    }
    return null
  }

  async function cachedUrls(): Promise<Set<string>> {
    const out = new Set<string>()
    for (const name of await d.caches.keys()) {
      if (!name.includes('precache')) continue
      const cache = await d.caches.open(name)
      for (const req of await cache.keys()) out.add(normalizeCacheUrl(req.url))
    }
    return out
  }

  async function runVerify(): Promise<OfflineStatus> {
    if (!supported) return setOffline('unsupported')
    if (!registration) return setOffline(registrationFailed ? 'error' : 'installing')
    const pending = !registration.active || !!registration.installing
    try {
      const list = await loadList()
      if (!list || list.length === 0) return setOffline(pending ? 'installing' : 'error')
      const have = await cachedUrls()
      const scope = scopeUrl()
      const missing = list.filter((u) => !have.has(normalizeCacheUrl(new URL(u, scope).href)))
      if (missing.length === 0) return setOffline('ready')
      if (pending) return setOffline('installing')
      // Service worker actif mais cache incomplet : on demande une nouvelle installation.
      registration.update?.().catch(() => {})
      return setOffline('error')
    } catch {
      return setOffline(pending ? 'installing' : 'error')
    }
  }

  function verifyCache(): Promise<OfflineStatus> {
    inflight ??= runVerify().finally(() => {
      inflight = null
    })
    return inflight
  }

  function track(reg: RegistrationLike) {
    registration = reg
    if (reg.waiting && sw!.controller) setUpdateReady()
    const watch = (w: WorkerLike | null) => {
      if (!w) return
      w.addEventListener('statechange', () => {
        if (w.state === 'installed' && sw!.controller) setUpdateReady()
        if (w.state === 'activated') void verifyCache()
      })
    }
    watch(reg.installing)
    reg.addEventListener('updatefound', () => watch(reg.installing))
    if (reg.active) void verifyCache()
    sw!.ready.then(() => verifyCache()).catch(() => {})
    sw!.addEventListener('controllerchange', () => void verifyCache())
  }

  d.events?.addEventListener('beforeinstallprompt', (e: InstallPromptEvent) => {
    e.preventDefault()
    deferred = e
    if (!canInstall) {
      canInstall = true
      notify()
    }
  })
  d.events?.addEventListener('appinstalled', () => {
    deferred = null
    if (canInstall) {
      canInstall = false
      notify()
    }
  })
  d.events?.addEventListener('online', () => {
    if (supported) void verifyCache()
  })

  if (supported) {
    void (async () => {
      try {
        await d.whenLoaded()
        const reg = await sw!.register(new URL(SW_FILE, d.baseUrl).href, { scope: scopeUrl() })
        track(reg)
        await verifyCache()
      } catch {
        registrationFailed = true
        setOffline('error')
      }
    })()
  }

  return {
    get offline() {
      return offline
    },
    get canInstall() {
      return canInstall
    },
    get updateReady() {
      return updateReady
    },
    get needsManualInstall() {
      return isIos(nav) && !d.isStandalone()
    },
    subscribe(cb) {
      listeners.add(cb)
      return () => {
        listeners.delete(cb)
      }
    },
    async install() {
      const evt = deferred
      if (!evt) return false
      deferred = null
      if (canInstall) {
        canInstall = false
        notify()
      }
      try {
        await evt.prompt()
        const choice = await evt.userChoice
        return choice.outcome === 'accepted'
      } catch {
        return false
      }
    },
    async applyUpdate() {
      const waiting = registration?.waiting
      if (!supported || !waiting) {
        if (updateReady && !waiting) d.reload()
        return
      }
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, UPDATE_TIMEOUT_MS)
        sw!.addEventListener('controllerchange', () => {
          clearTimeout(timer)
          resolve()
        })
        waiting.postMessage({ type: 'SKIP_WAITING' })
      })
      d.reload()
    },
    verifyCache,
  }
}
