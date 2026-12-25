import type { ArenaId, GameEvent, GameState, Quality } from '@/contracts'
import type { ArenaRenderer, CueName, StateSource } from '@/render'
import { beats } from '@/render/cue'
import { CHAMPION_X, HOOP_R, HOOP_Y, LANE, TEAM } from '@/render/layout'
import { Margins } from '@/render/margins'
import { REST, Slate } from '@/render/slate'
import { clamp, damp, lerp, smooth, Spring } from '@/render/util'
import { Boat, HULL } from './boat'
import type { Champion, Hide } from './champion'
import { Core, CORE_B } from './core'
import { Echo } from './echo'
import { Elephant } from './elephant'
import { Gauge } from './gauge'
import { Hippo } from './hippo'
import { hides, judge } from './look'
import { dice, fade, fill, gouge, KAOLIN, line, NIGHT, type G } from './paint'
import { accelerated, AutoQuality, density } from './quality'
import { Referee } from './referee'
import { discard, paint, SCENERY, SLACK, type Backdrop, type Layer } from './scenery'
import { sheet, sheets, toss } from './scenery/kit'
import { Shield } from './shield'
import { Sparks } from './sparks'
import { backdrop, blend, cueShot, glide, matchShot, menuShot, type Area, type Insets, type Shot } from './view'
import { Waves } from './waves'

const FONT = "Anybody, 'Arial Black', Impact, sans-serif"
const STAND = CHAMPION_X * 100
/** Hauteur de la jauge au-dessus du pont. */
const GAUGE_Y = -352

interface Stamp {
  c: HTMLCanvasElement
  g: G
  /** Origine du dessin dans l'image. */
  x: number
  y: number
  key: string
}
/** Étendue d'un champion, toutes attitudes comprises (centimètres, tourné vers +x). */
const REACH = { back: 262, front: 392, up: 468, down: 46 }

const lerpState = (a: GameState, b: GameState, t: number) => (a.round === b.round && Math.abs(a.core.position - b.core.position) < 0.5 ? lerp(a.core.position, b.core.position, t) : b.core.position)

/**
 * Rendu Canvas 2D : théâtre de papier découpé et gravé. Mêmes règles et mêmes repères que la 3D, sans WebGL.
 * Le décor est peint une fois hors écran ; seuls la pirogue, les champions, le noyau et les effets sont redessinés.
 */
export function createRenderer2D(canvas: HTMLCanvasElement): ArenaRenderer {
  const g = canvas.getContext('2d', { alpha: false }) as G | null
  if (!g) throw new Error('Canvas 2D indisponible')
  const gpu = accelerated()
  const quality = new AutoQuality(!gpu && (navigator.hardwareConcurrency || 4) <= 2 ? 1 : 2, () => (gpu ? [0.75, 0.55] : []))

  const champions: readonly [Champion, Champion] = [new Elephant(), new Hippo()]
  const gauges = [new Gauge(0), new Gauge(1)] as const
  const shields = [new Shield(0), new Shield(1)] as const
  const boat = new Boat(), core = new Core(), echo = new Echo(), sparks = new Sparks(), waves = new Waves(), referee = new Referee()

  let size = { w: 1, h: 1, dpr: 1 }
  let ratio = 1
  const margins = new Margins(), insets: Insets = margins.now
  let match: Shot = matchShot(1, 1, insets), home: Shot = menuShot(1, 1, insets), shot: Shot = home
  let W = 1, H = 1

  let arena: ArenaId | null = null
  let wanted: ArenaId | null = null
  let set: Backdrop | null = null
  /** Décor fondu en une image, pour les niveaux sans parallaxe. */
  let flat: HTMLCanvasElement | null = null
  let area: Area | null = null
  let job: { id: ArenaId; done: Promise<void> } | null = null
  let request = 0
  let repaint = 0
  let coats: readonly [Hide, Hide] = hides('vonkoro')
  let robe: Hide = judge('vonkoro')
  let reveal = 1

  let menu = 1, wantMenu = 1
  /** Plan de mise en scène en cours, sa part dans le cadrage, et l'image d'avant. */
  let cue: CueName | null = null, cueMix = 0, film: Shot = home, last: Shot = home
  let calm = false, shakeOn = true
  let source: StateSource | null = null
  let lost = false, disposed = false
  let time = 0, pos = 0, follow = 0, fountain = 0
  let ghost: { id: 0 | 1; age: number } | null = null
  const roll = new Spring(0, 60, 5), heave = new Spring(0, 90, 7)
  /** Images de travail recopiées à l'échelle 1 : coque, puis champions redessinés chacun leur tour. */
  const stamps: { hull: Stamp | null; actors: [Stamp | null, Stamp | null] } = { hull: null, actors: [null, null] }
  let beat = 0
  const slate = new Slate()
  const lostCbs = new Set<(l: boolean) => void>()
  const motes = Array.from({ length: 24 }, (_, i) => {
    const r = dice(i * 71 + 5)
    return { x: r(), y: r(), v: r.in(0.4, 1), p: r.in(0, 6), s: r.in(0.6, 1.3) }
  })

  // ───────────── Taille et décor ─────────────
  function measure() {
    const d = density(size.w, size.h, size.dpr, gpu, quality.scale)
    ratio = d.ratio
    W = Math.max(Math.round(size.w * ratio), 2)
    H = Math.max(Math.round(size.h * ratio), 2)
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W
      canvas.height = H
    }
    canvas.style.imageRendering = d.crisp ? 'pixelated' : ''
    // Lisible par les bancs de mesure et l'inspecteur, sans interface
    canvas.dataset.rendu = `2D ${quality.label}, ${gpu ? 'carte graphique' : 'processeur'}`
    frameShots()
  }
  function frameShots() {
    match = matchShot(W, H, insets)
    home = menuShot(W, H, insets)
    shot = blend(match, home, menu)
  }

  async function dress(id: ArenaId): Promise<void> {
    const mine = ++request
    if (size.w <= 1) return
    const a = backdrop(W, H), next = await paint(SCENERY[id], a, () => mine === request && !disposed)
    if (!next) return
    if (mine !== request || disposed) return discard(next)
    const changed = arena !== id
    discard(set)
    set = next
    area = a
    arena = id
    coats = hides(id)
    robe = judge(id)
    merge()
    float()
    if (changed) {
      reveal = calm ? 1 : 0
      sparks.clear()
    }
    quality.restart()
  }
  /** Fond et plan proche fondus : une seule copie par image au lieu de deux. */
  function merge() {
    if (flat) toss(flat)
    flat = null
    if (quality.budget.parallax || !set) return
    flat = sheet(set.back.canvas.width, set.back.canvas.height)
    const f = flat.getContext('2d', { alpha: false }) as G
    f.drawImage(set.back.canvas, 0, 0)
    f.drawImage(set.near.canvas, set.near.x - set.back.x, set.near.y - set.back.y)
  }
  function float() {
    if (arena && area) waves.bake(SCENERY[arena], area, quality.budget.waves)
  }
  /** Nouvelle taille : l'ancien décor reste à l'écran, étiré, le temps de repeindre. Sert aussi l'arène demandée avant la première taille. */
  function later() {
    clearTimeout(repaint)
    const id = arena ?? wanted
    if (!id || job || size.w <= 1 || (arena && area && area.w === W && area.h === H)) return
    repaint = window.setTimeout(() => void dress(id), arena ? 140 : 0)
  }

  // ───────────── Événements ─────────────
  function onEvent(e: GameEvent) {
    for (const c of champions) c.onEvent(e)
    for (const s of shields) s.onEvent(e)
    for (const x of gauges) x.onEvent(e)
    referee.onEvent(e)
    boat.onEvent(e)
    echo.onEvent(e)
    const cx = pos * LANE * 100, cy = -142
    const rock = (dir: number, k: number) => {
      if (calm || !shakeOn) return
      roll.kick(dir * k * 0.075)
      heave.kick(k * 60)
    }
    switch (e.type) {
      case 'push': {
        const dir = e.player ? -1 : 1, [mx, my] = champions[e.player].muzzle(), x = -dir * STAND + dir * mx, p = 0.3 + e.power * 0.7
        core.hit(dir, p)
        rock(dir, p)
        if (e.player) sparks.burst('drop', [2, 3, 3], Math.round(8 + 20 * p), x, my, dir, 420 + 420 * p, 10)
        else sparks.burst('chip', [0, 0, 1], Math.round(8 + 18 * p), x, my, dir, 380 + 420 * p, 11)
        sparks.burst('chip', [7, 4], Math.round(5 * p), -dir * (STAND - 90), 0, -dir, 200, 8)
        break
      }
      case 'echo-fired': {
        const id = e.dir > 0 ? 0 : 1
        core.hit(e.dir, 0.4 + e.power * 0.6)
        rock(e.dir, 0.4 + e.power * 0.5)
        sparks.burst(id ? 'drop' : 'chip', id ? [2, 3, 4] : [0, 1, 4], 22, cx, cy, e.dir, 560, 10)
        ghost = { id, age: 0 }
        break
      }
      case 'echo-reversed':
        rock(e.dir, 0.8)
        sparks.burst(e.player ? 'drop' : 'chip', e.player ? [3, 3, 4] : [1, 1, 4], 26, (e.player ? 1 : -1) * (STAND - 170), -150, e.player ? -1 : 1, 480, 11)
        break
      case 'echo-dissipated':
        sparks.burst('chip', [4, 4, 1], 18, cx, cy, 0, 420, 9)
        break
      case 'overload':
        rock(e.player ? 1 : -1, 0.7)
        sparks.burst('puff', [7, 4, e.player ? 2 : 0], 20, (e.player ? 1 : -1) * (STAND - 60), -190, 0, 300, 15)
        break
      case 'round-over':
        rock(e.winner === 0 ? 1 : -1, 1.2)
        if (e.winner !== null) sparks.burst(e.winner ? 'drop' : 'chip', e.winner ? [2, 3, 4] : [0, 1, 4], 40, cx, cy, 0, 760, 13)
        break
    }
  }

  const api: ArenaRenderer = {
    ready: Promise.resolve(),
    get lost() {
      return lost
    },
    get arena() {
      return arena
    },
    onLost(cb) {
      lostCbs.add(cb)
      return () => lostCbs.delete(cb)
    },
    setArena(id) {
      if (disposed) return Promise.resolve()
      wanted = id
      if (job?.id === id) return job.done
      if (!job && arena === id) return Promise.resolve()
      clearTimeout(repaint)
      const mine: { id: ArenaId; done: Promise<void> } = { id, done: Promise.resolve() }
      job = mine
      mine.done = dress(id).finally(() => {
        if (job !== mine) return
        job = null
        // La taille a pu changer pendant la peinture
        later()
      })
      return mine.done
    },
    setView(v) {
      wantMenu = v === 'menu' ? 1 : 0
      if (v === 'menu') slate.home()
    },
    setInsets(i) {
      margins.set(i)
    },
    setShake: (on) => void (shakeOn = on),
    setSource: (s) => void (source = s),
    setQuality(q: Quality) {
      quality.set(q)
      configure()
    },
    setReducedMotion(on) {
      calm = sparks.calm = on
    },
    resize(w, h, dpr) {
      size = { w: Math.max(w, 1), h: Math.max(h, 1), dpr: dpr || 1 }
      margins.jump()
      measure()
      quality.restart()
      later()
    },
    coreOnScreen(out) {
      if (out.of !== undefined) {
        out.x = (shot.cx + (out.of ? 1 : -1) * CHAMPION_X * shot.s) / ratio
        out.y = (shot.deck - HOOP_Y * shot.s) / ratio
        out.r = (HOOP_R * shot.s) / ratio
        return out
      }
      out.x = (shot.cx + pos * LANE * shot.s) / ratio
      out.y = shot.core / ratio
      out.r = (0.78 * shot.s) / ratio
      return out
    },
    onEvent(e) {
      if (!source) onEvent(e)
    },
    render(prev, state, alpha, frameMs) {
      if (lost || disposed) return
      if (quality.tick(frameMs)) configure()
      const dt = clamp(frameMs / 1000, 0, 0.05)
      if (slate.turn(source, state.tick)) wipe()
      if (margins.step(dt, calm)) frameShots()
      if (source) {
        alpha = source.advance(frameMs, onEvent)
        prev = source.prev
        state = source.state
      } else if (slate.resting) prev = state = REST
      const live = state.paused && !source ? 0 : dt
      time += live
      menu = damp(menu, source ? 0 : wantMenu, 4, dt)
      if (Math.abs(menu - wantMenu) < 0.001 && !source) menu = wantMenu
      reveal = Math.min(1, reveal + dt * 1.5)
      // Au menu, le noyau hésite entre les deux camps
      const sway = calm ? 0.12 : Math.sin(time * 0.42) * 0.19 + Math.sin(time * 0.97 + 1) * 0.07
      pos = lerp(lerpState(prev, state, alpha), sway, menu)
      const vel = lerp(state.phase === 'playing' ? state.core.velocity : 0, 0, menu)
      frameCue(source ? (source.cue ?? null) : state.phase === 'match-over' && !wantMenu && state.matchWinner !== null ? (state.matchWinner ? 'winWater' : 'winEarth') : null, dt)
      update(state, vel, live)
      draw(state)
    },
    stats: () => ({ drawCalls: 0, triangles: 0, geometries: sparks.count, textures: sheets(), quality: `2D ${quality.label}` }),
    dispose() {
      disposed = true
      request++
      clearTimeout(repaint)
      discard(set)
      set = null
      if (flat) toss(flat)
      flat = null
      waves.dispose()
      unstamp()
      sparks.clear()
      lostCbs.clear()
      canvas.removeEventListener('contextlost', onLost)
      canvas.removeEventListener('contextrestored', onBack)
    },
  }

  /** Nouvelle partie, film ou retour à l'accueil : rien du match précédent ne reste à l'image. */
  function wipe() {
    for (const x of [...champions, ...gauges, ...shields, boat, core, echo, referee]) x.reset()
    sparks.clear()
    roll.set(0)
    heave.set(0)
    follow = fountain = 0
    ghost = null
    margins.jump()
    if (cueMix > 0.02) menu = source ? 0 : wantMenu
    cue = null
    cueMix = 0
    // Les deux champions sont redessinés tout de suite, pas un sur deux
    for (const s of stamps.actors) if (s) s.key = ''
  }

  function configure() {
    sparks.budget = quality.budget.sparks
    if (!quality.budget.stamps) unstamp()
    const before = W
    measure()
    merge()
    if (W === before) float()
    else later()
  }

  // Contexte 2D perdu (mémoire graphique reprise) : le navigateur le rend de lui-même, le décor est à repeindre
  const onLost = () => {
    lost = true
    lostCbs.forEach((cb) => cb(true))
  }
  const onBack = () => {
    lost = false
    lostCbs.forEach((cb) => cb(false))
    if (arena) void dress(arena)
  }
  canvas.addEventListener('contextlost', onLost)
  canvas.addEventListener('contextrestored', onBack)

  /** Cadrage de l'image : jeu ou menu, puis le plan demandé par la mise en scène. Mouvement réduit : on coupe, sans travelling. */
  function frameCue(name: CueName | null, dt: number) {
    cue = name
    const base = blend(match, home, smooth(0, 1, menu)), win = name === 'winEarth' || name === 'winWater'
    if (name) {
      const goal = cueShot(name, W, H, insets)
      film = calm || cueMix < 0.02 ? goal : glide(film, goal, 1 - Math.exp(-4.6 * dt))
    }
    cueMix = calm ? (name ? 1 : 0) : damp(cueMix, name ? 1 : 0, win ? 2.6 : 4.5, dt)
    if (Math.abs(cueMix - (name ? 1 : 0)) < 0.003) cueMix = name ? 1 : 0
    last = shot
    shot = cueMix ? blend(base, film, cueMix) : base
  }

  // ───────────── Animation ─────────────
  function update(state: GameState, vel: number, dt: number) {
    const cx = pos * LANE * 100, cy = ((shot.core - shot.deck) / shot.s) * 100
    for (const i of [0, 1] as const) {
      const p = state.players[i], side = i ? -1 : 1
      champions[i].update(p, { lookX: side * cx + STAND - 40, lookY: cy + 205 }, dt, calm, state.phase === 'playing' && state.echo?.target === i ? beats(state.echo.remainingMs) : -1)
      gauges[i].update(p, dt)
      shields[i].update(p, dt)
      // Fête : pétales côté Terre, jets d'eau côté Eau
      if (champions[i].mood === 'victory' && dt) {
        fountain += dt * (calm ? 10 : 46)
        const [mx, my] = champions[i].muzzle()
        while (fountain > 1) {
          fountain--
          sparks.burst(i ? 'drop' : 'petal', i ? [3, 2, 4] : [5, 1, 6], 1, side * (mx - STAND), my, side * 0.12, i ? 820 : 640, i ? 10 : 11)
        }
      }
    }
    core.update(vel, dt, calm)
    echo.update(menu > 0.5 || state.phase !== 'playing' ? null : state.echo, dt)
    boat.update(state, pos * LANE, dt, calm)
    referee.update(state, wantMenu === 1 && !source, source ? !!source.referee : null, dt, calm)
    waves.update(dt, calm)
    sparks.update(dt)
    roll.step(0, dt)
    heave.step(0, dt)
    follow = damp(follow, calm ? 0 : pos, 3, dt)
    if (ghost && (ghost.age += dt) > 0.5) ghost = null
  }

  // ───────────── Dessin ─────────────
  function layer(l: Layer | { canvas: HTMLCanvasElement; x: number; y: number }, dx: number, dy: number) {
    // Copie à l'échelle 1 et à une position entière : la seule qui ne coûte presque rien au processeur
    if (area && area.w === W && area.h === H) {
      const x = Math.round(l.x + dx), y = Math.round(l.y + dy)
      const sx = Math.max(-x, 0), sy = Math.max(-y, 0), sw = Math.min(l.canvas.width - sx, W - Math.max(x, 0)), sh = Math.min(l.canvas.height - sy, H - Math.max(y, 0))
      if (sw > 0 && sh > 0) g!.drawImage(l.canvas, sx, sy, sw, sh, Math.max(x, 0), Math.max(y, 0), sw, sh)
    } else if (area) {
      const k = Math.max(W / area.w, H / area.h)
      g!.imageSmoothingEnabled = gpu
      g!.drawImage(l.canvas, W / 2 + (l.x - area.w / 2) * k, l.y * k, l.canvas.width * k, l.canvas.height * k)
      g!.imageSmoothingEnabled = true
    }
  }

  function draw(state: GameState) {
    const c = g!, k = SCENERY[arena ?? 'vonkoro'], b = quality.budget, s = shot.s, cm = s / 100
    const u = area?.u ?? 1, down = Math.round(shot.deck - (area?.deck ?? shot.deck))
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.globalAlpha = 1
    c.lineJoin = 'round'
    c.lineCap = 'round'
    if (set) {
      const rise = Math.round((1 - reveal) ** 3 * 34 * u)
      const bx = -follow * 1.3 * u, by = clamp(down * 0.25, -SLACK * u, SLACK * u)
      if (down > 2 * u && area) {
        // Plan qui monte vers l'arbitre : la pirogue descend et découvre l'eau sous la berge
        c.fillStyle = k.waves[0]!
        c.fillRect(0, area.deck, W, H - area.deck)
      }
      if (flat) layer({ canvas: flat, x: set.back.x, y: set.back.y }, bx, by)
      else {
        layer(set.back, bx, by)
        layer(set.near, -follow * 3 * u, down * 0.6 + rise)
      }
    } else {
      c.fillStyle = k.sky
      c.fillRect(0, 0, W, H)
    }
    drift(c, k, u)
    waves.draw(c, false, down, W, H)
    const rim = k.rim
    if (!referee.inFront) referee.draw(c, robe, shot, W, H, b.detail, rim)

    // Plateau : tout est tracé en centimètres, pieds à l'origine
    const bob = calm ? 0 : Math.sin(time * 0.9) * 2.4 + heave.x * 0.5
    // Pendant un changement de cadrage l'échelle varie à chaque image : rien à garder
    const keep = b.stamps && !(source && cue) && shot.s === last.s && shot.cx === last.cx && shot.deck === last.deck
    const ox = Math.round(shot.cx), oy = Math.round(shot.deck + bob * cm)
    if (keep) {
      const h = keepHull(k, cm)
      c.drawImage(h.c, 0, oy - h.y)
    }
    c.save()
    if (keep) c.translate(ox, oy)
    else {
      c.translate(shot.cx, shot.deck + bob * cm)
      c.rotate(roll.x + (calm ? 0 : Math.sin(time * 0.63) * 0.0022))
    }
    c.scale(cm, cm)
    if (!keep) boat.hull(c, k, b.detail)
    boat.lane(c, state, pos * LANE, b.detail)
    boat.gates(c, state)
    if (ghost && b.contour) replay(c, ghost.id, ghost.age / 0.5)
    if (!keep) for (const i of [0, 1] as const) {
      c.save()
      c.translate(i ? STAND : -STAND, 0)
      if (i) c.scale(-1, 1)
      actor(c, i, b.contour, b.detail)
      c.restore()
    }
    c.restore()
    if (keep) {
      beat ^= 1
      for (const i of [0, 1] as const) {
        const a = keepActor(i, cm, b.contour, b.detail)
        c.drawImage(a.c, Math.round(ox + (i ? STAND : -STAND) * cm) - a.x, oy - a.y)
      }
    }

    // Noyau, écho et jauges restent droits et stables, pour être lus d'un coup d'œil
    const cx = shot.cx + pos * LANE * s, hover = calm ? 0 : Math.sin(time * 1.7) * 3
    c.save()
    c.translate(cx, shot.core)
    c.scale(cm, cm)
    const fall = ((shot.deck - shot.core) / s) * 100 - 30
    if (menu < 0.6) {
      const plumb = new Path2D()
      plumb.moveTo(0, CORE_B + 30)
      plumb.lineTo(0, fall)
      c.setLineDash([9, 13])
      line(c, plumb, fade('#fff3cf', 0.9 * (1 - menu)), 5)
      c.setLineDash([])
    }
    c.translate(0, hover)
    core.draw(c, b.detail)
    echo.draw(c, document.documentElement.lang.startsWith('en') ? '.' : ',', FONT, (30 * ratio) / cm, b.detail)
    c.restore()
    c.save()
    c.translate(shot.cx, shot.deck)
    c.scale(cm, cm)
    for (const i of [0, 1] as const) {
      c.save()
      if (i) c.scale(-1, 1)
      c.translate(-STAND + 172, 6)
      shields[i].draw(c)
      c.restore()
    }
    sparks.draw(c)
    // Pas de jauge pendant l'introduction : ce sont des images, pas une commande
    if (!(source && cue)) {
      const big = Math.max(clamp((620 * ratio) / H, 0.92, 1.45), Math.min((116 * ratio) / (2.44 * s), 2))
      // L'interface écrit « Écho prêt » à 31 % de la hauteur : la jauge se range juste au-dessus
      const foot = shot.deck + (GAUGE_Y + 27 * big) * cm, line31 = H * 0.31
      const lift = foot > line31 && foot - 92 * big * cm < line31 + Math.min(W, H) * 0.06 ? (foot - line31) / cm : 0
      for (const i of [0, 1] as const) {
        c.save()
        c.translate((i ? 1 : -1) * Math.min(STAND * 0.985, ((W / 2) / cm) - 138 * big), GAUGE_Y - lift)
        gauges[i].draw(c, big, calm)
        c.restore()
      }
    }
    c.restore()

    waves.draw(c, true, down, W, H)
    if (referee.inFront) referee.draw(c, robe, shot, W, H, b.detail, rim)
    if (set && b.fore) layer(set.fore, follow * 2.4 * u, down * 1.2)
  }

  function fresh(old: Stamp | null, w: number, h: number, x: number, y: number, key: string): Stamp {
    if (old && old.c.width === w && old.c.height === h) {
      old.g.setTransform(1, 0, 0, 1, 0, 0)
      old.g.clearRect(0, 0, w, h)
      old.key = key
      old.x = x
      old.y = y
      return old
    }
    if (old) toss(old.c)
    const c = sheet(w, h), s = c.getContext('2d') as G
    return { c, g: s, x, y, key }
  }
  function keepHull(k: (typeof SCENERY)[ArenaId], cm: number): Stamp {
    const key = `${arena} ${cm} ${W} ${shot.cx} ${quality.tier}`
    if (stamps.hull?.key === key) return stamps.hull
    const y = Math.ceil(-HULL.top * cm), s = (stamps.hull = fresh(stamps.hull, W, y + Math.ceil(HULL.bottom * cm), 0, y, key))
    s.g.lineJoin = s.g.lineCap = 'round'
    s.g.setTransform(cm, 0, 0, cm, Math.round(shot.cx), y)
    boat.hull(s.g, k, quality.budget.detail)
    return s
  }
  /** Une image sur deux pour chacun, sauf si son image n'est plus à la bonne échelle. */
  function keepActor(i: 0 | 1, cm: number, contour: boolean, detail: boolean): Stamp {
    const key = `${arena} ${cm} ${quality.tier}`, old = stamps.actors[i]
    if (old?.key === key && beat !== i) return old
    const back = Math.ceil((i ? REACH.front : REACH.back) * cm), wide = back + Math.ceil((i ? REACH.back : REACH.front) * cm), up = Math.ceil(REACH.up * cm)
    const s = (stamps.actors[i] = fresh(old, wide, up + Math.ceil(REACH.down * cm), back, up, key))
    s.g.lineJoin = s.g.lineCap = 'round'
    s.g.setTransform(i ? -cm : cm, 0, 0, cm, back, up)
    actor(s.g, i, contour, detail)
    return s
  }
  function unstamp() {
    for (const s of [stamps.hull, ...stamps.actors]) if (s) toss(s.c)
    stamps.hull = null
    stamps.actors = [null, null]
  }

  /** Un champion, avec son contour décalé : l'image « en retard » de l'écho, qui grandit avec la charge. */
  function actor(c: G, i: 0 | 1, contour: boolean, detail: boolean) {
    const a = champions[i], hot = Math.max(a.charge, a.weight.win * 0.6)
    const shade = new Path2D()
    shade.ellipse(8, 5, 152, 17, 0, 0, Math.PI * 2)
    fill(c, shade, fade(NIGHT, 0.42))
    if (contour && hot > 0.03) {
      c.save()
      c.translate(-5 - hot * 13, -3 - hot * 5)
      if (a.armed) a.trace(c, (p) => line(c, p, KAOLIN, 40))
      a.trace(c, (p) => line(c, p, TEAM[i], 10 + hot * 16))
      c.restore()
    }
    const rim = SCENERY[arena ?? 'vonkoro'].rim
    if (rim) a.trace(c, (p) => line(c, p, rim, 13))
    if (a.flash > 0.12) a.trace(c, (p) => line(c, p, '#fffbe8', 22 * a.flash))
    if (contour && a.weight.feint > 0.05) {
      // Feinte : une silhouette vide part sans le corps
      c.save()
      c.translate(74, 0)
      c.globalAlpha = 0.9
      c.setLineDash([16, 14])
      a.trace(c, (p) => line(c, p, KAOLIN, 5))
      c.setLineDash([])
      c.restore()
    }
    a.draw(c, coats[i], detail)
  }
  /** Le fantôme rejoue la charge au moment où l'écho frappe. */
  function replay(c: G, i: 0 | 1, t: number) {
    c.save()
    c.translate(i ? STAND : -STAND, 0)
    if (i) c.scale(-1, 1)
    c.translate(lerp(30, 230, 1 - (1 - t) ** 3), 0)
    c.globalAlpha = (1 - t) * 0.75
    champions[i].trace(c, (p) => fill(c, p, TEAM[i]))
    c.globalAlpha = 1 - t
    champions[i].trace(c, (p) => line(c, p, KAOLIN, 3))
    c.restore()
  }
  /** Graines, embruns ou lucioles qui flottent devant le décor. */
  function drift(c: G, k: (typeof SCENERY)[ArenaId], u: number) {
    if (calm || !quality.budget.detail) return
    const p = new Path2D(), top = shot.deck - 62 * u, tall = 62 * u
    for (const m of motes.slice(0, k.motes.count)) {
      const x = (((m.x + time * 0.012 * m.v) % 1) + 1) % 1, y = (((m.y - time * 0.02 * k.motes.rise * m.v) % 1) + 1) % 1
      const l = u * 0.75 * m.s, a = Math.sin(time * 0.9 + m.p) * 0.9, px = x * W, py = top + y * tall + Math.sin(time * 0.7 + m.p) * u * 1.4
      gouge(p, px - Math.cos(a) * l, py - Math.sin(a) * l, px + Math.cos(a) * l, py + Math.sin(a) * l, u * 0.26)
    }
    fill(c, p, k.motes.color)
  }

  measure()
  return api
}
