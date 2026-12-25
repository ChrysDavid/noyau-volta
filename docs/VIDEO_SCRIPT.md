# Noyau Volta — Demo Video Shooting Script

- **Target runtime:** `2:45` (strictly under the `3:00` limit, with 15 s headroom)
- **Language:** English voiceover and UI (switch UI language to `EN` in Settings before recording)
- **Format:** 1920×1080, 60 fps screen capture + clean mic voiceover + captured browser WebAudio

## Pre-Recording Checklist

Verify these items before capturing (`TO CONFIRM` items must be completed before the final take):
1. Production build up to date (`3 Build` in WebStorm / `npm run build`) and served locally via `4 Jeu (production)` (`vite preview --port 4173 --strictPort`).
2. Real browser audio listened to and balanced (`TO CONFIRM` — `PWA-001` audio listening still pending).
3. Service Worker installed and verified offline in a real browser (`TO CONFIRM` — real offline verification on `vite preview` still pending).
4. Milestone 2 visuals/UI ready if shown on screen: Grand-Bassam / Ébrié environments, animated help UI, daily leaderboard, offline indicator (`TO CONFIRM`).
5. WebStorm 2026.3.2 open on `noyau-volta` with `.run/` configurations visible and a breakpoint ready in `src/game/core/index.ts` inside `step()`.
6. If mentioning `JB-001` (Junie audit) or WebStorm inspection results, show only verified, received outputs (`TO CONFIRM`).

---

## Shot-by-Shot Timed Plan (`0:00` – `2:45`)

### `0:00 – 0:20` (20 s) — Hook: Live Gameplay & Core Pitch
- **Visual:** Start directly inside a live match on the Vonkoro pirogue arena (no slow menus). Show Earth (left) charging past the Echo threshold, releasing a full push, the ghost-ring Echo counting down toward Water (right), and Water parrying to reverse it back.
- **Voiceover:**
  > "This is **Noyau Volta**—a two-button 3D duel built for live events. Push the energy core to your opponent's edge, charge long to arm a delayed Echo, and time your parry to send that Echo right back. Inspired by a Siti tale from Vonkoro, Côte d'Ivoire, it plays in 25-second rounds directly in the browser."
- **Capture notes:** Cut on the exact moment the Echo reverses so the core physics and synthesized WebAudio impact immediately hook viewers.

### `0:20 – 0:55` (35 s) — Solo Mode: 9-Challenge Ladder & Mechanics in Real Play
- **Visual:**
  - `0:20 – 0:28`: Title screen (live 3D menu view, FR/EN toggle visible briefly, select Solo / 9-challenge ladder). Launch a challenge against an AI opponent.
  - `0:28 – 0:48`: Real solo match footage demonstrating:
    1. Medium charge push vs. full charge with `echo-armed` gauge cue.
    2. Feinting mid-charge (pressing Parry while charging) or showing overload risk near 2.5 s.
    3. Parrying an incoming bot Echo (`echo-reversed`) and winning the round by driving the core to the edge.
  - `0:48 – 0:55`: Round/match result screen showing score breakdown (round wins, reversed echoes, time bonus, level multiplier) and instant **Rematch**.
- **Voiceover:**
  > "Solo mode features nine escalating challenges across three arenas and three bot personalities—aggressive, defensive, and echo-master—all reading only public state with human-like reaction delays. Tapping barely moves the core, so winning means reading charges, feinting, and parrying Echoes before you overload."
- **Capture notes:** Keep HUD clearly readable (core track, charge gauges with echo threshold and risk zone, timer, round pips).

### `0:55 – 1:30` (35 s) — Local 2-Player Duel Mode (Real Match)
- **Visual:**
  - `0:55 – 1:03`: Return to menu, select **Local Duel**, show arena selection (Vonkoro, Grand-Bassam, Ébrié — *show full Grand-Bassam or Ébrié scenery once Milestone 2 lands, `TO CONFIRM`*). Show key hint overlay (`A/S` vs `K/L`, layout-independent physical keys).
  - `1:03 – 1:25`: Play a real head-to-head round (two human hands on one keyboard, or split recording showing both players actively countering each other). Highlight an Echo reversal followed by a counter-parry dissipation, plus fast round-to-round cadence.
  - `1:25 – 1:30`: Optional 5-second cut showing the responsive touch controls (`844×390` landscape mobile view) if captured on a real device (`TO CONFIRM`).
- **Voiceover:**
  > "For event booths, Local Duel lets two players share a single keyboard or touchscreen with zero setup. Both players are resolved simultaneously on every 60-hertz tick—no player-one priority—and a reversed Echo gives the original caster 900 milliseconds to counter-parry and dissipate it."
- **Capture notes:** Emphasize visual distinction between Earth and Water (silhouette, material, side, chevron direction) and fast match turnaround.

### `1:30 – 2:00` (30 s) — Offline PWA Gameplay (No Internet)
- **Visual:**
  - `1:30 – 1:38`: In Chrome on the production preview (`http://localhost:4173`), show the offline-ready / install status indicator (*`OfflinePanel` / install button once integrated, `TO CONFIRM`*).
  - `1:38 – 1:45`: Open DevTools **Network** tab (or OS airplane mode), switch to **Offline**, and hard-reload the page (`Ctrl+R`). The app loads cleanly from the Workbox precache with zero network requests succeeding.
  - `1:45 – 2:00`: Start and play a real round completely offline—synthesized WebAudio plays with zero external audio files, and finishing updates local progress/daily score in `localStorage`.
- **Voiceover:**
  > "Event Wi-Fi is unpredictable, so Noyau Volta is built as an offline-first PWA. Its service worker verifies that every precached asset is present before reporting ready. Even completely disconnected, the full 3D game, synthesized WebAudio, and local daily leaderboard load and play without a single network call."
- **Capture notes:** Keep DevTools Network panel visibly pinned on the side showing `Offline` status during the reload, then close DevTools cleanly for 10 seconds of full-screen offline play.

### `2:00 – 2:30` (30 s) — Engineering & Debugging in WebStorm
- **Visual:**
  - `2:00 – 2:08`: Switch to **WebStorm 2026.3.2** with `noyau-volta` open. Open the Run/Debug dropdown showing the shared `.run/` configurations (`1 Jeu (dev)`, `2 Tests unitaires`, `3 Build`, `4 Jeu (production)`, `5 Tests navigateur`, `Debug du jeu`).
  - `2:08 – 2:16`: Run `2 Tests unitaires` and show the green Vitest test runner output (pure engine, deterministic bots, input, storage, audio, PWA, and scripted demo tests).
  - `2:16 – 2:26`: Open `src/game/core/index.ts`, show a breakpoint inside `step()`, launch `Debug du jeu`, pause live during a match, and inspect `corePos`, `players`, and `echo` in the WebStorm Debugger Variables pane.
  - `2:26 – 2:30`: Briefly flash `src/contracts/index.ts` (and `JB-001` Junie audit report or inspection output *only if completed and verified before filming, `TO CONFIRM`*).
- **Voiceover:**
  > "Inside WebStorm, shared run configurations drive development, builds, and our full Vitest suite. Because the 60-hertz core is pure TypeScript with no DOM or randomness, we can step directly through `step()` in the WebStorm debugger to inspect exact core physics and Echo state—and reuse the same engine for deterministic bots and the animated help demo."
- **Capture notes:** Increase WebStorm editor font size (`16–18 pt`) before recording so code and debugger variables are crisp at 1080p.

### `2:30 – 2:45` (15 s) — Closing & End Card
- **Visual:**
  - `2:30 – 2:38`: Quick final highlight of a match-winning Echo push and victory animation in-game.
  - `2:38 – 2:45`: Clean end card over the live Vonkoro water/core backdrop:
    - **Noyau Volta** — Two-Button 3D Event Mini Game
    - Built with Vue 3, TypeScript, Three.js, WebAudio, Workbox PWA & WebStorm
    - Author: Chrys David Brou
    - Repo / Playable Link: `TO CONFIRM`
- **Voiceover:**
  > "Noyau Volta: two buttons, original 3D art, synthesized sound, offline-ready, and built for instant duels. Thanks for watching."
- **Capture notes:** Hold end card for at least 5 full seconds without abrupt audio cut (fade out synthesized arena ambience smoothly).

---

## Timing Summary

| Segment | Timecode | Duration | Focus |
|---|---|---:|---|
| 1. Hook & Core Pitch | `0:00 – 0:20` | 20 s | Live Vonkoro gameplay, Charge + Echo + Parry |
| 2. Solo Mode | `0:20 – 0:55` | 35 s | Real solo match, 9-challenge ladder, bots, score |
| 3. Local Duel Mode | `0:55 – 1:30` | 35 s | Real 2-player duel, symmetric physics, counter-parry |
| 4. Offline PWA Play | `1:30 – 2:00` | 30 s | Network disabled, reload from cache, live offline round |
| 5. WebStorm Workflow | `2:00 – 2:30` | 30 s | `.run/` configs, Vitest green run, live debugger in `step()` |
| 6. Closing & End Card | `2:30 – 2:45` | 15 s | Victory moment, tech recap, author & links |
| **Total** | **`0:00 – 2:45`** | **2 min 45 s** | **15 s buffer under 3:00 cap** |
