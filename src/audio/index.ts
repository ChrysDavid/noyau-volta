import type { ArenaId, AudioEngine, GameEvent, GameState, ParryTiming, PlayerId } from '@/contracts'
import { defaultConfig } from '@/contracts/config'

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
  env?: GainNode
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
  bp?: number
  q?: number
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
  attack?: number
  pan?: number
  priority?: boolean
  bus?: 'fx' | 'amb'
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

interface EchoCueTracker {
  key: string
  round: number
  lastTick: number
  prevRem: number
  fired: Set<number>
}

/** Tolérance maximale (ms) pour jouer un repère sans jamais le déclencher en retard après reprise. */
const MAX_CUE_LATE_MS = 60

const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)
const playerPan = (p: PlayerId) => (p === 0 ? -0.6 : 0.6)
const MIN_GAIN = 0.0001

// Motif original pentatonique/modal (aucune mélodie existante) pour la montée de fin de manche / prolongation
const TENSION_SCALE = [293.66, 329.63, 392.0, 440.0, 523.25, 587.33] // D4 E4 G4 A4 C5 D5

export function createAudio(deps: AudioDeps = {}): AudioEngine {
  let ctx: AudioContext | null = null
  let fxBus: GainNode
  let ambBus: GainNode
  let noiseBuf: AudioBuffer
  const vol = { effects: 0.8, ambience: 0.5, muted: false }
  let wantedArena: ArenaId | null = null
  let held = false // suspend() demandé : unlock() ne doit pas relancer le contexte
  const voices = new Set<Resource>()
  const fading = new Set<Resource>()
  const retiring = new Set<Resource>()
  const loops: [ChargeLoop | null, ChargeLoop | null] = [null, null]
  let ambience: Ambience | null = null
  let echoCue: EchoCueTracker | null = null
  let cueAfterPause = false
  let nextTension = 0
  let tensionStep = 0
  let tensionActive = false

  // ───────────── Nœuds ─────────────
  const now = () => ctx!.currentTime

  function release(r: Resource) {
    voices.delete(r)
    fading.delete(r)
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
    r.env = undefined
  }

  /** Arrêt immédiat d'une ressource puis libération. */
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

  /** Extinction douce d'une voix volée (évite les clics en rafale tout en restant sous MAX_VOICES). */
  function softKill(r: Resource) {
    voices.delete(r)
    fading.add(r)
    const t = now()
    if (r.env) {
      r.env.gain.cancelScheduledValues(t)
      r.env.gain.setTargetAtTime(0, t, 0.004)
    }
    r.end = t + 0.03
    for (const s of r.sources) {
      try {
        s.onended = () => release(r)
        s.stop(t + 0.025)
      } catch {
        release(r)
      }
    }
  }

  function sweep() {
    if (!ctx) return
    const t = now()
    for (const r of [...voices, ...fading, ...retiring]) if (r.end < t - 0.04) release(r)
  }

  function earliest(set: Set<Resource>, nonPriorityOnly: boolean): Resource | null {
    let pick: Resource | null = null
    for (const v of set) {
      if (nonPriorityOnly && v.priority) continue
      if (!pick || v.end < pick.end) pick = v
    }
    return pick
  }

  function admit(priority: boolean): boolean {
    sweep()
    // Anticipe l'extinction douce dès 26 voix actives pour éviter toute coupure sèche sous charge.
    if (voices.size >= MAX_VOICES - 6 && voices.size + fading.size < MAX_VOICES) {
      const pre = earliest(voices, true)
      if (pre) softKill(pre)
    }
    if (voices.size + fading.size < MAX_VOICES) return true
    // Libère d'abord une voix déjà en fondu quasi silencieuse.
    const faded = earliest(fading, false)
    if (faded && faded.end <= now() + 0.012) {
      kill(faded)
      return true
    }
    if (!priority) {
      const low = earliest(voices, true)
      if (low && low.end <= now() + 0.06) {
        kill(low)
        return true
      }
      return false
    }
    // Voix prioritaire : sacrifie d'abord une voix en fondu (quasi silencieuse), sinon la plus proche de sa fin.
    const victim = faded ?? earliest(voices, true) ?? earliest(voices, false)
    if (victim) kill(victim)
    return voices.size + fading.size < MAX_VOICES
  }

  function pannerFor(value: number | undefined, res: Resource): AudioNode | null {
    if (!value || !ctx!.createStereoPanner) return null
    const p = ctx!.createStereoPanner()
    p.pan.value = Math.max(-1, Math.min(1, value))
    res.nodes.push(p)
    return p
  }

  function newVoice(priority: boolean): Resource | null {
    if (!ctx || !admit(priority)) return null
    const r: Resource = { end: 0, nodes: [], sources: [], priority }
    voices.add(r)
    return r
  }

  /** Enveloppe anti-clic : attaque linéaire depuis 0, déclin exponentiel, fermeture linéaire vers 0. */
  function envelope(res: Resource, t0: number, dur: number, gain: number, attack: number): GainNode {
    const env = ctx!.createGain()
    res.env = env
    res.nodes.push(env)
    const atk = Math.max(0.004, Math.min(attack, dur * 0.45))
    const peak = Math.max(MIN_GAIN, gain)
    env.gain.setValueAtTime(0, t0)
    env.gain.linearRampToValueAtTime(peak, t0 + atk)
    env.gain.exponentialRampToValueAtTime(MIN_GAIN, t0 + dur)
    env.gain.linearRampToValueAtTime(0, t0 + dur + 0.012)
    return env
  }

  function finish(res: Resource, src: AudioScheduledSourceNode, t0: number, dur: number) {
    res.sources.push(src)
    res.end = t0 + dur + 0.04
    src.onended = () => release(res)
    src.start(t0)
    src.stop(t0 + dur + 0.02)
  }

  function tone(o: ToneOpts) {
    if (!ctx) return
    const res = newVoice(o.priority ?? false)
    if (!res) return
    const t0 = now() + (o.at ?? 0)
    const osc = ctx.createOscillator()
    res.nodes.push(osc)
    osc.type = o.type ?? 'sine'
    osc.frequency.setValueAtTime(Math.max(20, o.f0), t0)
    if (o.f1 !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), t0 + o.dur)
    let tail: AudioNode = osc
    if (o.bp || o.lp) {
      const f = ctx.createBiquadFilter()
      f.type = o.bp ? 'bandpass' : 'lowpass'
      f.frequency.value = o.bp ?? o.lp!
      if (o.q !== undefined) f.Q.value = o.q
      res.nodes.push(f)
      tail.connect(f)
      tail = f
    }
    const env = envelope(res, t0, o.dur, o.gain, o.attack ?? 0.008)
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
    f.Q.value = o.q ?? 1.0
    f.frequency.setValueAtTime(Math.max(20, o.f0), t0)
    if (o.f1 !== undefined) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), t0 + dur)
    res.nodes.push(f)
    src.connect(f)
    const env = envelope(res, t0, dur, o.gain, o.attack ?? Math.min(0.014, dur * 0.35))
    f.connect(env)
    let tail: AudioNode = env
    const pan = pannerFor(o.pan, res)
    if (pan) {
      tail.connect(pan)
      tail = pan
    }
    tail.connect(o.bus === 'amb' ? ambBus : fxBus)
    res.sources.push(src)
    res.end = t0 + dur + 0.04
    src.onended = () => release(res)
    src.start(t0, Math.random() * 0.4)
    src.stop(t0 + dur + 0.02)
  }

  // ───────────── Graphe ─────────────
  const applyVolumes = (immediate = false) => {
    if (!ctx) return
    const t = now()
    const fxTarget = vol.muted ? 0 : vol.effects * vol.effects
    const ambTarget = vol.muted ? 0 : vol.ambience * vol.ambience * 0.6
    if (immediate) {
      fxBus.gain.setValueAtTime(fxTarget, t)
      ambBus.gain.setValueAtTime(ambTarget, t)
    } else {
      fxBus.gain.setTargetAtTime(fxTarget, t, 0.02)
      ambBus.gain.setTargetAtTime(ambTarget, t, 0.05)
    }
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
    comp.threshold.value = -14
    comp.knee.value = 12
    comp.ratio.value = 8
    comp.attack.value = 0.002
    comp.release.value = 0.16
    comp.connect(c.destination)
    fxBus = c.createGain()
    ambBus = c.createGain()
    fxBus.connect(comp)
    ambBus.connect(comp)
    // Bruit légèrement adouci (1 pôle passe-bas) : évite les sauts Nyquist brutaux tout en gardant de l'air jusqu'à ~8 kHz.
    noiseBuf = c.createBuffer(1, Math.max(1, Math.floor(c.sampleRate * 2)), c.sampleRate)
    const data = noiseBuf.getChannelData(0)
    let lp = 0
    for (let i = 0; i < data.length; i++) {
      const raw = Math.random() * 2 - 1
      lp = 0.55 * lp + 0.45 * raw
      data[i] = Math.max(-0.95, Math.min(0.95, lp * 1.45))
    }
    applyVolumes(true)
    if (!held && c.state !== 'running') void Promise.resolve(c.resume()).catch(() => {})
    if (wantedArena) setArena(wantedArena)
  }

  // ───────────── Charge continue (Terre grave/terreuse vs Eau fluide/résonante) ─────────────
  function startLoop(p: PlayerId): ChargeLoop {
    const c = ctx!
    const res: Resource = { end: Infinity, nodes: [], sources: [], priority: true }
    const osc = c.createOscillator()
    osc.type = 'sawtooth'
    const fifth = c.createGain()
    fifth.gain.value = 0
    const fifthOsc = c.createOscillator()
    fifthOsc.type = p === 0 ? 'triangle' : 'sine'
    const filter = c.createBiquadFilter()
    filter.type = p === 0 ? 'lowpass' : 'bandpass'
    filter.frequency.value = p === 0 ? 260 : 720
    filter.Q.value = p === 0 ? 2.0 : 2.2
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
    l.gain.gain.setTargetAtTime(0, t, 0.015)
    l.res.end = t + 0.16
    for (const s of l.res.sources) {
      s.onended = () => release(l.res)
      s.stop(t + 0.14)
    }
  }

  function updateLoop(p: PlayerId, state: GameState) {
    const ps = state.players[p]
    const live = state.phase === 'playing' && !state.paused && ps.phase === 'charging' && !silent()
    if (!live) return stopLoop(p)
    const loop = (loops[p] ??= startLoop(p))
    const t = now()
    const power = clamp01(ps.power)
    const f = 95 * Math.pow(2, power * 2.1)
    const warn = ps.phaseDurationMs > 0 ? clamp01((ps.phaseMs / ps.phaseDurationMs - 0.75) / 0.25) : 0
    loop.osc.frequency.setTargetAtTime(f, t, 0.03)
    loop.fifthOsc.frequency.setTargetAtTime(f * 1.5, t, 0.03)
    loop.fifth.gain.setTargetAtTime(ps.echoArmed ? 0.7 : 0, t, 0.03)
    if (p === 0) {
      // Terre : passe-bas chaud et grave
      loop.osc.detune.setTargetAtTime(Math.sin(t * 42) * warn * 75, t, 0.01)
      loop.filter.frequency.setTargetAtTime(220 + power * 1150, t, 0.04)
      loop.gain.gain.setTargetAtTime(0.05 + 0.1 * power, t, 0.03)
    } else {
      // Eau : passe-bande résonant fluide avec ondulation
      const ripple = Math.sin(t * 14) * (110 + 220 * power)
      loop.osc.detune.setTargetAtTime(Math.sin(t * 50) * warn * 85 + Math.sin(t * 11) * 18, t, 0.01)
      loop.filter.frequency.setTargetAtTime(Math.max(420, 680 + power * 2400 + ripple), t, 0.03)
      loop.gain.gain.setTargetAtTime(0.11 + 0.22 * power, t, 0.03)
    }
  }

  // ───────────── Rythme d'écho en trois temps (toc, toc, TING) ─────────────
  function playEchoCue(isFinal: boolean, target: PlayerId) {
    const pan = playerPan(target)
    if (!isFinal) {
      // Deux premiers temps (« toc, toc ») : courts, secs et strictement identiques
      tone({ type: 'triangle', f0: 520, f1: 390, dur: 0.048, gain: 0.22, attack: 0.005, lp: 1800, pan, priority: true })
      tone({ type: 'sine', f0: 1040, f1: 780, dur: 0.028, gain: 0.1, attack: 0.004, pan, priority: true })
    } else {
      // Troisième temps (« TING ») : nettement plus aigu et brillant, signal de parade
      tone({ type: 'sine', f0: 1567.98, dur: 0.16, gain: 0.26, attack: 0.004, pan, priority: true })
      tone({ type: 'triangle', f0: 3135.96, dur: 0.12, gain: 0.13, attack: 0.004, lp: 6500, pan, priority: true })
      tone({ type: 'sine', f0: 2349.32, dur: 0.09, gain: 0.09, attack: 0.004, pan, priority: true })
    }
  }

  function updateEchoCues(state: GameState) {
    const e = state.echo
    if (!e || state.phase !== 'playing') {
      echoCue = null
      cueAfterPause = false
      return
    }

    const cues = [...defaultConfig.parry.cueMs].sort((a, b) => b - a)
    if (cues.length === 0) return

    const key = `${e.owner}:${e.target}:${e.reversed ? 1 : 0}:${e.totalMs}`
    const isNew =
      !echoCue ||
      echoCue.key !== key ||
      echoCue.round !== state.round ||
      state.tick < echoCue.lastTick ||
      e.remainingMs > echoCue.prevRem

    if (isNew) {
      const fired = new Set<number>()
      // Ignore les seuils déjà strictement passés à l'apparition (ex. 1000 ms sur un écho renversé de 900 ms)
      for (let i = 0; i < cues.length; i++) {
        if (e.remainingMs < cues[i]!) fired.add(i)
      }
      echoCue = { key, round: state.round, lastTick: state.tick, prevRem: e.remainingMs, fired }
      cueAfterPause = false
    }

    const tracker = echoCue!
    const jumpMs = tracker.prevRem - e.remainingMs

    if (state.paused || held || silent()) {
      // Ne rien jouer en pause/muet et marquer tout seuil franchi pour éviter un rattrapage en retard
      for (let i = 0; i < cues.length; i++) {
        if (e.remainingMs <= cues[i]!) tracker.fired.add(i)
      }
      tracker.prevRem = e.remainingMs
      tracker.lastTick = state.tick
      if (state.paused || held) cueAfterPause = true
      return
    }

    const resumedJump = cueAfterPause && jumpMs > 50
    cueAfterPause = false

    let toPlay = -1
    for (let i = 0; i < cues.length; i++) {
      if (tracker.fired.has(i)) continue
      const cue = cues[i]!
      if (e.remainingMs <= cue) {
        tracker.fired.add(i)
        const lateMs = cue - e.remainingMs
        if (!resumedJump && lateMs <= MAX_CUE_LATE_MS) {
          toPlay = i
        }
      }
    }

    tracker.prevRem = e.remainingMs
    tracker.lastTick = state.tick

    if (toPlay >= 0) {
      playEchoCue(toPlay === cues.length - 1, e.target)
    }
  }

  // ───────────── Montée musicale (fin de manche serrée & prolongation) ─────────────
  function updateTension(state: GameState) {
    const closeEnd =
      state.phase === 'playing' &&
      !state.paused &&
      !silent() &&
      (state.overtime ||
        (state.roundRemainingMs > 0 &&
          state.roundRemainingMs <= 6000 &&
          Math.abs(state.core.position) <= (tensionActive ? 0.55 : 0.45)))

    if (!closeEnd) {
      tensionActive = false
      nextTension = 0
      tensionStep = 0
      return
    }
    tensionActive = true
    const t = now()
    if (t < nextTension) return

    const totalWindow = 6000
    const progress = clamp01(1 - state.roundRemainingMs / totalWindow)
    const idx = Math.min(TENSION_SCALE.length - 1, Math.floor(progress * 3) + (tensionStep % 4))
    const baseFreq = TENSION_SCALE[idx]! * (state.overtime ? 1.122 : 1) // +2 demi-tons en prolongation
    const level = (state.overtime ? 0.085 : 0.06) + progress * 0.05

    // Impulsion harmonique ascendante originale (sans jamais couvrir les actions)
    tone({ type: 'triangle', f0: baseFreq, dur: 0.16, gain: level, attack: 0.012, lp: 2200 })
    if (tensionStep % 2 === 0) {
      tone({ type: 'sine', f0: baseFreq * 0.5, dur: 0.2, gain: level * 0.85, attack: 0.015 })
    }
    if (state.overtime && tensionStep % 4 === 3) {
      tone({ type: 'sine', f0: baseFreq * 1.5, at: 0.04, dur: 0.18, gain: level * 0.65, attack: 0.012 })
    }

    tensionStep++
    const interval = state.overtime ? 0.30 - progress * 0.12 : 0.40 - progress * 0.15
    nextTension = t + Math.max(0.16, interval)
  }

  // ───────────── Voix des champions (Terre = 0, Eau = 1) ─────────────
  /** Souffle de trompe stylisé + corps terreux de Terre. */
  function voiceTerrePush(w: number, pan: number) {
    // Impact grave terreux (sine avec descente exponentielle)
    tone({ type: 'sine', f0: 135 + 36 * (1 - w), f1: 42, dur: 0.12 + 0.3 * w, gain: 0.22 + 0.24 * w, attack: 0.008, pan })
    // Souffle de trompe stylisé : cuivré chaud filtré
    tone({
      type: 'sawtooth',
      f0: 110 + 32 * w,
      f1: 168 + 72 * w,
      at: 0.01,
      dur: 0.14 + 0.24 * w,
      gain: 0.11 + 0.13 * w,
      attack: 0.022,
      lp: 680 + 620 * w,
      q: 2.2,
      pan,
    })
    // Grondement de terre sèche
    noise({ filter: 'lowpass', f0: 640 + 320 * w, f1: 140, q: 1.2, dur: 0.09 + 0.2 * w, gain: 0.11 + 0.18 * w, pan })
    if (w > 0.65) {
      tone({ type: 'sine', f0: 60, f1: 34, dur: 0.46, gain: 0.24 * w, attack: 0.012, pan })
    }
  }

  /** Gargouillis + résonance liquide d'Eau. */
  function voiceEauPush(w: number, pan: number) {
    // Impulsion fluide élastique (sine avec descente exponentielle)
    tone({ type: 'sine', f0: 270 + 60 * (1 - w), f1: 128, dur: 0.12 + 0.26 * w, gain: 0.16 + 0.17 * w, attack: 0.008, pan })
    // Gargouillis : bulles ascendantes rapides étagées sur toute la durée
    tone({ type: 'sine', f0: 380, f1: 860 + 280 * w, at: 0.01, dur: 0.1 + 0.08 * w, gain: 0.19 + 0.12 * w, attack: 0.007, pan })
    tone({ type: 'triangle', f0: 560, f1: 1240 + 360 * w, at: 0.06, dur: 0.11 + 0.1 * w, gain: 0.16 + 0.12 * w, attack: 0.007, lp: 3000, pan })
    // Résonance liquide filtrée
    noise({ filter: 'bandpass', f0: 800, f1: 2400 + 600 * w, q: 3.4, dur: 0.12 + 0.24 * w, gain: 0.19 + 0.22 * w, pan })
    if (w > 0.65) {
      tone({ type: 'sine', f0: 150, f1: 92, dur: 0.38, gain: 0.16 * w, attack: 0.012, pan })
      tone({ type: 'sine', f0: 740, f1: 1580, at: 0.13, dur: 0.18, gain: 0.18 * w, attack: 0.008, pan })
      tone({ type: 'sine', f0: 520, f1: 1180, at: 0.22, dur: 0.16, gain: 0.14 * w, attack: 0.008, pan })
    }
  }

  function voiceOverload(p: PlayerId) {
    const pan = playerPan(p)
    if (p === 0) {
      // Terre : trompe qui s'étouffe + éboulement grave terreux
      tone({ type: 'sawtooth', f0: 205, f1: 62, dur: 0.52, gain: 0.22, attack: 0.015, lp: 780, q: 2.0, pan })
      tone({ type: 'triangle', f0: 96, f1: 44, dur: 0.48, gain: 0.2, attack: 0.012, lp: 340, pan })
      noise({ filter: 'bandpass', f0: 460, f1: 140, q: 1.6, dur: 0.48, gain: 0.26, attack: 0.016, pan })
      noise({ filter: 'bandpass', f0: 900, f1: 260, q: 1.8, at: 0.11, dur: 0.14, gain: 0.14, attack: 0.01, pan })
    } else {
      // Eau : gargouillis pressurisés descendants + éclaboussure liquide
      tone({ type: 'sine', f0: 940, f1: 380, dur: 0.14, gain: 0.25, attack: 0.008, pan })
      tone({ type: 'sine', f0: 760, f1: 270, at: 0.09, dur: 0.17, gain: 0.24, attack: 0.008, pan })
      tone({ type: 'triangle', f0: 540, f1: 185, at: 0.19, dur: 0.3, gain: 0.24, attack: 0.01, lp: 1900, pan })
      noise({ filter: 'bandpass', f0: 2100, f1: 520, q: 3.4, dur: 0.46, gain: 0.28, attack: 0.014, pan })
    }
  }

  /** Soupir de défaite discret du champion perdant (joué du côté du perdant). */
  function voiceDefeatSigh(loser: PlayerId, at: number) {
    const pan = playerPan(loser) * 0.75
    if (loser === 0) {
      // Défaite Terre : souffle de trompe qui retombe dans le grave
      tone({ type: 'sawtooth', f0: 174, f1: 86, at, dur: 0.42, gain: 0.11, attack: 0.03, lp: 460, q: 1.8, pan, priority: true })
      noise({ filter: 'lowpass', f0: 360, f1: 120, at, dur: 0.3, gain: 0.08, attack: 0.025, pan, priority: true })
    } else {
      // Défaite Eau : bulles descendantes qui se vident
      tone({ type: 'sine', f0: 680, f1: 250, at, dur: 0.26, gain: 0.1, attack: 0.015, pan, priority: true })
      tone({ type: 'sine', f0: 460, f1: 195, at: at + 0.12, dur: 0.28, gain: 0.08, attack: 0.015, pan, priority: true })
      noise({ filter: 'bandpass', f0: 1350, f1: 420, q: 3.0, at, dur: 0.28, gain: 0.07, attack: 0.02, pan, priority: true })
    }
  }

  /** Victoire de manche ou de match selon le champion gagnant (avec soupir discret du perdant). */
  function voiceVictory(winner: PlayerId, fullMatch: boolean, edgeReason = false) {
    const loser: PlayerId = winner === 0 ? 1 : 0
    const pan = playerPan(winner) * (fullMatch ? 0.45 : 0.55)
    if (winner === 0) {
      // Victoire Terre : appel de trompe stylisé grave et chaleureux (tous les sawtooth terminés < 0.85 s)
      const notes = fullMatch ? [146.83, 185.0, 220.0, 293.66] : [146.83, 220.0, 293.66]
      const step = fullMatch ? 0.12 : 0.11
      const dur = fullMatch ? 0.4 : 0.34
      notes.forEach((f, i) => {
        tone({ type: 'sawtooth', f0: f, at: i * step, dur, gain: 0.16, attack: 0.022, lp: 1050, q: 1.8, pan, priority: true })
        tone({ type: 'triangle', f0: f * 0.5, at: i * step, dur: dur * 0.9, gain: 0.15, attack: 0.02, lp: 420, pan, priority: true })
      })
      if (fullMatch) {
        tone({ type: 'triangle', f0: 293.66, at: 0.48, dur: 0.95, gain: 0.2, attack: 0.04, lp: 1100, priority: true })
        tone({ type: 'triangle', f0: 146.83, at: 0.48, dur: 1.0, gain: 0.2, attack: 0.03, lp: 500, priority: true })
        tone({ type: 'sine', f0: 73.42, at: 0.48, dur: 1.0, gain: 0.24, attack: 0.03, priority: true })
      }
      if (edgeReason) noise({ filter: 'lowpass', f0: 900, f1: 150, dur: 0.36, gain: 0.16, pan, priority: true })
    } else {
      // Victoire Eau : cascade liquide brillante et bulles harmoniques
      const notes = fullMatch ? [329.63, 440.0, 587.33, 783.99, 987.77] : [392.0, 523.25, 783.99]
      const step = fullMatch ? 0.1 : 0.095
      const dur = fullMatch ? 0.5 : 0.34
      notes.forEach((f, i) => {
        tone({ type: 'sine', f0: f * 0.92, f1: f, at: i * step, dur, gain: 0.23, attack: 0.012, pan, priority: true })
        tone({ type: 'triangle', f0: f * 1.5, at: i * step + 0.02, dur: dur * 0.78, gain: 0.12, attack: 0.012, lp: 3400, pan, priority: true })
      })
      // Éclat liquide ascendant
      noise({ filter: 'bandpass', f0: 1100, f1: 3000, q: 3.0, at: 0.04, dur: fullMatch ? 0.75 : 0.38, gain: 0.2, pan, priority: true })
      if (fullMatch) {
        tone({ type: 'sine', f0: 659.25, at: 0.5, dur: 0.95, gain: 0.2, attack: 0.03, priority: true })
        tone({ type: 'sine', f0: 987.77, at: 0.5, dur: 0.95, gain: 0.17, attack: 0.03, priority: true })
        tone({ type: 'sine', f0: 1318.5, at: 0.56, dur: 0.85, gain: 0.11, attack: 0.03, priority: true })
      }
    }
    voiceDefeatSigh(loser, fullMatch ? 0.06 : 0.04)
  }

  // ───────────── Ambiances (3 identités nettement distinctes) ─────────────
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
      src.start(now(), Math.random() * 0.5)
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

    const drone = (freq: number, level: number, type: OscillatorType = 'sine', lfoRate = 0, lfoDepth = 0) => {
      const o = c.createOscillator()
      o.type = type
      o.frequency.value = freq
      const g = c.createGain()
      g.gain.value = level
      o.connect(g)
      g.connect(group)
      o.start(now())
      res.nodes.push(o, g)
      res.sources.push(o)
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

    if (id === 'vonkoro') {
      // Vonkoro (Volta Noire, saison sèche) : clapotis clairs + brise chaude + chœur d'insectes aigus
      layer('bandpass', 720, 1.1, 0.32, 0.24, 0.55)
      layer('bandpass', 2400, 1.2, 0.18, 0.13, 0.45)
      layer('bandpass', 4300, 2.8, 0.14, 3.2, 0.5)
    } else if (id === 'bassam') {
      // Grand-Bassam (front de lagune/océan au couchant) : houle ample + écume rythmée + brise marine
      layer('lowpass', 300, 0.7, 0.34, 0.14, 0.65)
      layer('bandpass', 880, 1.1, 0.38, 0.14, 0.72)
      layer('bandpass', 1650, 2.6, 0.11, 0.09, 0.7)
    } else {
      // Lagune Ébrié (nuit face au Plateau) : bourdonnement électrique urbain grave + reflet nocturne harmonique
      drone(73.42, 0.12, 'sine')
      drone(73.95, 0.11, 'sine')
      drone(110.0, 0.055, 'triangle', 0.07, 0.35)
      drone(293.66, 0.022, 'sine', 0.09, 0.5)
      layer('lowpass', 210, 0.6, 0.16, 0.05, 0.35)
    }
    return { id, gain: group, res, nextSpark: now() + 0.9 }
  }

  function spark(a: Ambience) {
    const r = Math.random()
    const pan = (r - 0.5) * 1.1
    if (a.id === 'vonkoro') {
      // Stridulations sèches d'insectes de rive
      const f = 3400 + r * 1400
      for (let i = 0; i < 3; i++) {
        tone({ type: 'sine', f0: f, f1: f * 1.04, at: i * 0.065, dur: 0.032, gain: 0.075, attack: 0.005, pan, bus: 'amb' })
      }
      a.nextSpark = now() + 0.7 + Math.random() * 1.8
    } else if (a.id === 'bassam') {
      // Souffle de brise marine & clapot d'écume
      const f = 680 + r * 380
      tone({ type: 'sine', f0: f, f1: f * 0.72, dur: 0.18, gain: 0.07, attack: 0.025, pan, bus: 'amb' })
      noise({ filter: 'bandpass', f0: 1400, f1: 720, q: 2.0, dur: 0.35, gain: 0.08, attack: 0.04, pan, bus: 'amb' })
      a.nextSpark = now() + 1.3 + Math.random() * 2.4
    } else {
      // Reflet harmonique lointain de la lagune nocturne
      const f = r < 0.5 ? 440 : 329.63
      tone({ type: 'sine', f0: f, dur: 1.1, gain: 0.06, attack: 0.09, pan, bus: 'amb' })
      tone({ type: 'sine', f0: f * 1.5, at: 0.06, dur: 0.85, gain: 0.03, attack: 0.08, pan, bus: 'amb' })
      a.nextSpark = now() + 2.2 + Math.random() * 3.0
    }
  }

  function retireAmbience(a: Ambience) {
    const t = now()
    a.gain.gain.setTargetAtTime(0, t, 0.3)
    a.gain.gain.linearRampToValueAtTime(0, t + 1.85)
    a.res.end = t + 2.0
    for (const s of a.res.sources) {
      s.onended = null
      try {
        s.stop(t + 1.9)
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
    ambience.gain.gain.setTargetAtTime(1, now(), 0.5)
  }

  // ───────────── Événements ─────────────
  const arpeggio = (notes: number[], step: number, dur: number, gain: number, pan?: number, priority = false) =>
    notes.forEach((f, i) => tone({ type: 'triangle', f0: f, at: i * step, dur, gain, pan, priority, attack: 0.01, lp: 3600 }))

  function onEvent(e: GameEvent) {
    if (!ctx) return
    switch (e.type) {
      case 'paused':
        stopLoop(0)
        stopLoop(1)
        cueAfterPause = true
        nextTension = 0
        tensionActive = false
        return
      case 'resumed':
        cueAfterPause = true
        return
      case 'charge-cancel':
      case 'push':
      case 'overload':
      case 'feint':
        stopLoop(e.player)
        break
      case 'echo-scheduled':
      case 'echo-fired':
      case 'echo-reversed':
      case 'echo-dissipated':
        echoCue = null
        cueAfterPause = false
        break
      case 'round-start':
        echoCue = null
        cueAfterPause = false
        break
      case 'round-over':
      case 'match-over':
        stopLoop(0)
        stopLoop(1)
        echoCue = null
        cueAfterPause = false
        nextTension = 0
        tensionActive = false
        break
      default:
        break
    }
    if (silent()) return
    switch (e.type) {
      case 'countdown': {
        const f = 392 * Math.pow(2, ((3 - e.value) * 2) / 12)
        tone({ type: 'sine', f0: f, dur: 0.18, gain: 0.24, attack: 0.008 })
        tone({ type: 'triangle', f0: f * 0.5, dur: 0.16, gain: 0.12, attack: 0.008, lp: 1200 })
        break
      }
      case 'round-start':
        tone({ type: 'sawtooth', f0: 293.66, f1: 587.33, dur: 0.42, gain: 0.16, attack: 0.014, lp: 2400 })
        tone({ type: 'triangle', f0: 440, f1: 880, dur: 0.4, gain: 0.12, attack: 0.014, lp: 3200 })
        tone({ type: 'sine', f0: 1174.66, at: 0.14, dur: 0.34, gain: 0.13, attack: 0.012 })
        noise({ filter: 'bandpass', f0: 900, f1: 3600, q: 1.4, dur: 0.34, gain: 0.14 })
        break
      case 'charge-start': {
        const pan = playerPan(e.player)
        if (e.player === 0) {
          tone({ type: 'triangle', f0: 190, f1: 260, dur: 0.065, gain: 0.18, attack: 0.006, lp: 900, pan })
        } else {
          tone({ type: 'sine', f0: 440, f1: 640, dur: 0.065, gain: 0.18, attack: 0.006, pan })
        }
        break
      }
      case 'charge-cancel': {
        const pan = playerPan(e.player)
        if (e.player === 0) {
          tone({ type: 'triangle', f0: 280, f1: 140, dur: 0.11, gain: 0.16, attack: 0.006, lp: 800, pan })
        } else {
          tone({ type: 'sine', f0: 520, f1: 280, dur: 0.11, gain: 0.16, attack: 0.006, pan })
        }
        break
      }
      case 'echo-armed': {
        const pan = playerPan(e.player)
        const root = e.player === 0 ? 880 : 1046.5
        tone({ type: 'sine', f0: root, dur: 0.19, gain: 0.2, attack: 0.008, pan })
        tone({ type: 'sine', f0: root * 1.5, at: 0.065, dur: 0.24, gain: 0.16, attack: 0.008, pan })
        break
      }
      case 'push': {
        const w = clamp01(e.power)
        const pan = playerPan(e.player)
        if (e.player === 0) voiceTerrePush(w, pan)
        else voiceEauPush(w, pan)
        break
      }
      case 'overload':
        voiceOverload(e.player)
        break
      case 'feint': {
        const pan = playerPan(e.player)
        tone({ type: 'triangle', f0: 660, f1: 1380, dur: 0.075, gain: 0.18, attack: 0.006, lp: 3000, pan })
        tone({ type: 'triangle', f0: 1380, f1: 480, at: 0.07, dur: 0.1, gain: 0.16, attack: 0.006, lp: 2400, pan })
        noise({ filter: 'bandpass', f0: 2800, f1: 1400, q: 2.0, dur: 0.09, gain: 0.08, pan })
        break
      }
      case 'parry-start': {
        const pan = playerPan(e.player)
        tone({ type: 'sine', f0: 1180, dur: 0.34, gain: 0.18, attack: 0.006, pan })
        tone({ type: 'sine', f0: 1770, dur: 0.28, gain: 0.12, attack: 0.006, pan })
        tone({ type: 'triangle', f0: 2560, dur: 0.18, gain: 0.08, attack: 0.006, lp: 4500, pan })
        noise({ filter: 'bandpass', f0: 3600, f1: 2200, q: 2.0, dur: 0.055, gain: 0.14, attack: 0.005, pan })
        break
      }
      case 'parry-miss': {
        const pan = playerPan(e.player)
        const timing: ParryTiming = e.timing ?? 'none'
        if (timing === 'early') {
          // Trop tôt : montée coupée net
          tone({ type: 'triangle', f0: 420, f1: 760, dur: 0.095, gain: 0.22, attack: 0.005, lp: 2400, pan })
          tone({ type: 'sine', f0: 630, f1: 1120, dur: 0.075, gain: 0.14, attack: 0.005, pan })
          noise({ filter: 'bandpass', f0: 1800, f1: 2600, q: 2.5, at: 0.06, dur: 0.032, gain: 0.11, attack: 0.004, pan })
        } else if (timing === 'late') {
          // Trop tard : descente sourde
          tone({ type: 'sine', f0: 210, f1: 78, dur: 0.22, gain: 0.26, attack: 0.008, pan })
          tone({ type: 'triangle', f0: 290, f1: 110, dur: 0.18, gain: 0.13, attack: 0.008, lp: 580, pan })
          noise({ filter: 'lowpass', f0: 360, f1: 120, q: 0.9, dur: 0.14, gain: 0.14, attack: 0.008, pan })
        } else {
          // Aucun écho : petit souffle neutre
          noise({ filter: 'bandpass', f0: 950, f1: 720, q: 1.3, dur: 0.11, gain: 0.18, attack: 0.012, pan })
          tone({ type: 'sine', f0: 340, f1: 310, dur: 0.09, gain: 0.09, attack: 0.012, lp: 700, pan })
        }
        break
      }
      case 'echo-scheduled': {
        const pan = playerPan(e.player)
        const base = e.player === 0 ? 392 : 493.88
        tone({ type: 'sine', f0: base, f1: base * 2, dur: 0.24, gain: 0.22, attack: 0.008, pan })
        tone({ type: 'sine', f0: base * 2, at: 0.2, dur: 0.28, gain: 0.15, attack: 0.008, pan })
        tone({ type: 'sine', f0: base * 2, at: 0.4, dur: 0.3, gain: 0.09, attack: 0.01, pan })
        break
      }
      case 'echo-refused': {
        const pan = playerPan(e.player)
        tone({ type: 'square', f0: 185, dur: 0.065, gain: 0.18, attack: 0.006, lp: 720, pan })
        tone({ type: 'square', f0: 145, at: 0.065, dur: 0.08, gain: 0.16, attack: 0.006, lp: 620, pan })
        break
      }
      case 'echo-fired': {
        const pan = e.dir * 0.5
        const w = clamp01(e.power)
        noise({ filter: 'bandpass', f0: 360, f1: 2400, q: 1.5, dur: 0.42, gain: 0.2 + 0.18 * w, pan })
        tone({ type: 'sine', f0: 185, f1: 44, dur: 0.48, gain: 0.24 + 0.26 * w, attack: 0.008, pan })
        tone({ type: 'sawtooth', f0: 380, f1: 1120, dur: 0.28, gain: 0.09, attack: 0.01, lp: 2200, pan })
        break
      }
      case 'echo-reversed': {
        // Le son le plus gratifiant : impact profond, renversement lumineux, arpège triomphant et signature du champion.
        const pan = e.dir * 0.32
        tone({ type: 'sine', f0: 132, f1: 44, dur: 0.72, gain: 0.56, attack: 0.007, priority: true })
        tone({ type: 'sine', f0: 1320, f1: 2480, dur: 0.12, gain: 0.22, attack: 0.005, pan })
        tone({ type: 'sawtooth', f0: 220, f1: 880, at: 0.015, dur: 0.36, gain: 0.13, attack: 0.012, lp: 2600, pan })
        arpeggio([349.23, 440.0, 523.25, 698.46], 0.062, 0.58, 0.27, pan, true)
        tone({ type: 'sine', f0: 1046.5, at: 0.2, dur: 0.72, gain: 0.21, attack: 0.015, pan: -pan * 0.6 })
        tone({ type: 'sine', f0: 1396.91, at: 0.26, dur: 0.76, gain: 0.17, attack: 0.018, pan })
        noise({ filter: 'bandpass', f0: 1600, f1: 4200, q: 1.8, at: 0.08, dur: 0.82, gain: 0.17, attack: 0.025 })
        // Couleur du champion qui réussit le renversement
        if (e.player === 0) {
          tone({ type: 'sawtooth', f0: 174.61, f1: 261.63, at: 0.04, dur: 0.42, gain: 0.15, attack: 0.02, lp: 960, pan })
        } else {
          tone({ type: 'sine', f0: 587.33, f1: 1174.66, at: 0.05, dur: 0.26, gain: 0.17, attack: 0.01, pan })
        }
        break
      }
      case 'echo-dissipated':
        tone({ type: 'sine', f0: 760, f1: 200, dur: 0.34, gain: 0.18, attack: 0.008, lp: 1400, pan: playerPan(e.player) })
        noise({ filter: 'bandpass', f0: 1100, f1: 280, q: 1.6, dur: 0.3, gain: 0.1, pan: playerPan(e.player) })
        break
      case 'overtime':
        tone({ type: 'triangle', f0: 587.33, dur: 0.11, gain: 0.22, attack: 0.007, lp: 2600 })
        tone({ type: 'sawtooth', f0: 293.66, dur: 0.12, gain: 0.12, attack: 0.008, lp: 1200 })
        tone({ type: 'triangle', f0: 880, at: 0.13, dur: 0.22, gain: 0.24, attack: 0.008, lp: 3200 })
        tone({ type: 'sine', f0: 440, at: 0.13, dur: 0.26, gain: 0.16, attack: 0.01 })
        break
      case 'round-over': {
        if (e.winner === null) {
          tone({ type: 'triangle', f0: 392, dur: 0.28, gain: 0.18, attack: 0.012, lp: 1800 })
          tone({ type: 'triangle', f0: 349.23, at: 0.22, dur: 0.38, gain: 0.18, attack: 0.012, lp: 1600 })
        } else {
          voiceVictory(e.winner, false, e.reason === 'edge')
        }
        break
      }
      case 'match-over': {
        if (e.winner === null) {
          tone({ type: 'triangle', f0: 293.66, dur: 0.36, gain: 0.19, attack: 0.016, lp: 1400, priority: true })
          tone({ type: 'triangle', f0: 261.63, at: 0.32, dur: 0.42, gain: 0.18, attack: 0.016, lp: 1300, priority: true })
          tone({ type: 'sine', f0: 220, at: 0.64, dur: 0.65, gain: 0.2, attack: 0.02, priority: true })
          tone({ type: 'sine', f0: 146.83, at: 0.64, dur: 0.65, gain: 0.15, attack: 0.02, priority: true })
        } else {
          voiceVictory(e.winner, true, false)
        }
        break
      }
      default:
        break
    }
  }

  function ui(sound: 'tap' | 'back' | 'unlock') {
    if (!ctx || silent()) return
    if (sound === 'tap') tone({ type: 'triangle', f0: 880, dur: 0.048, gain: 0.15, attack: 0.005, lp: 3000 })
    else if (sound === 'back') tone({ type: 'triangle', f0: 660, f1: 420, dur: 0.08, gain: 0.15, attack: 0.005, lp: 2400 })
    else {
      tone({ type: 'sine', f0: 523.25, dur: 0.18, gain: 0.17, attack: 0.008 })
      tone({ type: 'sine', f0: 783.99, at: 0.08, dur: 0.22, gain: 0.17, attack: 0.008 })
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
      updateEchoCues(state)
      updateTension(state)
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
      cueAfterPause = true
      nextTension = 0
      tensionActive = false
      for (const v of [...voices, ...fading]) kill(v)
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
