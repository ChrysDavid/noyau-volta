import { describe, expect, it } from 'vitest'
import type { GameEvent, PlayerAction } from '@/contracts'
import { defaultConfig } from '@/contracts/config'
import type { TutorialEngine, TutorialHint, TutorialStage } from '@/contracts/tutorial'
import { createTutorial } from '@/game/tutorial'

const TICK_MS = defaultConfig.tickMs
const msToTicks = (ms: number): number => Math.round(ms / TICK_MS)

function stepMany(
  tut: TutorialEngine,
  ticks: number,
  actionsAt?: (i: number) => readonly PlayerAction[],
): GameEvent[] {
  const all: GameEvent[] = []
  for (let i = 0; i < ticks; i++) {
    all.push(...tut.step(actionsAt ? actionsAt(i) : []))
  }
  return all
}

function advanceUntil(
  tut: TutorialEngine,
  pred: () => boolean,
  maxTicks = 3000,
): { ticks: number; events: GameEvent[] } {
  const events: GameEvent[] = []
  for (let i = 0; i < maxTicks; i++) {
    if (pred()) return { ticks: i, events }
    events.push(...tut.step([]))
  }
  return { ticks: maxTicks, events }
}

function doPush(tut: TutorialEngine, holdMs: number): GameEvent[] {
  const holdTicks = msToTicks(holdMs)
  const events: GameEvent[] = []
  events.push(...tut.step([{ player: 0, type: 'chargeStart' }]))
  for (let i = 1; i < holdTicks; i++) {
    events.push(...tut.step([]))
  }
  events.push(...tut.step([{ player: 0, type: 'chargeRelease' }]))
  return events
}

describe('createTutorial', () => {
  it('démarre sans compte à rebours ni défaite et attend start()', () => {
    const tut = createTutorial()
    expect(tut.stage).toBe('push')
    expect(tut.hint).toBe('press')
    expect(tut.misses).toBe(0)
    expect(tut.state.phase).toBe('idle')
    expect(tut.step([{ player: 0, type: 'chargeStart' }])).toEqual([])

    tut.start()
    expect(tut.stage).toBe('push')
    expect(tut.hint).toBe('press')
    expect(tut.state.phase).toBe('playing')
    expect(tut.state.phaseRemainingMs).toBe(0)
    expect(tut.state.overtime).toBe(false)
  })

  it('joueur parfait : enchaîne push -> echo -> parry -> done en <= 20 s avec vrais événements et sans match-over', () => {
    const tut = createTutorial()
    tut.start()
    const allEvents: GameEvent[] = []

    // Étape 1 : push (>= 600 ms)
    expect(tut.stage).toBe('push')
    expect(tut.hint).toBe('press')
    allEvents.push(...tut.step([{ player: 0, type: 'chargeStart' }]))
    expect(tut.hint).toBe('hold')
    allEvents.push(...stepMany(tut, msToTicks(600) - 1))
    expect(tut.hint).toBe('release')
    allEvents.push(...tut.step([{ player: 0, type: 'chargeRelease' }]))
    expect(tut.hint).toBe('success')

    // Célébration ~700 ms puis passage à 'echo'
    const s1Wait = advanceUntil(tut, () => tut.stage === 'echo', 100)
    allEvents.push(...s1Wait.events)
    expect(tut.stage).toBe('echo')
    expect(s1Wait.ticks * TICK_MS).toBeGreaterThanOrEqual(650)
    expect(s1Wait.ticks * TICK_MS).toBeLessThanOrEqual(750)
    expect(tut.hint).toBe('press')

    // Étape 2 : echo (tenir jusqu'à echoArmed puis relâcher ; attendre l'écho avec 'watch')
    allEvents.push(...tut.step([{ player: 0, type: 'chargeStart' }]))
    expect(tut.hint).toBe('hold')
    const armed = advanceUntil(tut, () => tut.state.players[0].echoArmed, 200)
    allEvents.push(...armed.events)
    expect(tut.state.players[0].echoArmed).toBe(true)
    expect(tut.hint).toBe('release')

    allEvents.push(...tut.step([{ player: 0, type: 'chargeRelease' }]))
    expect(tut.hint).toBe('watch')
    expect(tut.stage).toBe('echo')

    // L'écho doit vraiment se déclencher avant 'success'
    const echoFire = advanceUntil(tut, () => tut.hint === 'success', 200)
    allEvents.push(...echoFire.events)
    expect(tut.hint).toBe('success')
    expect(allEvents.some((e) => e.type === 'echo-fired' && e.dir === 1)).toBe(true)

    const s2Wait = advanceUntil(tut, () => tut.stage === 'parry', 100)
    allEvents.push(...s2Wait.events)
    expect(tut.stage).toBe('parry')
    expect(tut.hint).toBe('get-ready')

    // Étape 3 : parry avec réaction humaine de 180 ms après 'parry-now'
    const waitParryNow = advanceUntil(tut, () => tut.hint === 'parry-now', 500)
    allEvents.push(...waitParryNow.events)
    expect(tut.hint).toBe('parry-now')
    expect(tut.state.echo).not.toBeNull()
    expect(tut.state.echo?.target).toBe(0)

    // Simule 180 ms de réaction humaine
    allEvents.push(...stepMany(tut, msToTicks(180)))
    allEvents.push(...tut.step([{ player: 0, type: 'parry' }]))

    const waitReversed = advanceUntil(tut, () => tut.hint === 'success', 50)
    allEvents.push(...waitReversed.events)
    expect(tut.hint).toBe('success')
    expect(allEvents.some((e) => e.type === 'echo-reversed' && e.player === 0)).toBe(true)

    const waitDone = advanceUntil(tut, () => tut.stage === 'done', 100)
    allEvents.push(...waitDone.events)
    expect(tut.stage).toBe('done')
    expect(tut.hint).toBe('success')
    expect(tut.state.phase).toBe('match-over')
    expect(tut.state.matchWinner).toBe(0)

    // Durée totale <= 20 s
    const totalSec = (tut.state.tick * TICK_MS) / 1000
    expect(totalSec).toBeLessThanOrEqual(20)

    // Vrais événements moteur présents, aucun 'match-over' ni 'countdown'
    expect(allEvents.some((e) => e.type === 'charge-start' && e.player === 0)).toBe(true)
    expect(allEvents.some((e) => e.type === 'push' && e.player === 0)).toBe(true)
    expect(allEvents.some((e) => e.type === 'echo-armed' && e.player === 0)).toBe(true)
    expect(allEvents.some((e) => e.type === 'echo-scheduled' && e.player === 0)).toBe(true)
    expect(allEvents.some((e) => e.type === 'echo-scheduled' && e.player === 1)).toBe(true)
    expect(allEvents.some((e) => e.type === 'parry-start' && e.player === 0)).toBe(true)
    expect(allEvents.some((e) => e.type === 'match-over')).toBe(false)
    expect(allEvents.some((e) => e.type === 'round-over')).toBe(false)
    expect(allEvents.some((e) => e.type === 'countdown')).toBe(false)

    // Une fois fini, step() ne fait plus rien
    const finalTick = tut.state.tick
    expect(tut.step([{ player: 0, type: 'chargeStart' }])).toEqual([])
    expect(tut.state.tick).toBe(finalTick)
  })

  it('parry-now apparaît au 3e temps de cueMs (petite avance) et tout appui de 0 à 180 ms réussit', () => {
    const lastCueMs = Math.min(...defaultConfig.parry.cueMs)
    for (const reactionMs of [0, 60, 120, 180]) {
      const tut = createTutorial()
      tut.start()
      tut.skip() // -> echo
      tut.skip() // -> parry

      // Avant parry-now : toujours get-ready
      const beforeNow = advanceUntil(tut, () => tut.hint === 'parry-now', 500)
      expect(tut.hint).toBe('parry-now')
      expect(beforeNow.ticks).toBeGreaterThan(0)
      const shownAtRemMs = tut.state.echo?.remainingMs ?? 0
      expect(shownAtRemMs).toBeGreaterThanOrEqual(lastCueMs)
      expect(shownAtRemMs).toBeLessThanOrEqual(defaultConfig.parry.activeMs)

      if (reactionMs > 0) stepMany(tut, msToTicks(reactionMs))
      const parryEv = tut.step([{ player: 0, type: 'parry' }])
      const res = advanceUntil(tut, () => tut.hint === 'success', 40)
      const all = [...parryEv, ...res.events]
      expect(tut.hint, `reaction ${reactionMs} ms`).toBe('success')
      expect(all.some((e) => e.type === 'echo-reversed' && e.player === 0), `reaction ${reactionMs} ms`).toBe(true)
    }
  })

  it('joueur qui relâche trop tôt en push : hint too-short puis nouvel essai aussitôt', () => {
    const tut = createTutorial()
    tut.start()

    doPush(tut, 300)
    expect(tut.stage).toBe('push')
    expect(tut.hint).toBe('too-short')
    expect(tut.misses).toBe(1)

    // Nouvel essai dès la fin de récupération (sans attendre la fin du feedback)
    advanceUntil(tut, () => tut.state.players[0].phase === 'idle', 30)
    tut.step([{ player: 0, type: 'chargeStart' }])
    expect(tut.hint).toBe('hold')
    stepMany(tut, msToTicks(650) - 1)
    tut.step([{ player: 0, type: 'chargeRelease' }])
    expect(tut.hint).toBe('success')
  })

  it('joueur qui surcharge en push et en echo : hint overload puis nouvel essai', () => {
    const tut = createTutorial()
    tut.start()

    // Surcharge à l'étape push
    tut.step([{ player: 0, type: 'chargeStart' }])
    const ov1 = advanceUntil(tut, () => tut.state.players[0].phase === 'stunned', 200)
    expect(ov1.events.some((e) => e.type === 'overload' && e.player === 0)).toBe(true)
    expect(tut.hint).toBe('overload')
    expect(tut.misses).toBe(1)
    expect(tut.stage).toBe('push')

    // Passe à l'étape echo et surcharge encore
    tut.skip()
    expect(tut.stage).toBe('echo')
    expect(tut.misses).toBe(0)

    tut.step([{ player: 0, type: 'chargeStart' }])
    const ov2 = advanceUntil(tut, () => tut.state.players[0].phase === 'stunned', 200)
    expect(ov2.events.some((e) => e.type === 'overload' && e.player === 0)).toBe(true)
    expect(tut.hint).toBe('overload')
    expect(tut.misses).toBe(1)

    // Après étourdissement + retour au repos, on peut réussir l'écho
    advanceUntil(tut, () => tut.state.players[0].phase === 'idle' && tut.hint === 'press', 120)
    expect(tut.hint).toBe('press')
    doPush(tut, 1600)
    expect(tut.hint).toBe('watch')
    advanceUntil(tut, () => tut.hint === 'success', 120)
    expect(tut.hint).toBe('success')
  })

  it('12 échecs trop tôt puis réussite : jamais validé avant, too-early >= 1100 ms, aide croissante à 2 et 4 (fenêtre <= 450 ms)', () => {
    const tut = createTutorial()
    tut.start()
    tut.skip() // -> echo
    tut.skip() // -> parry
    expect(tut.stage).toBe('parry')

    const echoTotals: number[] = []
    const parryDurations: number[] = []
    const retryDelaysMs: number[] = []

    for (let attempt = 0; attempt < 12; attempt++) {
      // Attend le lancement de l'écho adverse
      advanceUntil(tut, () => tut.state.echo !== null && tut.state.echo.target === 0, 500)
      expect(tut.stage).toBe('parry')
      echoTotals.push(tut.state.echo!.totalMs)

      // Attend que l'écho approche puis pare trop tôt (vers 850 ms restants, toujours hors fenêtre <= 450 ms)
      advanceUntil(tut, () => (tut.state.echo?.remainingMs ?? 9999) <= 850, 200)
      tut.step([{ player: 0, type: 'parry' }])
      expect(tut.state.players[0].phase).toBe('parrying')
      parryDurations.push(tut.state.players[0].phaseDurationMs)
      expect(tut.state.players[0].phaseDurationMs).toBeLessThanOrEqual(450)

      // Attend parry-miss (timing: 'early') et vérifie que too-early reste lisible >= 1100 ms sans remplacement
      let sawEarlyMiss = false
      let earlyTicks = 0
      let earlyBroken = false
      let hitTick = -1
      let nextStartTick = -1

      for (let i = 0; i < 400; i++) {
        const ev = tut.step([])
        if (ev.some((e) => e.type === 'parry-miss' && e.player === 0 && e.timing === 'early')) {
          sawEarlyMiss = true
          expect(tut.hint).toBe('too-early')
        }
        if (sawEarlyMiss && earlyTicks * TICK_MS < 1100) {
          if (tut.hint !== 'too-early') earlyBroken = true
          earlyTicks++
        }
        if (ev.some((e) => e.type === 'echo-fired' && e.dir === -1)) {
          hitTick = tut.state.tick
        }
        if (hitTick >= 0 && nextStartTick < 0 && tut.state.players[1].phase === 'charging') {
          nextStartTick = tut.state.tick
        }
        if (hitTick >= 0 && nextStartTick >= 0 && earlyTicks * TICK_MS >= 1100) break
      }

      expect(sawEarlyMiss, `essai ${attempt + 1}`).toBe(true)
      expect(earlyBroken, `too-early remplacé avant 1100 ms à l'essai ${attempt + 1}`).toBe(false)
      expect(tut.stage, `ne doit jamais valider à l'essai ${attempt + 1}`).toBe('parry')
      expect(tut.misses).toBe(attempt + 1)
      expect(nextStartTick).toBeGreaterThan(hitTick)
      retryDelaysMs.push((nextStartTick - hitTick) * TICK_MS)
    }

    // Jamais validé après 12 échecs
    expect(tut.stage).toBe('parry')
    expect(tut.misses).toBe(12)

    // Aide croissante : plus de temps de préparation à l'écho après 2 puis 4 échecs
    expect(echoTotals[0]).toBe(defaultConfig.echo.delayMs)
    expect(echoTotals[2]!).toBeGreaterThan(echoTotals[0]!)
    expect(echoTotals[4]!).toBeGreaterThan(echoTotals[2]!)

    // Fenêtre de parade agrandie au plus tard à l'échec 4, jamais > 450 ms
    expect(parryDurations[0]).toBe(defaultConfig.parry.activeMs)
    expect(parryDurations[4]!).toBeGreaterThan(parryDurations[0]!)
    expect(Math.max(...parryDurations)).toBeLessThanOrEqual(450)

    // Chaque nouvel essai repart en moins de 2 s
    for (const d of retryDelaysMs) expect(d).toBeLessThan(2000)

    // 13e essai : vraie parade réussie -> valide enfin l'étape !
    advanceUntil(tut, () => tut.hint === 'parry-now', 600)
    expect(tut.hint).toBe('parry-now')
    tut.step([{ player: 0, type: 'parry' }])
    const rev = advanceUntil(tut, () => tut.hint === 'success', 40)
    expect(rev.events.some((e) => e.type === 'echo-reversed' && e.player === 0)).toBe(true)
    advanceUntil(tut, () => tut.stage === 'done', 100)
    expect(tut.stage).toBe('done')
    expect(tut.state.phase).toBe('match-over')
    expect(tut.state.matchWinner).toBe(0)
  })

  it('12 échecs trop tard (parade tardive via timing: late et inaction) : jamais validé, too-late >= 1100 ms, repart < 2 s', () => {
    const tut = createTutorial()
    tut.start()
    tut.skip() // -> echo
    tut.skip() // -> parry

    for (let attempt = 0; attempt < 12; attempt++) {
      // Laisse l'écho frapper (ne pare pas pendant la fenêtre)
      let hitTick = -1
      const waitHit = advanceUntil(tut, () => tut.misses === attempt + 1, 600)
      expect(waitHit.events.some((e) => e.type === 'echo-fired' && e.dir === -1)).toBe(true)
      hitTick = tut.state.tick
      expect(tut.stage).toBe('parry')
      expect(tut.hint).toBe('too-late')

      // Sur les essais pairs, appuie trop tard (~120 ms après l'impact) pour vérifier timing === 'late'
      const pressLate = attempt % 2 === 0
      let sawLateTiming = false
      let lateTicks = 1
      let lateBroken = false
      let nextStartTick = -1
      const pressAt = msToTicks(120)

      for (let i = 1; i < 200; i++) {
        const actions: PlayerAction[] = pressLate && i === pressAt ? [{ player: 0, type: 'parry' }] : []
        const ev = tut.step(actions)
        if (ev.some((e) => e.type === 'parry-miss' && e.player === 0 && e.timing === 'late')) {
          sawLateTiming = true
        }
        if (lateTicks * TICK_MS < 1100) {
          if (tut.hint !== 'too-late') lateBroken = true
          lateTicks++
        }
        if (nextStartTick < 0 && tut.state.players[1].phase === 'charging') {
          nextStartTick = tut.state.tick
        }
        if (nextStartTick >= 0 && lateTicks * TICK_MS >= 1100 && (!pressLate || sawLateTiming)) break
      }

      if (pressLate) expect(sawLateTiming, `essai ${attempt + 1}`).toBe(true)
      expect(lateBroken, `too-late remplacé avant 1100 ms à l'essai ${attempt + 1}`).toBe(false)
      expect(nextStartTick).toBeGreaterThan(hitTick)
      expect((nextStartTick - hitTick) * TICK_MS).toBeLessThan(2000)
      expect(tut.stage).toBe('parry')
    }

    expect(tut.misses).toBe(12)
    expect(tut.stage).toBe('parry')
  })

  it('joueur inactif 60 s : jamais bloqué, jamais pénalisé, hint reste press, puis peut jouer normalement', () => {
    const tut = createTutorial()
    tut.start()

    const ticks60s = msToTicks(60_000)
    const events: GameEvent[] = []
    for (let i = 0; i < ticks60s; i++) {
      const ev = tut.step([])
      events.push(...ev)
      expect(tut.stage).toBe('push')
      expect(tut.state.phase).toBe('playing')
      expect(tut.state.overtime).toBe(false)
      expect(Math.abs(tut.state.core.position)).toBeLessThan(1)
    }
    expect(tut.hint).toBe('press')
    expect(tut.misses).toBe(0)
    expect(events.some((e) => e.type === 'match-over' || e.type === 'round-over' || e.type === 'overtime')).toBe(false)

    // Peut encore réussir l'étape juste après 60 s d'inactivité
    doPush(tut, 700)
    expect(tut.hint).toBe('success')
  })

  it('ne rien faire 60 s à l’étape parry : jamais validé ni perdu, compte comme too-late, reste jouable ensuite', () => {
    const tut = createTutorial()
    tut.start()
    tut.skip() // -> echo
    tut.skip() // -> parry

    const ticks60s = msToTicks(60_000)
    let sawTooLate = false
    for (let i = 0; i < ticks60s; i++) {
      const ev = tut.step([])
      expect(tut.stage).toBe('parry')
      expect(tut.state.phase).toBe('playing')
      expect(Math.abs(tut.state.core.position)).toBeLessThan(1)
      expect(ev.some((e) => e.type === 'match-over' || e.type === 'round-over')).toBe(false)
      if (tut.hint === 'too-late') sawTooLate = true
    }
    expect(sawTooLate).toBe(true)
    expect(tut.misses).toBeGreaterThanOrEqual(10)

    // Toujours possible de réussir ou de passer via skip()
    advanceUntil(tut, () => tut.hint === 'parry-now', 600)
    tut.step([{ player: 0, type: 'parry' }])
    advanceUntil(tut, () => tut.stage === 'done', 120)
    expect(tut.stage).toBe('done')
  })

  it('clics frénétiques : jamais de défaite, noyau recentré avant le bord, aucun match-over émis', () => {
    const tut = createTutorial()
    tut.start()
    const allEvents: GameEvent[] = []

    // 10 s de clics frénétiques (chargeStart / chargeRelease / parry + entrées P1 ignorées)
    for (let i = 0; i < msToTicks(10_000); i++) {
      const actions: PlayerAction[] = []
      if (i % 4 === 0) actions.push({ player: 0, type: 'chargeStart' })
      if (i % 4 === 2) actions.push({ player: 0, type: 'chargeRelease' })
      if (i % 7 === 0) actions.push({ player: 0, type: 'parry' })
      // Entrées parasites sur joueur 1 : doivent être ignorées
      if (i % 5 === 0) actions.push({ player: 1, type: 'chargeStart' })
      if (i % 5 === 3) actions.push({ player: 1, type: 'chargeRelease' })

      const ev = tut.step(actions)
      allEvents.push(...ev)
      expect(Math.abs(tut.state.core.position)).toBeLessThan(1)
      expect(tut.state.phase).toBe('playing')
    }

    expect(tut.stage).toBe('push')
    expect(allEvents.some((e) => e.type === 'push' && e.player === 1)).toBe(false)
    expect(allEvents.some((e) => e.type === 'match-over' || e.type === 'round-over')).toBe(false)
  })

  it('pause en pleine charge : annule la charge, gèle le temps, reprend proprement (y compris pendant parry)', () => {
    const tut = createTutorial()
    tut.start()

    // Pause en pleine charge à l'étape push
    tut.step([{ player: 0, type: 'chargeStart' }])
    stepMany(tut, 20)
    expect(tut.state.players[0].phase).toBe('charging')
    const tickAtPause = tut.state.tick

    tut.pause()
    expect(tut.state.paused).toBe(true)
    expect(tut.state.players[0].phase).toBe('idle')
    expect(tut.hint).toBe('press')

    // Tant qu'on est en pause, step() ne fait rien
    expect(tut.step([{ player: 0, type: 'chargeStart' }])).toEqual([])
    expect(tut.state.tick).toBe(tickAtPause)

    tut.resume()
    expect(tut.state.paused).toBe(false)

    // Peut recharger et réussir
    doPush(tut, 650)
    expect(tut.hint).toBe('success')

    // Pause pendant que l'adversaire charge à l'étape parry : ne bloque pas la reprise
    tut.skip() // -> echo
    tut.skip() // -> parry
    advanceUntil(tut, () => tut.state.players[1].phase === 'charging', 100)
    stepMany(tut, 30)
    expect(tut.state.players[1].phase).toBe('charging')

    tut.pause()
    expect(tut.state.paused).toBe(true)
    expect(tut.state.players[1].phase).toBe('idle')
    stepMany(tut, 20)
    tut.resume()

    // L'adversaire relance proprement sa charge et le joueur peut parer
    advanceUntil(tut, () => tut.hint === 'parry-now', 500)
    expect(tut.hint).toBe('parry-now')
    tut.step([{ player: 0, type: 'parry' }])
    advanceUntil(tut, () => tut.hint === 'success', 40)
    expect(tut.hint).toBe('success')
  })

  it('pause pendant l’écho : fige l’écho en vol, reprend sans perte et permet de réussir la parade', () => {
    const tut = createTutorial()
    tut.start()
    tut.skip() // -> echo

    // Pause pendant l'écho du joueur à l'étape echo
    doPush(tut, 1550)
    expect(tut.hint).toBe('watch')
    expect(tut.state.echo).not.toBeNull()
    const echoRemP0 = tut.state.echo!.remainingMs
    const tickP0 = tut.state.tick

    tut.pause()
    expect(tut.state.paused).toBe(true)
    expect(stepMany(tut, 30)).toEqual([])
    expect(tut.state.tick).toBe(tickP0)
    expect(tut.state.echo?.remainingMs).toBe(echoRemP0)
    expect(tut.hint).toBe('watch')

    tut.resume()
    advanceUntil(tut, () => tut.stage === 'parry', 250)
    expect(tut.stage).toBe('parry')

    // Pause pendant l'écho adverse à l'étape parry (mi-parcours vers ~700 ms)
    advanceUntil(tut, () => tut.state.echo !== null && tut.state.echo.remainingMs <= 700, 500)
    expect(tut.state.echo).not.toBeNull()
    expect(tut.hint).toBe('get-ready')
    const remBeforePause = tut.state.echo!.remainingMs
    const tickBeforePause = tut.state.tick

    tut.pause()
    expect(tut.state.paused).toBe(true)
    expect(stepMany(tut, 60)).toEqual([])
    expect(tut.state.tick).toBe(tickBeforePause)
    expect(tut.state.echo?.remainingMs).toBe(remBeforePause)

    tut.resume()
    expect(tut.state.paused).toBe(false)
    expect(tut.state.echo?.remainingMs).toBe(remBeforePause)

    // L'écho reprend jusqu'à parry-now et peut être paré proprement
    advanceUntil(tut, () => tut.hint === 'parry-now', 120)
    expect(tut.hint).toBe('parry-now')
    tut.step([{ player: 0, type: 'parry' }])
    const res = advanceUntil(tut, () => tut.hint === 'success', 40)
    expect(res.events.some((e) => e.type === 'echo-reversed' && e.player === 0)).toBe(true)
    expect(tut.hint).toBe('success')
  })

  it('skip à chaque étape : push -> echo -> parry -> done sans bloquer', () => {
    const tut = createTutorial()
    tut.start()
    expect(tut.stage).toBe('push')

    tut.skip()
    expect(tut.stage).toBe('echo')
    expect(tut.hint).toBe('press')
    expect(tut.state.phase).toBe('playing')

    tut.skip()
    expect(tut.stage).toBe('parry')
    expect(tut.hint).toBe('get-ready')
    expect(tut.state.phase).toBe('playing')

    tut.skip()
    expect(tut.stage).toBe('done')
    expect(tut.hint).toBe('success')
    expect(tut.state.phase).toBe('match-over')
    expect(tut.state.matchWinner).toBe(0)

    // skip() supplémentaire sans effet
    tut.skip()
    expect(tut.stage).toBe('done')
  })

  it('reprise à zéro identique : start() reproduit exactement la même trace déterministe', () => {
    interface TraceSample {
      tick: number
      stage: TutorialStage
      hint: TutorialHint
      misses: number
      corePos: number
      events: GameEvent[]
    }

    const runScenario = (tut: TutorialEngine): TraceSample[] => {
      tut.start()
      const trace: TraceSample[] = []
      const record = (actions: readonly PlayerAction[] = []) => {
        const events = [...tut.step(actions)]
        trace.push({
          tick: tut.state.tick,
          stage: tut.stage,
          hint: tut.hint,
          misses: tut.misses,
          corePos: tut.state.core.position,
          events,
        })
      }

      // Push trop court puis réussi
      record([{ player: 0, type: 'chargeStart' }])
      for (let i = 0; i < 10; i++) record()
      record([{ player: 0, type: 'chargeRelease' }])
      for (let i = 0; i < 20; i++) record()
      record([{ player: 0, type: 'chargeStart' }])
      for (let i = 0; i < 40; i++) record()
      record([{ player: 0, type: 'chargeRelease' }])
      while (tut.stage === 'push') record()

      // Echo réussi
      record([{ player: 0, type: 'chargeStart' }])
      while (!tut.state.players[0].echoArmed) record()
      record([{ player: 0, type: 'chargeRelease' }])
      while (tut.stage === 'echo') record()

      // Parry réussi dès parry-now
      while (tut.hint !== 'parry-now') record()
      record([{ player: 0, type: 'parry' }])
      while (tut.stage !== 'done') record()

      return trace
    }

    const tut = createTutorial()
    const run1 = runScenario(tut)
    const run2 = runScenario(tut)

    expect(run1.length).toBeGreaterThan(100)
    expect(run2).toEqual(run1)
  })
})
