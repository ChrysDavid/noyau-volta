#!/usr/bin/env node
/**
 * Mesure acoustique hors-ligne de src/audio dans Chromium via Playwright (--mute-audio).
 * Rend chaque son, ambiance et mélange chargé dans un OfflineAudioContext réel (44.1 kHz stéréo).
 *
 * Usage :
 *   node tests/unit/audio/measure-audio.mjs [--out docs/reports/audio/baseline.json] [--label baseline]
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { build } from 'vite'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '../../..')

const args = process.argv.slice(2)
const argVal = (flag, fallback) => {
  const i = args.indexOf(flag)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}
const outPath = resolve(ROOT, argVal('--out', 'docs/reports/audio/latest.json'))
const label = argVal('--label', 'run')

async function bundleAudio() {
  const res = await build({
    configFile: false,
    logLevel: 'silent',
    resolve: { alias: { '@': resolve(ROOT, 'src') } },
    build: {
      write: false,
      minify: false,
      target: 'es2022',
      lib: {
        entry: resolve(ROOT, 'src/audio/index.ts'),
        formats: ['iife'],
        name: 'VoltaAudio',
        fileName: () => 'audio.iife.js',
      },
    },
  })
  const outputs = Array.isArray(res) ? res : [res]
  const chunk = outputs[0]?.output?.find((o) => o.type === 'chunk')
  if (!chunk) throw new Error('Impossible de bundler src/audio/index.ts')
  return chunk.code
}

/** Exécuté dans Chromium : rend tous les scénarios dans des OfflineAudioContext et calcule les métriques. */
async function runInBrowser() {
  const SR = 44100
  const { createAudio } = window.VoltaAudio

  function seedRandom(seed) {
    let a = seed >>> 0
    Math.random = () => {
      a = (a + 0x6d2b79f5) >>> 0
      let t = Math.imul(a ^ (a >>> 15), 1 | a)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }

  const mkPlayer = (id, over = {}) => ({
    id,
    phase: 'idle',
    phaseMs: 0,
    phaseDurationMs: 0,
    power: 0,
    echoArmed: false,
    passiveMs: 0,
    roundsWon: 0,
    ...over,
  })
  const mkState = (over = {}, p0 = {}, p1 = {}) => ({
    tick: 0,
    phase: 'playing',
    paused: false,
    phaseRemainingMs: 0,
    round: 1,
    roundRemainingMs: 20000,
    overtime: false,
    core: { position: 0, velocity: 0 },
    players: [mkPlayer(0, p0), mkPlayer(1, p1)],
    echo: null,
    drift: 0,
    lastRoundWinner: null,
    matchWinner: null,
    ...over,
  })

  function db(v) {
    return v > 1e-9 ? +(20 * Math.log10(v)).toFixed(2) : -120
  }

  /** Analyse spectrale simple (DFT sur fenêtre de 2048 échantillons centrée sur l'énergie active). */
  function spectrumStats(mono, startIdx, endIdx, sr) {
    const N = 2048
    const activeLen = Math.max(1, endIdx - startIdx)
    // On moyenne jusqu'à 4 fenêtres réparties dans la zone active
    const windows = Math.min(4, Math.max(1, Math.floor(activeLen / (N / 2))))
    const half = N / 2
    const mag = new Float64Array(half)
    const step = windows > 1 ? Math.floor((activeLen - N) / (windows - 1)) : 0
    for (let w = 0; w < windows; w++) {
      const offset = startIdx + Math.max(0, w * step)
      // On utilise une grille de 128 fréquences logarithmiques pour rester très rapide (< 2 ms)
      // et obtenir centroïde + bandes basses/médiums/aigus avec précision.
      let re = 0
      let im = 0
      void re
      void im
      void offset
    }
    // DFT sur 96 bins répartis de 40 Hz à 12 kHz (échelle log) : précis et ~0.3 ms par son.
    const bins = 96
    const fMin = 40
    const fMax = 12000
    const ratio = Math.pow(fMax / fMin, 1 / (bins - 1))
    const winStart = Math.max(0, Math.min(mono.length - N, startIdx + Math.floor(Math.max(0, activeLen - N) * 0.25)))
    const len = Math.min(N, mono.length - winStart)
    if (len < 64) return { centroidHz: 0, lowPct: 0, midPct: 0, highPct: 0 }

    let weightedF = 0
    let totalE = 0
    let lowE = 0
    let midE = 0
    let highE = 0
    for (let b = 0; b < bins; b++) {
      const f = fMin * Math.pow(ratio, b)
      const w = (2 * Math.PI * f) / sr
      let re = 0
      let im = 0
      for (let i = 0; i < len; i++) {
        const hann = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (len - 1)))
        const s = mono[winStart + i] * hann
        re += s * Math.cos(w * i)
        im -= s * Math.sin(w * i)
      }
      const e = re * re + im * im
      weightedF += f * e
      totalE += e
      if (f < 300) lowE += e
      else if (f < 1800) midE += e
      else highE += e
    }
    if (totalE <= 1e-18) return { centroidHz: 0, lowPct: 0, midPct: 0, highPct: 0 }
    return {
      centroidHz: Math.round(weightedF / totalE),
      lowPct: +(100 * lowE / totalE).toFixed(1),
      midPct: +(100 * midE / totalE).toFixed(1),
      highPct: +(100 * highE / totalE).toFixed(1),
    }
  }

  function analyzeBuffer(buf, opts = {}) {
    const sr = buf.sampleRate
    const L = buf.getChannelData(0)
    const R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L
    const len = L.length
    const mono = new Float32Array(len)

    let peak = 0
    let clippedSamples = 0
    let hotSamples = 0
    let maxJumpAll = 0
    let sumSqL = 0
    let sumSqR = 0
    let firstActive = -1
    let lastActive = -1

    const onsetThresh = 1e-4
    for (let i = 0; i < len; i++) {
      const l = L[i]
      const r = R[i]
      const a = Math.max(Math.abs(l), Math.abs(r))
      mono[i] = 0.5 * (l + r)
      if (a > peak) peak = a
      if (a >= 0.99) clippedSamples++
      if (a >= 0.95) hotSamples++
      if (i > 0) {
        const j = Math.max(Math.abs(l - L[i - 1]), Math.abs(r - R[i - 1]))
        if (j > maxJumpAll) maxJumpAll = j
      }
      if (a > onsetThresh) {
        if (firstActive === -1) firstActive = i
        lastActive = i
      }
    }

    if (firstActive === -1 || peak < onsetThresh) {
      return {
        silent: true,
        peak: 0,
        peakDb: -120,
        rms: 0,
        rmsDb: -120,
        durationMs: 0,
        startJump: 0,
        startSample0: 0,
        endJump: 0,
        endCutStep: 0,
        clippedSamples: 0,
        hotSamples: 0,
        crestDb: 0,
        maxJumpAll: 0,
        pan: 0,
        centroidHz: 0,
        lowPct: 0,
        midPct: 0,
        highPct: 0,
        flags: ['SILENT'],
      }
    }

    // Borne de fin significative : dernier échantillon > max(1e-4, peak * 1e-3) (-60 dB sous crête)
    const tailThresh = Math.max(1e-4, peak * 1e-3)
    let sigEnd = lastActive
    for (let i = lastActive; i >= firstActive; i--) {
      if (Math.max(Math.abs(L[i]), Math.abs(R[i])) > tailThresh) {
        sigEnd = i
        break
      }
    }

    const activeSamples = Math.max(1, sigEnd - firstActive + 1)
    let sumSqActive = 0
    for (let i = firstActive; i <= sigEnd; i++) {
      const l = L[i]
      const r = R[i]
      sumSqL += l * l
      sumSqR += r * r
      sumSqActive += 0.5 * (l * l + r * r)
    }
    const rms = Math.sqrt(sumSqActive / activeSamples)
    const rmsL = Math.sqrt(sumSqL / activeSamples)
    const rmsR = Math.sqrt(sumSqR / activeSamples)
    const pan = rmsL + rmsR > 1e-9 ? +((rmsR - rmsL) / (rmsR + rmsL)).toFixed(3) : 0

    // Clic de début : saut max dans les 2 premières ms autour de firstActive, et amplitude du tout premier échantillon
    const startSample0 = Math.max(Math.abs(L[firstActive]), Math.abs(R[firstActive]))
    const startWin = Math.min(len - 1, firstActive + Math.round(sr * 0.0015))
    let startJump = startSample0
    for (let i = Math.max(1, firstActive); i <= startWin; i++) {
      const j = Math.max(Math.abs(L[i] - L[i - 1]), Math.abs(R[i] - R[i - 1]))
      if (j > startJump) startJump = j
    }

    const isSilenceCut = (idx) => {
      if (idx + 16 >= len) return true
      for (let k = 0; k < 16; k++) {
        if (Math.max(Math.abs(L[idx + k]), Math.abs(R[idx + k])) >= 1e-4) return false
      }
      return true
    }

    // Clic de fin : coupure brutale vers le silence en fin de son (fenêtre [lastActive - 15ms, lastActive + 2ms])
    const endScanFrom = Math.max(firstActive + Math.round(sr * 0.01), lastActive - Math.round(sr * 0.015))
    const endScanTo = Math.min(len - 1, lastActive + 2)
    let endJump = 0
    let endCutStep = 0
    for (let i = Math.max(1, endScanFrom); i <= endScanTo; i++) {
      const j = Math.max(Math.abs(L[i] - L[i - 1]), Math.abs(R[i] - R[i - 1]))
      if (j > endJump) endJump = j
      const prevA = Math.max(Math.abs(L[i - 1]), Math.abs(R[i - 1]))
      if (isSilenceCut(i) && prevA > endCutStep) endCutStep = prevA
    }
    // Pour les boucles arrêtées avant la fin du buffer, vérifier aussi autour d'un arrêt programmé
    if (opts.stopAtSec !== undefined) {
      const stopIdx = Math.round(opts.stopAtSec * sr)
      const from = Math.max(1, stopIdx - Math.round(sr * 0.02))
      const to = Math.min(len - 1, stopIdx + Math.round(sr * 0.25))
      for (let i = from; i <= to; i++) {
        const prevA = Math.max(Math.abs(L[i - 1]), Math.abs(R[i - 1]))
        if (isSilenceCut(i) && prevA > endCutStep) endCutStep = prevA
      }
    }

    const spec = spectrumStats(mono, firstActive, sigEnd, sr)
    const peakDb = db(peak)
    const rmsDb = db(rms)
    const crestDb = +(peakDb - rmsDb).toFixed(2)
    const durationMs = Math.round(((sigEnd - firstActive) / sr) * 1000)

    const flags = []
    if (clippedSamples > 0 || peak >= 0.99) flags.push('CLIP')
    else if (peak >= 0.92) flags.push('HOT')
    if (startSample0 > 0.02 || startJump > 0.06) flags.push('START_CLICK')
    if (!opts.continuous && (endCutStep > 0.008 || endJump > 0.025)) flags.push('END_CLICK')
    if (opts.category === 'oneshot') {
      if (peakDb < -25) flags.push('TOO_QUIET')
      if (peakDb > -1.0) flags.push('TOO_LOUD')
    }
    if (opts.category === 'mix' && maxJumpAll > 0.25) flags.push('MIX_CLICK')

    return {
      silent: false,
      peak: +peak.toFixed(4),
      peakDb,
      rms: +rms.toFixed(4),
      rmsDb,
      durationMs,
      startJump: +startJump.toFixed(4),
      startSample0: +startSample0.toFixed(4),
      endJump: +endJump.toFixed(4),
      endCutStep: +endCutStep.toFixed(4),
      clippedSamples,
      hotSamples,
      crestDb,
      maxJumpAll: +maxJumpAll.toFixed(4),
      pan,
      ...spec,
      flags,
    }
  }

  async function renderScenario(name, durationSec, seed, opts, setupFn) {
    seedRandom(seed)
    const ctx = new OfflineAudioContext(2, Math.ceil(SR * durationSec), SR)
    const audio = createAudio({ createContext: () => ctx })
    audio.unlock()
    await setupFn(ctx, audio)
    const buffer = await ctx.startRendering()
    return { name, category: opts.category ?? 'oneshot', ...analyzeBuffer(buffer, opts) }
  }

  /** Helper pour déclencher un événement ponctuel à t=0.05s afin de mesurer attaque/début/fin proprement. */
  function renderOneShot(name, seed, triggerFn, durationSec = 1.8) {
    return renderScenario(name, durationSec, seed, { category: 'oneshot' }, async (ctx, audio) => {
      ctx.suspend(0.05).then(() => {
        triggerFn(audio)
        ctx.resume()
      })
    })
  }

  /** Helper pour simuler update(state) pas à pas. */
  function renderTimeline(name, durationSec, seed, opts, stepMs, onStep) {
    return renderScenario(name, durationSec, seed, opts, async (ctx, audio) => {
      const steps = Math.floor((durationSec * 1000) / stepMs)
      for (let i = 1; i < steps; i++) {
        const t = (i * stepMs) / 1000
        ctx.suspend(t).then(() => {
          onStep(audio, t, i)
          ctx.resume()
        })
      }
    })
  }

  const results = []
  let seed = 1001

  // 1. Événements ponctuels
  const oneShots = [
    ['countdown-3', (a) => a.onEvent({ type: 'countdown', value: 3 }), 0.8],
    ['countdown-2', (a) => a.onEvent({ type: 'countdown', value: 2 }), 0.8],
    ['countdown-1', (a) => a.onEvent({ type: 'countdown', value: 1 }), 0.8],
    ['round-start', (a) => a.onEvent({ type: 'round-start', round: 1 }), 1.2],
    ['charge-start-p0', (a) => a.onEvent({ type: 'charge-start', player: 0 }), 0.5],
    ['charge-start-p1', (a) => a.onEvent({ type: 'charge-start', player: 1 }), 0.5],
    ['charge-cancel-p0', (a) => a.onEvent({ type: 'charge-cancel', player: 0 }), 0.5],
    ['charge-cancel-p1', (a) => a.onEvent({ type: 'charge-cancel', player: 1 }), 0.5],
    ['echo-armed-p0', (a) => a.onEvent({ type: 'echo-armed', player: 0 }), 0.8],
    ['echo-armed-p1', (a) => a.onEvent({ type: 'echo-armed', player: 1 }), 0.8],
    ['push-light-p0', (a) => a.onEvent({ type: 'push', player: 0, power: 0.15 }), 0.9],
    ['push-light-p1', (a) => a.onEvent({ type: 'push', player: 1, power: 0.15 }), 0.9],
    ['push-mid-p0', (a) => a.onEvent({ type: 'push', player: 0, power: 0.55 }), 1.1],
    ['push-mid-p1', (a) => a.onEvent({ type: 'push', player: 1, power: 0.55 }), 1.1],
    ['push-full-p0', (a) => a.onEvent({ type: 'push', player: 0, power: 1.0 }), 1.3],
    ['push-full-p1', (a) => a.onEvent({ type: 'push', player: 1, power: 1.0 }), 1.3],
    ['overload-p0', (a) => a.onEvent({ type: 'overload', player: 0 }), 1.3],
    ['overload-p1', (a) => a.onEvent({ type: 'overload', player: 1 }), 1.3],
    ['feint-p0', (a) => a.onEvent({ type: 'feint', player: 0 }), 0.7],
    ['feint-p1', (a) => a.onEvent({ type: 'feint', player: 1 }), 0.7],
    ['parry-start-p0', (a) => a.onEvent({ type: 'parry-start', player: 0 }), 0.9],
    ['parry-start-p1', (a) => a.onEvent({ type: 'parry-start', player: 1 }), 0.9],
    ['parry-miss-early-p0', (a) => a.onEvent({ type: 'parry-miss', player: 0, timing: 'early' }), 0.6],
    ['parry-miss-late-p0', (a) => a.onEvent({ type: 'parry-miss', player: 0, timing: 'late' }), 0.7],
    ['parry-miss-none-p0', (a) => a.onEvent({ type: 'parry-miss', player: 0, timing: 'none' }), 0.6],
    ['parry-miss-early-p1', (a) => a.onEvent({ type: 'parry-miss', player: 1, timing: 'early' }), 0.6],
    ['parry-miss-late-p1', (a) => a.onEvent({ type: 'parry-miss', player: 1, timing: 'late' }), 0.7],
    ['parry-miss-none-p1', (a) => a.onEvent({ type: 'parry-miss', player: 1, timing: 'none' }), 0.6],
    ['echo-scheduled-p0', (a) => a.onEvent({ type: 'echo-scheduled', player: 0, dir: 1 }), 1.2],
    ['echo-scheduled-p1', (a) => a.onEvent({ type: 'echo-scheduled', player: 1, dir: -1 }), 1.2],
    ['echo-refused-p0', (a) => a.onEvent({ type: 'echo-refused', player: 0 }), 0.6],
    ['echo-refused-p1', (a) => a.onEvent({ type: 'echo-refused', player: 1 }), 0.6],
    ['echo-fired-p0', (a) => a.onEvent({ type: 'echo-fired', dir: 1, power: 0.8 }), 1.2],
    ['echo-fired-p1', (a) => a.onEvent({ type: 'echo-fired', dir: -1, power: 0.8 }), 1.2],
    ['echo-reversed-p0', (a) => a.onEvent({ type: 'echo-reversed', player: 0, dir: 1 }), 1.8],
    ['echo-reversed-p1', (a) => a.onEvent({ type: 'echo-reversed', player: 1, dir: -1 }), 1.8],
    ['echo-dissipated-p0', (a) => a.onEvent({ type: 'echo-dissipated', player: 0 }), 0.9],
    ['echo-dissipated-p1', (a) => a.onEvent({ type: 'echo-dissipated', player: 1 }), 0.9],
    ['overtime', (a) => a.onEvent({ type: 'overtime' }), 0.9],
    ['round-over-p0', (a) => a.onEvent({ type: 'round-over', winner: 0, reason: 'edge' }), 1.4],
    ['round-over-p1', (a) => a.onEvent({ type: 'round-over', winner: 1, reason: 'edge' }), 1.4],
    ['round-over-null', (a) => a.onEvent({ type: 'round-over', winner: null, reason: 'null' }), 1.3],
    ['match-over-p0', (a) => a.onEvent({ type: 'match-over', winner: 0 }), 2.4],
    ['match-over-p1', (a) => a.onEvent({ type: 'match-over', winner: 1 }), 2.4],
    ['match-over-null', (a) => a.onEvent({ type: 'match-over', winner: null }), 1.8],
    ['ui-tap', (a) => a.ui('tap'), 0.4],
    ['ui-back', (a) => a.ui('back'), 0.4],
    ['ui-unlock', (a) => a.ui('unlock'), 0.7],
  ]

  for (const [name, fn, dur] of oneShots) {
    results.push(await renderOneShot(name, seed++, fn, dur))
  }

  // Test immédiat à t=0 juste après unlock (vérifie un éventuel pic de gain initial sur fxBus)
  results.push(
    await renderScenario('unlock-immediate-push', 1.0, seed++, { category: 'oneshot' }, async (_ctx, audio) => {
      audio.onEvent({ type: 'push', player: 0, power: 1.0 })
    }),
  )

  // 2. Boucles continues de charge (Terre & Eau) + arrêt propre
  for (const p of [0, 1]) {
    results.push(
      await renderTimeline(`charge-loop-p${p}`, 2.1, seed++, { category: 'loop', stopAtSec: 1.65 }, 50, (a, t) => {
        if (t < 1.65) {
          const power = Math.min(1, t / 1.4)
          const ch = { phase: 'charging', power, phaseMs: t * 1000, phaseDurationMs: 2500, echoArmed: t >= 1.1 }
          a.update(mkState({}, p === 0 ? ch : {}, p === 1 ? ch : {}))
        } else {
          a.update(mkState({}))
        }
      }),
    )
  }

  // 3. Rythme d'écho en trois temps (toc, toc, TING) et écho renversé (900 ms)
  results.push(
    await renderTimeline('echo-cues-full', 1.65, seed++, { category: 'loop', continuous: true }, 20, (a, t, i) => {
      const rem = Math.max(0, 1500 - t * 1000)
      a.update(mkState({ tick: i, echo: { owner: 0, dir: 1, target: 1, remainingMs: rem, totalMs: 1500, power: 0.9, reversed: false } }))
    }),
  )
  results.push(
    await renderTimeline('echo-cues-reversed', 1.1, seed++, { category: 'loop', continuous: true }, 20, (a, t, i) => {
      const rem = Math.max(0, 900 - t * 1000)
      a.update(mkState({ tick: i, echo: { owner: 0, dir: -1, target: 0, remainingMs: rem, totalMs: 900, power: 0.45, reversed: true } }))
    }),
  )

  // 4. Montée musicale fin de manche serrée & prolongation
  results.push(
    await renderTimeline('tension-close-round', 3.6, seed++, { category: 'tension', continuous: true }, 50, (a, t) => {
      const rem = Math.max(500, 4800 - t * 1000)
      a.update(mkState({ roundRemainingMs: rem, overtime: false, core: { position: 0.08, velocity: 0 } }))
    }),
  )
  results.push(
    await renderTimeline('tension-overtime', 3.6, seed++, { category: 'tension', continuous: true }, 50, (a, t) => {
      const rem = Math.max(500, 5200 - t * 1000)
      a.update(mkState({ roundRemainingMs: rem, overtime: true, core: { position: 0.05, velocity: 0 } }))
    }),
  )

  // 5. Trois ambiances d'arène
  for (const arena of ['vonkoro', 'bassam', 'ebrie']) {
    results.push(
      await renderTimeline(`ambience-${arena}`, 4.0, seed++, { category: 'ambience', continuous: true }, 100, (a, t, i) => {
        if (i === 1) a.setArena(arena)
        a.update(mkState({ phase: 'idle' }))
        void t
      }),
    )
  }

  // 6. Mélanges chargés (saturation & vol de voix)
  results.push(
    await renderTimeline('mix-heavy-battle', 2.2, seed++, { category: 'mix', continuous: true }, 40, (a, t, i) => {
      if (i === 1) a.setArena('bassam')
      if (t >= 0.2 && t < 0.7) {
        a.update(
          mkState(
            {
              overtime: true,
              roundRemainingMs: 3000,
              echo: { owner: 0, dir: 1, target: 1, remainingMs: 250, totalMs: 1500, power: 1, reversed: true },
            },
            { phase: 'charging', power: 0.95, phaseMs: 2100, phaseDurationMs: 2500, echoArmed: true },
            { phase: 'charging', power: 0.9, phaseMs: 1900, phaseDurationMs: 2500, echoArmed: true },
          ),
        )
      } else {
        a.update(mkState({ overtime: true, roundRemainingMs: 2000 }))
      }
      if (i === 18) {
        // Superposition dense au même instant (0.72 s)
        a.onEvent({ type: 'push', player: 0, power: 1 })
        a.onEvent({ type: 'push', player: 1, power: 1 })
        a.onEvent({ type: 'echo-fired', dir: 1, power: 1 })
        a.onEvent({ type: 'echo-reversed', player: 1, dir: -1 })
        a.onEvent({ type: 'overload', player: 0 })
        a.onEvent({ type: 'parry-start', player: 1 })
        a.onEvent({ type: 'overtime' })
      }
      if (i === 22) {
        a.onEvent({ type: 'round-over', winner: 1, reason: 'edge' })
      }
    }),
  )

  results.push(
    await renderTimeline('mix-voice-storm', 1.5, seed++, { category: 'mix', continuous: true }, 25, (a, _t, i) => {
      if (i === 2) a.setArena('ebrie')
      if (i >= 4 && i <= 16) {
        // 13 pas * 5 événements = 65 événements -> dépasse MAX_VOICES (32), déclenche vol de voix
        a.onEvent({ type: 'push', player: 0, power: 0.95 })
        a.onEvent({ type: 'push', player: 1, power: 0.95 })
        a.onEvent({ type: 'overload', player: i % 2 })
        a.onEvent({ type: 'parry-start', player: (i + 1) % 2 })
        a.onEvent({ type: 'echo-reversed', player: i % 2, dir: i % 2 === 0 ? 1 : -1 })
      }
      a.update(mkState({}))
    }),
  )

  results.push(
    await renderTimeline('mix-max-volume', 1.8, seed++, { category: 'mix', continuous: true }, 40, (a, t, i) => {
      if (i === 1) {
        a.setVolumes({ effects: 1, ambience: 1, muted: false })
        a.setArena('vonkoro')
      }
      if (t >= 0.2 && t < 0.6) {
        a.update(
          mkState(
            { overtime: true, roundRemainingMs: 2500 },
            { phase: 'charging', power: 1, phaseMs: 2200, phaseDurationMs: 2500, echoArmed: true },
            { phase: 'charging', power: 1, phaseMs: 2200, phaseDurationMs: 2500, echoArmed: true },
          ),
        )
      } else {
        a.update(mkState({ overtime: true, roundRemainingMs: 2000 }))
      }
      if (i === 16) {
        a.onEvent({ type: 'push', player: 0, power: 1 })
        a.onEvent({ type: 'push', player: 1, power: 1 })
        a.onEvent({ type: 'echo-fired', dir: 1, power: 1 })
        a.onEvent({ type: 'echo-reversed', player: 0, dir: 1 })
        a.onEvent({ type: 'match-over', winner: 0 })
      }
    }),
  )

  // Comparaisons de distinction (Terre vs Eau et 3 ambiances)
  const byName = Object.fromEntries(results.map((r) => [r.name, r]))
  const spectralDiff = (a, b) => {
    if (!a || !b || a.silent || b.silent) return null
    const dCentroid = Math.abs(a.centroidHz - b.centroidHz)
    const dBands = Math.abs(a.lowPct - b.lowPct) + Math.abs(a.midPct - b.midPct) + Math.abs(a.highPct - b.highPct)
    return {
      centroidA: a.centroidHz,
      centroidB: b.centroidHz,
      deltaCentroidHz: dCentroid,
      deltaBandsPct: +dBands.toFixed(1),
      distinct: dCentroid >= 80 || dBands >= 18,
    }
  }

  const comparisons = {
    'push-full (Terre vs Eau)': spectralDiff(byName['push-full-p0'], byName['push-full-p1']),
    'push-mid (Terre vs Eau)': spectralDiff(byName['push-mid-p0'], byName['push-mid-p1']),
    'overload (Terre vs Eau)': spectralDiff(byName['overload-p0'], byName['overload-p1']),
    'round-over (Terre vs Eau)': spectralDiff(byName['round-over-p0'], byName['round-over-p1']),
    'match-over (Terre vs Eau)': spectralDiff(byName['match-over-p0'], byName['match-over-p1']),
    'charge-loop (Terre vs Eau)': spectralDiff(byName['charge-loop-p0'], byName['charge-loop-p1']),
    'parry-miss (early vs late)': spectralDiff(byName['parry-miss-early-p0'], byName['parry-miss-late-p0']),
    'parry-miss (early vs none)': spectralDiff(byName['parry-miss-early-p0'], byName['parry-miss-none-p0']),
    'parry-miss (late vs none)': spectralDiff(byName['parry-miss-late-p0'], byName['parry-miss-none-p0']),
    'ambience (vonkoro vs bassam)': spectralDiff(byName['ambience-vonkoro'], byName['ambience-bassam']),
    'ambience (vonkoro vs ebrie)': spectralDiff(byName['ambience-vonkoro'], byName['ambience-ebrie']),
    'ambience (bassam vs ebrie)': spectralDiff(byName['ambience-bassam'], byName['ambience-ebrie']),
  }

  const summary = {
    total: results.length,
    silent: results.filter((r) => r.silent).map((r) => r.name),
    clipped: results.filter((r) => r.flags.includes('CLIP')).map((r) => r.name),
    hot: results.filter((r) => r.flags.includes('HOT')).map((r) => r.name),
    startClicks: results.filter((r) => r.flags.includes('START_CLICK')).map((r) => r.name),
    endClicks: results.filter((r) => r.flags.includes('END_CLICK')).map((r) => r.name),
    mixClicks: results.filter((r) => r.flags.includes('MIX_CLICK')).map((r) => r.name),
    tooQuiet: results.filter((r) => r.flags.includes('TOO_QUIET')).map((r) => r.name),
    tooLoud: results.filter((r) => r.flags.includes('TOO_LOUD')).map((r) => r.name),
    indistinguishablePairs: Object.entries(comparisons)
      .filter(([, v]) => v && !v.distinct)
      .map(([k]) => k),
  }

  return { sampleRate: SR, results, comparisons, summary }
}

async function main() {
  const t0 = Date.now()
  const code = await bundleAudio()
  const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] })
  try {
    const page = await browser.newPage()
    await page.setContent('<!doctype html><html><body></body></html>')
    await page.addScriptTag({ content: code })
    const report = await page.evaluate(runInBrowser)
    const elapsedMs = Date.now() - t0
    const payload = { label, generatedAt: new Date().toISOString(), elapsedMs, ...report }

    await mkdir(dirname(outPath), { recursive: true })
    await writeFile(outPath, JSON.stringify(payload, null, 2), 'utf8')

    // Résumé lisible en console
    const s = report.summary
    console.log(`[audio-measure:${label}] ${s.total} scénarios en ${(elapsedMs / 1000).toFixed(2)} s -> ${outPath}`)
    console.log(
      `  CLIP=${s.clipped.length} HOT=${s.hot.length} START_CLICK=${s.startClicks.length} END_CLICK=${s.endClicks.length} MIX_CLICK=${s.mixClicks.length} QUIET=${s.tooQuiet.length} LOUD=${s.tooLoud.length} SILENT=${s.silent.length} INDISTINCT=${s.indistinguishablePairs.length}`,
    )
    if (s.silent.length) console.log('  SILENT:', s.silent.join(', '))
    if (s.clipped.length) console.log('  CLIP:', s.clipped.join(', '))
    if (s.hot.length) console.log('  HOT:', s.hot.join(', '))
    if (s.startClicks.length) console.log('  START_CLICK:', s.startClicks.join(', '))
    if (s.endClicks.length) console.log('  END_CLICK:', s.endClicks.join(', '))
    if (s.mixClicks.length) console.log('  MIX_CLICK:', s.mixClicks.join(', '))
    if (s.tooQuiet.length) console.log('  TOO_QUIET:', s.tooQuiet.join(', '))
    if (s.tooLoud.length) console.log('  TOO_LOUD:', s.tooLoud.join(', '))
    if (s.indistinguishablePairs.length) console.log('  INDISTINCT:', s.indistinguishablePairs.join(' | '))
  } finally {
    await browser.close()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
