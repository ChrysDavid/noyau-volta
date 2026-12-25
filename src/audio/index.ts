import type { ArenaId, AudioEngine, GameEvent, GameState, PlayerId } from '@/contracts'

/** Nombre maximal de voix ponctuelles simultanées. */
export const MAX_VOICES = 32

export interface AudioDeps {
  /** Fabrique du contexte ; appelée uniquement dans `unlock()`. */
  createContext?: () => AudioContext
}

interface Resource {
  end: number
  nodes: AudioNode[]
  sources: AudioScheduledSourceNode[]
  priority: boolean
}

interface ToneOpts {
  type?: OscillatorType
  f0: number
  f1?: number
  at?: number
  dur: number
  gain: number
  attack?: number
  pan?: number
  lp?: number
  priority?: boolean
  bus?: 'fx' | 'amb'
}
interface NoiseOpts {
  filter: BiquadFilterType
  f0: number
  f1?: number
  q?: number
  at?: number
  dur: number
  gain: number
  pan?: number
  priority?: boolean
}
interface ChargeLoop {
  res: Resource
  osc: OscillatorNode
  fifthOsc: OscillatorNode
  fifth: GainNode
  filter: BiquadFilterNode
  gain: GainNode
}
interface Ambience {
  id: ArenaId
  gain: GainNode
  res: Resource
  nextSpark: number
}

const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)
const playerPan = (p: PlayerId) => (p === 0 ? -0.6 : 0.6)
const MIN_GAIN = 0.0001

export function createAudio(deps: AudioDeps = {}): AudioEngine {
  let ctx: AudioContext | null = null
  let fxBus: GainNode
  let ambBus: GainNode
  let noiseBuf: AudioBuffer
  const vol = { effects: 0.8, ambience: 0.5, muted: false }
  let wantedArena: ArenaId | null = null
  let held = false // suspend() demandé : unlock() ne doit pas relancer le contexte
  const voices = new Set<Resource>()
  const retiring = new Set<Resource>()
  const loops: [ChargeLoop | null, ChargeLoop | null] = [null, null]
  let ambience: Ambience | null = null
  let nextTick = 0
  let tickParity = 0

  // ───────────── Nœuds ─────────────
  const now = () => ctx!.currentTime

  function release(r: Resource) {
    voices.delete(r)
    retiring.delete(r)
    for (const n of r.nodes) {
      try {
        n.disconnect()
      } catch {
        /* déjà déconnecté */
      }
    }
    r.nodes.length = 0
    r.sources.length = 0
  }

  /** Arrêt immédiat (ou presque) d'une ressource puis libération. */
  function kill(r: Resource) {
    for (const s of r.sources) {
      try {
        s.onended = null
        s.stop(0)
      } catch {
        /* déjà arrêtée */
      }
    }
    release(r)
  }

  function sweep() {
    if (!ctx) return
    const t = now()
    for (const r of [...voices, ...retiring]) if (r.end < t - 0.05) release(r)
  }

  function admit(priority: boolean): boolean {
    if (voices.size < MAX_VOICES) return true
    let victim: Resource | null = null
    for (const v of voices) {
      if (!v.priority) {
        victim = v
        break
      }
    }
    if (!victim) {
      if (!priority) return false
      victim = voices.values().next().value ?? null
    }
    if (victim) kill(victim)
    return true
  }

  function pannerFor(value: number | undefined, res: Resource): AudioNode | null {
    if (!value || !ctx!.createStereoPanner) return null
    const p = ctx!.createStereoPanner()
    p.pan.value = value
    res.nodes.push(p)
    return p
  }

  function newVoice(priority: boolean): Resource | null {
    if (!ctx || !admit(priority)) return null
    const r: Resource = { end: 0, nodes: [], sources: [], priority }
    voices.add(r)
    return r
  }

  function envelope(res: Resource, t0: number, dur: number, gain: number, attack: number): GainNode {
    const env = ctx!.createGain()
    res.nodes.push(env)
    env.gain.setValueAtTime(MIN_GAIN, t0)
    env.gain.exponentialRampToValueAtTime(Math.max(MIN_GAIN, gain), t0 + attack)
    env.gain.exponentialRampToValueAtTime(MIN_GAIN, t0 + dur)
    return env
  }

  function finish(res: Resource, src: AudioScheduledSourceNode, t0: number, dur: number) {
    res.sources.push(src)
    res.end = t0 + dur + 0.05
    src.onended = () => release(res)
    src.start(t0)
    src.stop(t0 + dur + 0.03)
  }

  function tone(o: ToneOpts) {
    if (!ctx) return
    const res = newVoice(o.priority ?? false)
    if (!res) return
    const t0 = now() + (o.at ?? 0)
    const osc = ctx.createOscillator()
    res.nodes.push(osc)
    osc.type = o.type ?? 'sine'
    osc.frequency.setValueAtTime(o.f0, t0)
    if (o.f1 !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.f1), t0 + o.dur)
    let tail: AudioNode = osc
    if (o.lp) {
      const f = ctx.createBiquadFilter()
      f.type = 'lowpass'
      f.frequency.value = o.lp
      res.nodes.push(f)
      tail.connect(f)
      tail = f
    }
    const env = envelope(res, t0, o.dur, o.gain, Math.min(o.attack ?? 0.005, o.dur / 2))
    tail.connect(env)
    tail = env
    const pan = pannerFor(o.pan, res)
    if (pan) {
      tail.connect(pan)
      tail = pan
    }
    tail.connect(o.bus === 'amb' ? ambBus : fxBus)
    finish(res, osc, t0, o.dur)
  }

  function noise(o: NoiseOpts) {
    if (!ctx) return
    const res = newVoice(o.priority ?? false)
    if (!res) return
    const t0 = now() + (o.at ?? 0)
    const dur = Math.min(o.dur, 1.4)
    const src = ctx.createBufferSource()
    src.buffer = noiseBuf
    res.nodes.push(src)
    const f = ctx.createBiquadFilter()
    f.type = o.filter
    f.Q.value = o.q ?? 0.8
    f.frequency.setValueAtTime(o.f0, t0)
    if (o.f1 !== undefined) f.frequency.exponentialRampToValueAtTime(Math.max(10, o.f1), t0 + dur)
    res.nodes.push(f)
    src.connect(f)
    const env = envelope(res, t0, dur, o.gain, Math.min(0.01, dur / 2))
    f.connect(env)
    let tail: AudioNode = env
    const pan = pannerFor(o.pan, res)
    if (pan) {
      tail.connect(pan)
      tail = pan
    }
    tail.connect(fxBus)
    res.sources.push(src)
    res.end = t0 + dur + 0.05
    src.onended = () => release(res)
    src.start(t0, Math.random() * 0.5)
    src.stop(t0 + dur + 0.03)
  }

  // ───────────── Graphe ─────────────
  const applyVolumes = () => {
    if (!ctx) return
    const t = now()
    fxBus.gain.setTargetAtTime(vol.muted ? 0 : vol.effects * vol.effects, t, 0.02)
    ambBus.gain.setTargetAtTime(vol.muted ? 0 : vol.ambience * vol.ambience * 0.6, t, 0.05)
  }
  const silent = () => vol.muted || vol.effects <= 0

  function unlock() {
    if (ctx) {
      if (!held && ctx.state !== 'running') void Promise.resolve(ctx.resume()).catch(() => {})
      return
    }
    try {
      const Ctor = (globalThis as any).AudioContext ?? (globalThis as any).webkitAudioContext
      ctx = deps.createContext ? deps.createContext() : (new Ctor() as AudioContext)
    } catch {
      ctx = null
      return
    }
    const c = ctx
    const comp = c.createDynamicsCompressor()
    comp.threshold.value = -16
    comp.knee.value = 12
    comp.ratio.value = 6
    comp.attack.value = 0.003
    comp.release.value = 0.2
    comp.connect(c.destination)
    fxBus = c.createGain()
    ambBus = c.createGain()
    fxBus.connect(comp)
    ambBus.connect(comp)
    noiseBuf = c.createBuffer(1, Math.max(1, Math.floor(c.sampleRate * 2)), c.sampleRate)
    const data = noiseBuf.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    applyVolumes()
    if (!held && c.state !== 'running') void Promise.resolve(c.resume()).catch(() => {})
    if (wantedArena) setArena(wantedArena)
  }

  // ───────────── Charge continue ─────────────
  function startLoop(p: PlayerId): ChargeLoop {
    const c = ctx!
    const res: Resource = { end: Infinity, nodes: [], sources: [], priority: true }
    const osc = c.createOscillator()
    osc.type = 'sawtooth'
    const fifth = c.createGain()
    fifth.gain.value = 0
    const fifthOsc = c.createOscillator()
    fifthOsc.type = 'triangle'
    const filter = c.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 500
    const gain = c.createGain()
    gain.gain.value = 0
    res.nodes.push(osc, fifthOsc, fifth, filter, gain)
    osc.connect(filter)
    fifthOsc.connect(fifth)
    fifth.connect(filter)
    filter.connect(gain)
    let tail: AudioNode = gain
    const pan = pannerFor(playerPan(p), res)
    if (pan) {
      tail.connect(pan)
      tail = pan
    }
    tail.connect(fxBus)
    const t = now()
    osc.start(t)
    fifthOsc.start(t)
    res.sources.push(osc, fifthOsc)
    retiring.add(res)
    return { res, osc, fifthOsc, fifth, filter, gain }
  }

  function stopLoop(p: PlayerId, hard = false) {
    const l = loops[p]
    if (!l) return
    loops[p] = null
    if (hard) return kill(l.res)
    const t = now()
    l.gain.gain.cancelScheduledValues(t)
    l.gain.gain.setTargetAtTime(0, t, 0.025)
    l.res.end = t + 0.2
    for (const s of l.res.sources) {
      s.onended = () => release(l.res)
      s.stop(t + 0.15)
    }
  }

  function updateLoop(p: PlayerId, state: GameState) {
    const ps = state.players[p]
    const live = state.phase === 'playing' && !state.paused && ps.phase === 'charging' && !silent()
    if (!live) return stopLoop(p)
    const loop = (loops[p] ??= startLoop(p))
    const t = now()
    const power = clamp01(ps.power)
    const f = 95 * Math.pow(2, power * 2.2)
    const warn = ps.phaseDurationMs > 0 ? clamp01((ps.phaseMs / ps.phaseDurationMs - 0.75) / 0.25) : 0
    loop.osc.frequency.setTargetAtTime(f, t, 0.03)
    loop.fifthOsc.frequency.setTargetAtTime(f * 1.5, t, 0.03)
    loop.osc.detune.setTargetAtTime(Math.sin(t * 45) * warn * 80, t, 0.01)
    loop.filter.frequency.setTargetAtTime(350 + power * 3200, t, 0.04)
    loop.fifth.gain.setTargetAtTime(ps.echoArmed ? 0.7 : 0, t, 0.03)
    loop.gain.gain.setTargetAtTime(0.04 + 0.1 * power, t, 0.03)
  }

  // ───────────── Tic-tac d'écho ─────────────
  function updateTick(state: GameState) {
    const e = state.echo
    if (!e || state.phase !== 'playing' || state.paused || silent()) {
      nextTick = 0
      return
    }
    const t = now()
    if (t < nextTick) return
    const frac = clamp01(e.remainingMs / Math.max(1, e.totalMs))
    const urgency = 1 - frac
    const base = (tickParity ? 1050 : 1500) * (e.reversed ? 1.25 : 1) * (1 + urgency * 0.5)
    tone({ type: 'square', f0: base, f1: base * 0.8, dur: 0.035, gain: 0.07 + urgency * 0.08, lp: 3500 })
    tickParity ^= 1
    nextTick = t + 0.07 + 0.36 * frac
  }

  // ───────────── Ambiance ─────────────
  function buildAmbience(id: ArenaId): Ambience {
    const c = ctx!
    const res: Resource = { end: Infinity, nodes: [], sources: [], priority: true }
    const group = c.createGain()
    group.gain.value = 0
    group.connect(ambBus)
    res.nodes.push(group)
    const layer = (type: BiquadFilterType, freq: number, q: number, level: number, lfoRate = 0, lfoDepth = 0) => {
      const src = c.createBufferSource()
      src.buffer = noiseBuf
      src.loop = true
      const f = c.createBiquadFilter()
      f.type = type
      f.frequency.value = freq
      f.Q.value = q
      const g = c.createGain()
      g.gain.value = level
      src.connect(f)
      f.connect(g)
      g.connect(group)
      res.nodes.push(src, f, g)
      res.sources.push(src)
      src.start(now(), Math.random())
      if (lfoRate > 0) {
        const lfo = c.createOscillator()
        lfo.frequency.value = lfoRate
        const depth = c.createGain()
        depth.gain.value = level * lfoDepth
        lfo.connect(depth)
        depth.connect(g.gain)
        lfo.start(now())
        res.nodes.push(lfo, depth)
        res.sources.push(lfo)
      }
    }
    const drone = (freq: number, level: number) => {
      const o = c.createOscillator()
      o.frequency.value = freq
      const g = c.createGain()
      g.gain.value = level
      o.connect(g)
      g.connect(group)
      o.start(now())
      res.nodes.push(o, g)
      res.sources.push(o)
    }
    if (id === 'vonkoro') {
      layer('bandpass', 520, 0.7, 0.35, 0.17, 0.6) // clapotis de la rive
      layer('highpass', 5200, 0.5, 0.025) // souffle des insectes
    } else if (id === 'bassam') {
      layer('bandpass', 380, 0.9, 0.4, 0.07, 0.7) // vent sur la lagune
      layer('bandpass', 1300, 9, 0.05, 0.11, 0.9) // sifflement
      drone(55, 0.06)
    } else {
      drone(82, 0.05) // bourdonnement de la ville
      drone(82.8, 0.05)
      layer('lowpass', 260, 0.5, 0.18, 0.05, 0.4) // circulation lointaine
    }
    return { id, gain: group, res, nextSpark: now() + 1.5 }
  }

  function spark(a: Ambience) {
    const r = Math.random()
    if (a.id === 'vonkoro') {
      const f = 3600 + r * 1700
      for (let i = 0; i < 3; i++) tone({ type: 'sine', f0: f, f1: f * 1.05, at: i * 0.07, dur: 0.03, gain: 0.05, bus: 'amb' })
      a.nextSpark = now() + 0.6 + Math.random() * 2
    } else if (a.id === 'bassam') {
      const f = 700 + r * 500
      tone({ type: 'sine', f0: f, f1: f * 0.65, dur: 0.09, gain: 0.05, bus: 'amb' })
      a.nextSpark = now() + 1.5 + Math.random() * 4
    } else {
      const f = r < 0.5 ? 392 : 311
      tone({ type: 'sine', f0: f, dur: 1.4, gain: 0.04, attack: 0.08, bus: 'amb' })
      tone({ type: 'sine', f0: f * 3, dur: 0.7, gain: 0.012, attack: 0.05, bus: 'amb' })
      a.nextSpark = now() + 4 + Math.random() * 5
    }
  }

  function retireAmbience(a: Ambience) {
    const t = now()
    a.gain.gain.setTargetAtTime(0, t, 0.35)
    a.res.end = t + 2.2
    for (const s of a.res.sources) {
      s.onended = null
      try {
        s.stop(t + 2)
      } catch {
        /* déjà arrêtée */
      }
    }
    retiring.add(a.res)
  }

  function setArena(id: ArenaId) {
    wantedArena = id
    if (!ctx || ambience?.id === id) return
    sweep()
    if (ambience) retireAmbience(ambience)
    ambience = buildAmbience(id)
    retiring.add(ambience.res)
    ambience.gain.gain.setTargetAtTime(1, now(), 0.6)
  }

  // ───────────── Événements ─────────────
  const arpeggio = (notes: number[], step: number, dur: number, gain: number, pan?: number, priority = false) =>
    notes.forEach((f, i) => tone({ type: 'triangle', f0: f, at: i * step, dur, gain, pan, priority, attack: 0.008 }))

  function onEvent(e: GameEvent) {
    if (!ctx) return
    switch (e.type) {
      case 'paused':
        stopLoop(0)
        stopLoop(1)
        nextTick = 0
        return
      case 'charge-cancel':
      case 'push':
      case 'overload':
      case 'feint':
        stopLoop(e.player)
        break
      case 'match-over':
        stopLoop(0)
        stopLoop(1)
        nextTick = 0
        break
      default:
        break
    }
    if (silent()) return
    switch (e.type) {
      case 'countdown': {
        const f = 440 * Math.pow(2, ((3 - e.value) * 2) / 12)
        tone({ type: 'sine', f0: f, dur: 0.16, gain: 0.24, attack: 0.008 })
        tone({ type: 'triangle', f0: f / 2, dur: 0.14, gain: 0.1 })
        break
      }
      case 'round-start':
        tone({ type: 'sawtooth', f0: 330, f1: 660, dur: 0.4, gain: 0.16, lp: 3000 })
        tone({ type: 'square', f0: 495, f1: 990, dur: 0.4, gain: 0.07, lp: 3500 })
        tone({ type: 'sine', f0: 1320, at: 0.15, dur: 0.35, gain: 0.12 })
        noise({ filter: 'highpass', f0: 800, f1: 6000, dur: 0.35, gain: 0.12 })
        break
      case 'charge-start':
        tone({ type: 'triangle', f0: 300, dur: 0.04, gain: 0.06, pan: playerPan(e.player) })
        break
      case 'charge-cancel':
        tone({ type: 'sine', f0: 400, f1: 200, dur: 0.08, gain: 0.08, pan: playerPan(e.player) })
        break
      case 'echo-armed': {
        const pan = playerPan(e.player)
        tone({ type: 'sine', f0: 988, dur: 0.18, gain: 0.18, pan })
        tone({ type: 'sine', f0: 1480, at: 0.07, dur: 0.22, gain: 0.14, pan })
        break
      }
      case 'push': {
        const w = clamp01(e.power)
        const pan = playerPan(e.player)
        tone({ type: 'sine', f0: 160 + 60 * (1 - w), f1: 45, dur: 0.1 + 0.3 * w, gain: 0.28 + 0.5 * w, pan })
        noise({ filter: 'lowpass', f0: 1800, f1: 200, dur: 0.06 + 0.18 * w, gain: 0.1 + 0.3 * w, pan })
        if (w > 0.7) tone({ type: 'sine', f0: 62, f1: 35, dur: 0.5, gain: 0.4 * w, pan })
        break
      }
      case 'overload': {
        const pan = playerPan(e.player)
        tone({ type: 'sawtooth', f0: 260, f1: 55, dur: 0.55, gain: 0.22, lp: 1500, pan })
        tone({ type: 'square', f0: 90, f1: 40, dur: 0.5, gain: 0.12, lp: 400, pan })
        noise({ filter: 'bandpass', f0: 3000, f1: 400, q: 2, dur: 0.5, gain: 0.22, pan })
        for (let i = 0; i < 3; i++) noise({ filter: 'highpass', f0: 2500, at: i * 0.08 + 0.02, dur: 0.04, gain: 0.15, pan })
        break
      }
      case 'feint': {
        const pan = playerPan(e.player)
        tone({ type: 'triangle', f0: 700, f1: 1500, dur: 0.07, gain: 0.12, pan })
        tone({ type: 'triangle', f0: 1500, f1: 500, at: 0.07, dur: 0.09, gain: 0.1, pan })
        noise({ filter: 'highpass', f0: 5000, dur: 0.08, gain: 0.05, pan })
        break
      }
      case 'parry-start': {
        const pan = playerPan(e.player)
        tone({ type: 'sine', f0: 1250, dur: 0.35, gain: 0.16, pan })
        tone({ type: 'sine', f0: 1870, dur: 0.3, gain: 0.1, pan })
        tone({ type: 'triangle', f0: 2790, dur: 0.2, gain: 0.07, pan })
        noise({ filter: 'highpass', f0: 4000, dur: 0.04, gain: 0.2, pan })
        break
      }
      case 'parry-miss': {
        const pan = playerPan(e.player)
        tone({ type: 'sine', f0: 220, f1: 70, dur: 0.3, gain: 0.3, pan })
        tone({ type: 'triangle', f0: 330, f1: 110, dur: 0.22, gain: 0.12, lp: 900, pan })
        noise({ filter: 'lowpass', f0: 400, dur: 0.12, gain: 0.15, pan })
        break
      }
      case 'echo-scheduled': {
        const pan = playerPan(e.player)
        tone({ type: 'sine', f0: 400, f1: 900, dur: 0.25, gain: 0.14, pan })
        tone({ type: 'sine', f0: 900, at: 0.22, dur: 0.3, gain: 0.08, pan })
        tone({ type: 'sine', f0: 900, at: 0.42, dur: 0.3, gain: 0.04, pan })
        break
      }
      case 'echo-refused':
        tone({ type: 'square', f0: 150, dur: 0.06, gain: 0.08, lp: 600, pan: playerPan(e.player) })
        break
      case 'echo-fired': {
        const pan = e.dir * 0.5
        const w = clamp01(e.power)
        noise({ filter: 'bandpass', f0: 300, f1: 2500, q: 1.2, dur: 0.45, gain: 0.2 + 0.2 * w, pan })
        tone({ type: 'sine', f0: 180, f1: 40, dur: 0.5, gain: 0.25 + 0.3 * w, pan })
        tone({ type: 'sawtooth', f0: 400, f1: 1200, dur: 0.3, gain: 0.07, lp: 2500, pan })
        break
      }
      case 'echo-reversed': {
        // Le son le plus gratifiant : arpège ascendant, scintillement, grave profond.
        const pan = e.dir * 0.3
        tone({ type: 'sine', f0: 110, f1: 50, dur: 0.6, gain: 0.5, priority: true })
        tone({ type: 'sawtooth', f0: 200, f1: 800, dur: 0.3, gain: 0.08, lp: 2500, priority: true, pan })
        arpeggio([523.25, 659.25, 783.99, 1046.5], 0.07, 0.4, 0.2, pan, true)
        tone({ type: 'sine', f0: 2093, at: 0.14, dur: 0.3, gain: 0.07, priority: true, pan })
        tone({ type: 'sine', f0: 3136, at: 0.21, dur: 0.3, gain: 0.05, priority: true, pan })
        noise({ filter: 'highpass', f0: 6000, at: 0.25, dur: 0.9, gain: 0.1, priority: true })
        break
      }
      case 'echo-dissipated':
        tone({ type: 'sine', f0: 800, f1: 180, dur: 0.35, gain: 0.14, lp: 1200, pan: playerPan(e.player) })
        noise({ filter: 'lowpass', f0: 900, f1: 200, dur: 0.3, gain: 0.06 })
        break
      case 'overtime':
        tone({ type: 'square', f0: 880, dur: 0.08, gain: 0.1, lp: 3000 })
        tone({ type: 'square', f0: 880, at: 0.14, dur: 0.08, gain: 0.1, lp: 3000 })
        break
      case 'round-over': {
        if (e.winner === null) {
          tone({ type: 'sine', f0: 392, dur: 0.3, gain: 0.15 })
          tone({ type: 'sine', f0: 330, at: 0.25, dur: 0.4, gain: 0.15 })
        } else {
          arpeggio([523.25, 659.25, 783.99], 0.1, 0.3, 0.2, playerPan(e.winner), true)
          if (e.reason === 'edge') noise({ filter: 'lowpass', f0: 1500, f1: 150, dur: 0.4, gain: 0.2 })
        }
        break
      }
      case 'match-over': {
        if (e.winner === null) {
          tone({ type: 'sine', f0: 392, dur: 0.4, gain: 0.16, priority: true })
          tone({ type: 'sine', f0: 294, at: 0.35, dur: 0.7, gain: 0.16, priority: true })
        } else {
          const pan = playerPan(e.winner) * 0.5
          arpeggio([523.25, 659.25, 783.99, 1046.5], 0.12, 0.5, 0.22, pan, true)
          for (const f of [523.25, 659.25, 783.99, 1046.5]) tone({ type: 'sine', f0: f, at: 0.5, dur: 1.0, gain: 0.1, priority: true })
          tone({ type: 'sine', f0: 130, at: 0.5, dur: 1.0, gain: 0.3, priority: true })
          noise({ filter: 'highpass', f0: 5000, at: 0.5, dur: 0.8, gain: 0.08, priority: true })
        }
        break
      }
      default:
        break
    }
  }

  function ui(sound: 'tap' | 'back' | 'unlock') {
    if (!ctx || silent()) return
    if (sound === 'tap') tone({ type: 'triangle', f0: 880, dur: 0.04, gain: 0.12 })
    else if (sound === 'back') tone({ type: 'triangle', f0: 660, f1: 440, dur: 0.07, gain: 0.12 })
    else {
      tone({ type: 'sine', f0: 523.25, dur: 0.18, gain: 0.14 })
      tone({ type: 'sine', f0: 783.99, at: 0.08, dur: 0.2, gain: 0.14 })
    }
  }

  return {
    unlock,
    onEvent,
    update(state) {
      if (!ctx) return
      sweep()
      updateLoop(0, state)
      updateLoop(1, state)
      updateTick(state)
      if (ambience && !held && now() >= ambience.nextSpark) spark(ambience)
    },
    setArena,
    ui,
    setVolumes(v) {
      vol.effects = clamp01(v.effects)
      vol.ambience = clamp01(v.ambience)
      vol.muted = !!v.muted
      applyVolumes()
    },
    suspend() {
      held = true
      if (!ctx) return
      stopLoop(0, true)
      stopLoop(1, true)
      nextTick = 0
      for (const v of [...voices]) kill(v)
      sweep()
      void Promise.resolve(ctx.suspend()).catch(() => {})
    },
    resume() {
      held = false
      if (!ctx) return
      if (ctx.state !== 'running') void Promise.resolve(ctx.resume()).catch(() => {})
    },
  }
}
