import { Color, DirectionalLight, HemisphereLight, NoToneMapping, PCFShadowMap, RepeatWrapping, Scene, SRGBColorSpace, Vector3, WebGLRenderer, type Texture } from 'three'
import type { ArenaId, GameEvent, GameRenderer, GameState, PlayerId, Quality } from '@/contracts'
import ripples from '@/art/models/ripples.webp'
import { loadTexture } from './assets'
import { Champion } from './champion'
import { Core } from './core'
import { beats } from './cue'
import { digitAtlas } from './digits'
import { Director, type CueName, type Insets } from './director'
import { EchoRing } from './echo'
import { Effects } from './effects'
import { Gates } from './gates'
import { Gauge } from './gauge'
import { Hull } from './hull'
import { Lane } from './lane'
import { CHAMPION_X, HOOP_R, HOOP_Y, LANE, LAYER } from './layout'
import { Particles } from './particles'
import { Post } from './post'
import { AutoQuality, guessTier, PRESETS } from './quality'
import { Referee } from './referee'
import { createShared } from './shared'
import { Shield } from './shield'
import { Sky } from './sky'
import { REST, Slate } from './slate'
import { applyLook, disposeStage, loadStage, sunVector, type Stage } from './stage'
import { clamp, damp, lerp } from './util'
import { Water } from './water'

export interface ScreenPoint {
  /** Ce qu'on cherche : le champion de ce camp, ou le noyau par défaut. */
  of?: PlayerId
  x: number
  y: number
  /** Rayon apparent, en pixels CSS. */
  r: number
}

/** Ce que l'interface de ce projet utilise en plus du contrat. */
export interface ArenaRenderer extends GameRenderer {
  /** Vrai quand modèles et première arène sont affichables. */
  readonly ready: Promise<void>
  /** Place occupée par l'interface, en fraction d'écran. */
  setInsets(i: Insets): void
  setShake(on: boolean): void
  /** Position du noyau à l'écran (titre du menu), ou d'un champion (signal de parade). */
  coreOnScreen(out: ScreenPoint): ScreenPoint
  /** Affiche un état scénarisé (aide, introduction) à la place de celui du moteur. */
  setSource(s: StateSource | null): void
  readonly lost: boolean
  onLost(cb: (lost: boolean) => void): () => void
  readonly arena: ArenaId | null
}
export type { CueName }
export interface StateSource {
  /** Plan de caméra et présence de l'arbitre, pour l'introduction. Le rendu 2D peut les ignorer. */
  readonly cue?: CueName
  readonly referee?: boolean
  readonly prev: GameState
  readonly state: GameState
  advance(ms: number, emit: (e: GameEvent) => void): number
}

const lerpState = (a: GameState, b: GameState, t: number) => (a.round === b.round && Math.abs(a.core.position - b.core.position) < 0.5 ? lerp(a.core.position, b.core.position, t) : b.core.position)

export function createRenderer(canvas: HTMLCanvasElement): ArenaRenderer {
  const gl = new WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' })
  gl.toneMapping = NoToneMapping
  gl.outputColorSpace = SRGBColorSpace
  gl.autoClear = false
  gl.shadowMap.enabled = true
  gl.shadowMap.type = PCFShadowMap
  gl.info.autoReset = false

  const shared = createShared()
  const scene = new Scene()
  const post = new Post(gl, shared)
  const director = new Director()
  const quality = new AutoQuality(guessTier(gl.getContext() as WebGL2RenderingContext))
  const sky = new Sky(shared)
  const lane = new Lane(shared)
  const gates = new Gates(shared)
  const hull = new Hull(shared)
  let detail: Texture | null = null
  const core = new Core(shared)
  const digits = digitAtlas()
  const echo = new EchoRing(shared, digits)
  const particles = new Particles(shared)
  const champions = [new Champion(0, shared), new Champion(1, shared)] as const
  const gauges = [new Gauge(0, shared), new Gauge(1, shared)] as const
  const shields = [new Shield(0, shared), new Shield(1, shared)] as const
  const effects = new Effects(particles, director, champions)
  const referee = new Referee(shared)
  const sun = new DirectionalLight('#fff', 3)
  const hemi = new HemisphereLight('#fff', '#888', 0)
  sun.castShadow = true
  const sc = sun.shadow.camera
  sc.left = -9.5; sc.right = 9.5; sc.top = 5.2; sc.bottom = -5.2; sc.near = 1; sc.far = 40
  sun.shadow.bias = -0.0006
  sun.shadow.normalBias = 0.03
  sun.shadow.radius = 3
  scene.add(sky.mesh, lane.root, gates.mesh, core.root, core.loose, echo.mesh, particles.mesh, sun, sun.target, hemi)
  for (const x of [...champions, referee]) scene.add(x.root)
  for (const x of gauges) scene.add(x.mesh)
  for (const x of shields) scene.add(x.root)
  // Chaque couche a son passage ; les lumières comptent dans tous, sinon three recompile les matières
  for (const x of [echo.mesh, particles.mesh, core.loose, ...core.effects, ...gauges.map((g) => g.mesh)]) x.layers.set(LAYER.effect)
  for (const x of shields) x.root.traverse((o) => o.layers.set(LAYER.effect))
  for (const x of [sun, hemi, core.light]) x.layers.enableAll()

  let water: Water | null = null
  let stage: Stage | null = null
  let request = 0
  let size = { w: 16, h: 9, dpr: 1 }
  let calm = false
  let lost = false
  let source: StateSource | null = null
  let menu = 1
  let wantMenu = 1
  let curtain = 0
  let wantCurtain = 0
  let disposed = false
  let shownQuality = ''
  let crew: Promise<void> | null = null
  const lostCbs = new Set<(l: boolean) => void>()
  const at = new Vector3()
  const slate = new Slate()

  const load = (async () => {
    const [n] = await Promise.all([loadTexture(ripples, undefined, 8), core.load(), hull.load(), ...champions.map((c) => c.load())])
    n.wrapS = n.wrapT = RepeatWrapping
    if (disposed) return
    detail = n
    water = new Water(shared, n)
    hull.mesh.layers.enable(LAYER.mirror)
    scene.add(water.mesh, hull.mesh)
    configure()
  })()

  function configure() {
    const p = PRESETS[quality.tier]
    const ratio = Math.min(Math.min(size.dpr, p.dpr), p.maxH / size.h)
    const w = Math.max(Math.round(size.w * ratio), 2), h = Math.max(Math.round(size.h * ratio), 2)
    gl.setPixelRatio(1)
    gl.setSize(w, h, false)
    post.configure(w, h, p.part * quality.scale, p.bloom, p.sharp)
    water?.configure(w, h, p.mirror)
    const s = p.shadow > 0
    if (sun.castShadow !== s || sun.shadow.mapSize.x !== p.shadow) {
      sun.castShadow = s
      if (s) sun.shadow.mapSize.set(p.shadow, p.shadow)
      sun.shadow.map?.dispose()
      sun.shadow.map = null
    }
    particles.budget = p.particles * (calm ? 0.4 : 1)
    stage?.set.quality(p.foliage)
    shownQuality = quality.tier + (quality.scale < 1 ? ` ${Math.round(quality.scale * 100)} %` : '')
  }

  function dress(s: Stage) {
    const l = s.look
    applyLook(s, shared)
    scene.environment = s.env.texture
    scene.environmentIntensity = l.env
    sunVector(l.key.dir, sun.position)
    sun.position.multiplyScalar(18)
    // La lumière des acteurs vient du côté caméra quand le soleil est derrière eux
    sun.color.set(l.key.color)
    sun.intensity = l.key.power
    const rim = new Color(l.rim.color)
    champions.forEach((c) => c.setLight(rim, l.rim.power, 1))
    referee.setLight(rim, l.rim.power)
    lane.setLook(l.lane)
    hull.setLook(l.hull)
    water?.setLook(l.water, s.set.shore)
    effects.dust.set(l.dust)
    const u = post.final.uniforms
    u.uExposure!.value = l.exposure
    u.uSat!.value = l.saturation
    const c = new Color(l.lift)
    u.uLift!.value.set(c.r, c.g, c.b)
    u.uGain!.value.set(...l.gain)
  }

  const onEvent = (e: GameEvent) => {
    for (const c of champions) c.onEvent(e)
    for (const s of shields) s.onEvent(e)
    for (const g of gauges) g.onEvent(e)
    referee.onEvent(e)
    core.onEvent(e)
    lane.onEvent(e)
    hull.onEvent(e)
    gates.onEvent(e)
    echo.onEvent(e)
    effects.onEvent(e)
    if (e.type === 'push' || e.type === 'echo-fired') pulse(0.35 + e.power * 0.65)
    if (e.type === 'echo-reversed') pulse(1)
    if (e.type === 'round-over') pulse(1.4)
  }

  function pulse(k: number) {
    if (calm) return
    at.copy(core.root.position).project(director.camera)
    post.final.uniforms.uPulse!.value.set(at.x * 0.5 + 0.5, at.y * 0.5 + 0.5, k, 0)
  }

  /** Nouvelle partie, film ou retour à l'accueil : rien du match précédent ne reste à l'image. */
  function wipe() {
    for (const x of [...champions, ...gauges, ...shields, core, lane, hull, gates, echo, effects]) x.reset()
    referee.hide()
    if (director.reset()) menu = source ? 0 : wantMenu
    post.final.uniforms.uPulse!.value.z = 0
    post.reset()
  }

  const cbLost = (e: Event) => {
    e.preventDefault()
    lost = true
    lostCbs.forEach((cb) => cb(true))
  }
  const cbBack = () => {
    lost = false
    // three recrée programmes et tampons ; les cibles de rendu doivent repartir de zéro
    if (stage) {
      const id = stage.id
      disposeStage(stage)
      scene.remove(stage.root)
      stage = null
      void api.setArena(id)
    }
    post.reset(true)
    configure()
    lostCbs.forEach((cb) => cb(false))
  }
  canvas.addEventListener('webglcontextlost', cbLost)
  canvas.addEventListener('webglcontextrestored', cbBack)

  const api: ArenaRenderer = {
    ready: load,
    get lost() {
      return lost
    },
    get arena() {
      return stage?.id ?? null
    },
    onLost(cb) {
      lostCbs.add(cb)
      return () => lostCbs.delete(cb)
    },
    async setArena(id) {
      if (stage?.id === id) return
      const mine = ++request
      if (stage) wantCurtain = 1
      const t0 = performance.now()
      await load
      if (mine !== request || disposed || !detail) return
      const next = await loadStage(id, gl, shared, detail)
      if (mine !== request || disposed) return disposeStage(next)
      // Le rideau doit avoir fini de se fermer avant l'échange
      if (stage) await new Promise((r) => setTimeout(r, Math.max(0, 420 - (performance.now() - t0))))
      if (mine !== request || disposed) return disposeStage(next)
      const old = stage
      if (old) scene.remove(old.root)
      scene.add(next.root)
      stage = next
      dress(next)
      configure()
      if (old) disposeStage(old)
      await gl.compileAsync(scene, director.camera).catch(() => undefined)
      quality.restart()
      post.reset()
      wantCurtain = 0
      // L'arbitre arrive après la première image : elle ne retarde pas l'accueil
      crew ??= referee.load().then(() => gl.compileAsync(referee.root, director.camera, scene)).then(() => undefined, () => undefined)
    },
    setView(v) {
      wantMenu = v === 'menu' ? 1 : 0
      director.view(v)
      if (v === 'menu') slate.home()
    },
    setInsets: (i) => director.insets(i),
    setShake: (on) => void (director.shake = on ? 1 : 0),
    setSource: (s) => void (source = s),
    setQuality(q: Quality) {
      quality.set(q)
      configure()
    },
    setReducedMotion(on) {
      calm = on
      director.calm = on
      configure()
    },
    resize(w, h, dpr) {
      size = { w: Math.max(w, 1), h: Math.max(h, 1), dpr }
      director.size(size.w, size.h)
      configure()
    },
    coreOnScreen(out) {
      if (out.of === undefined) at.copy(core.root.position)
      else at.set((out.of ? 1 : -1) * CHAMPION_X, HOOP_Y, 0)
      const d = director.camera.position.distanceTo(at)
      at.project(director.camera)
      out.x = (at.x * 0.5 + 0.5) * size.w
      out.y = (0.5 - at.y * 0.5) * size.h
      out.r = ((out.of === undefined ? 0.78 : HOOP_R) / (d * Math.tan((director.camera.fov * Math.PI) / 360))) * (size.h / 2)
      return out
    },
    onEvent(e) {
      if (!source) onEvent(e)
    },
    render(prev, state, alpha, frameMs) {
      if (lost || disposed || !stage || !water) return
      if (quality.tick(frameMs)) configure()
      const dt = clamp(frameMs / 1000, 0, 0.05)
      const film = source
      if (slate.turn(film, state.tick)) wipe()
      if (film) {
        alpha = film.advance(frameMs, onEvent)
        prev = film.prev
        state = film.state
      } else if (slate.resting) prev = state = REST
      if (!state.paused || source) shared.uTime.value += dt
      const t = shared.uTime.value
      menu = damp(menu, source ? 0 : wantMenu, 4, dt)
      // Au menu, le noyau flotte plus haut et hésite entre les deux camps
      const sway = calm ? 0.12 : Math.sin(t * 0.42) * 0.19 + Math.sin(t * 0.97 + 1) * 0.07
      const pos = lerp(lerpState(prev, state, alpha), sway, menu)
      const vel = lerp(state.phase === 'playing' ? state.core.velocity : 0, 0, menu)
      const live = dt * (state.paused && !source ? 0 : 1)
      const warm = Math.max(state.players[0].power, state.players[1].power)
      core.lift = menu
      core.update(state, pos, vel, live, calm, warm)
      const x = pos * LANE
      for (let i = 0; i < 2; i++) {
        const p = state.players[i as 0 | 1]
        champions[i]!.update(p, x, live, calm, state.phase === 'playing' ? pos : 0, state.phase === 'playing' && state.echo?.target === i ? beats(state.echo.remainingMs) : -1)
        gauges[i]!.update(p, champions[i]!.anchor, live, clamp(620 / size.h, 0.92, 1.45), calm)
        if (film?.cue) gauges[i]!.mesh.visible = false
        shields[i]!.update(p, live)
      }
      referee.update(state, wantMenu === 1 && !film, film ? !!film.referee : null, director.half, director.camera, live, calm)
      echo.update(menu > 0.5 || state.phase !== 'playing' ? null : state.echo, core.root.position.x, core.root.position.y, live)
      lane.update(state, x, live)
      hull.update(state, live)
      gates.update(state, live)
      effects.update(state, x, live)
      particles.update()
      stage.set.update(t, live)
      const u = post.final.uniforms
      const pu = u.uPulse!.value
      pu.z = damp(pu.z, 0, 5, dt)
      pu.w += dt * 1.5
      curtain = damp(curtain, wantCurtain, wantCurtain ? 9 : 6, dt)
      if (curtain < 0.004) curtain = 0
      u.uCurtain!.value.x = curtain
      u.uTime!.value = t
      const won = state.phase === 'match-over' && wantMenu === 0 && !film ? state.matchWinner : null
      director.cue(film ? (film.cue ?? null) : won === null ? null : won ? 'winWater' : 'winEarth')
      director.update(dt, t, x)
      const cam = director.camera
      sky.update(cam)
      gl.info.reset()
      gl.setClearColor(0, 1)
      if (PRESETS[quality.tier].mirror > 0) water.reflect(gl, scene, cam)
      gl.setClearColor(0, 1)
      post.render(scene, cam, core.root.position)
      particles.flushed()
    },
    stats: () => ({ drawCalls: gl.info.render.calls, triangles: gl.info.render.triangles, geometries: gl.info.memory.geometries, textures: gl.info.memory.textures, quality: shownQuality }),
    dispose() {
      if (disposed) return
      disposed = true
      canvas.removeEventListener('webglcontextlost', cbLost)
      canvas.removeEventListener('webglcontextrestored', cbBack)
      if (stage) disposeStage(stage)
      stage = null
      for (const x of [...champions, referee, ...gauges, ...shields, core, lane, hull, gates, echo, particles, sky, post, water]) x?.dispose()
      digits.dispose()
      detail?.dispose()
      sun.dispose()
      gl.dispose()
    },
  }
  return api
}
