# Noyau Volta — Contest Submission (Event Mini Game)

## Overview

**Noyau Volta** (`noyau-volta`, v0.1.0) is a two-button 3D web duel built for the **Event Mini Game** category by **Chrys David Brou**. Two champions—Earth (left) and Water (right)—face off across a competition pirogue on the Black Volta, pushing a glowing energy core along a normalized track (`[-1, 1]`) until one player drives it to the opposite edge or leads when time expires.

Freely inspired by a Siti tale from Vonkoro, Côte d'Ivoire (with a fictional world, champions, core, and sport), the game is designed for fast, legible stand play: first to 2 rounds, 25-second rounds, 6-second sudden-lead overtime, and a two-consecutive-null-round draw cap to keep booth turnover quick. It supports solo play across a 9-challenge ladder (3 arenas, 3 bot profiles, 5 levels) and local 2-player duels on a single keyboard or touch screen, with bilingual French/English UI and PWA offline architecture.

- **Live demo:** https://noyau-volta.onrender.com
- **Repository:** `https://github.com/ChrysDavid/noyau-volta` (private; access for the jury: `TO CONFIRM`)
- **Demo video URL:** `TO CONFIRM`
- **Final human playtest / booth deployment results:** `TO CONFIRM` (no real-world player sessions recorded yet)

---

## 1. Technical Implementation & JetBrains Usage

### Architecture & Engineering
- **Stack:** Vue 3 (`^3.5.48`), strict TypeScript (`^6.0.3`), Vite (`^8.4.6`), Three.js (`^0.188.0`), `vite-plugin-pwa` (`^2.0.0`), `workbox-window` (`^7.4.1`), Vitest (`^5.1.2`), and Playwright (`^1.66.1`).
- **Pure deterministic 60 Hz engine (`src/game/core/index.ts`):** Custom fixed-timestep simulation with zero DOM, clock, or `Math.random` calls. All thresholds are evaluated in integer ticks (250 ms light, 1500 ms echo, 2500 ms overload, 300 ms parry window, 900 ms reversed echo) with exact exponential damping (`damping = 3.2`). Both players are resolved symmetrically on every tick without priority order; mirrored inputs produce exact mirrored states.
- **Fair, seeded AI opponents (`src/game/bots/index.ts`):** Deterministic Mulberry32 PRNG bots that observe only public `GameState` through a delayed ring buffer (300 ms reaction delay at level 1 down to 200 ms at level 5) with non-zero timing error. Three distinct profiles (`aggressive`, `defensive`, `echo-master`) were tuned and verified via deterministic match simulations:
  - 400 bot-vs-bot matches per pair across levels 1, 3, and 5; level 5 defeats level 1 `120–0` (`100.0%`).
  - Strategy harness (`tests/unit/bots/strategies.test.ts`, 60 simulated matches per cell with `lightTravel = 0.04`): rapid 30 ms button mashing drops from `78.3%` win rate at level 1 to `21.7%` at level 2 and `0.0%` at levels 3–5; 1500 ms charging without parrying drops from `100.0%` (levels 1–2) to `66.7%` (level 3), `36.7%` (level 4), and `11.7%` (level 5); an average simulated human (+250 ms reaction) scores `68.3%` at level 3, `48.3%` at level 4, and `20.0%` at level 5. Inactive strategies win `0.0%` across all levels.
- **Hardware-agnostic input (`src/input/index.ts`):** Uses physical `KeyboardEvent.code` bindings (AZERTY/QWERTY independent; defaults `KeyA/KeyS` and `KeyK/KeyL`), filters key repeat and text inputs, and handles Pointer Events with per-button `pointerId` capture plus clean `chargeCancel` on `blur`, `visibilitychange`, `pointercancel`, and `lostpointercapture`.
- **100% synthesized WebAudio (`src/audio/index.ts`):** Zero external audio files or third-party sound licenses. Unlocked strictly inside a user gesture; provides stereo-panned continuous charge feedback, accelerating echo ticks, per-arena ambience, and an output compressor, capped at 32 simultaneous one-shot voices (`MAX_VOICES`). *Real browser listening and audio mix verification: `TO CONFIRM`.*
- **Resilient storage & PWA (`src/storage/index.ts`, `src/pwa/`):** Field-by-field validated `localStorage` (`noyau-volta:save:v1`) with in-memory fallback, sanitized 12-character aliases, and a local daily top-20 leaderboard that purges previous days automatically. Workbox precaching writes a `precache-manifest.json` checked by `verifyCache()` so offline readiness is only reported when cached assets match. Update activation (`SKIP_WAITING`) is deferred between matches. *Real Service Worker, offline gameplay, install prompt, and iOS testing on `vite preview`: `TO CONFIRM`.*
- **Playable tutorial (`src/game/tutorial`):** Three short lessons (push, echo, parry) run on the real engine, with hints after a miss and a skip button.
- **Automatic Canvas 2D fallback (`src/app/renderer.ts`, `src/render2d`):** If WebGL 2 is missing, the 3D scene fails to load, the graphics context is lost for more than 1.5 s, or frames stay slow in auto quality, the same match continues in a fully drawn 2D version. Rules, bots and scores are identical because the engine never depends on the renderer.
- **Verification & quality assurance:**
  - Independent cross-audit (`docs/reports/REVIEW-001.md`) identified 0 P0/P1 issues and 5 P2 discrepancies proven by unit tests (1 kept by design with clarified rules, 4 fixed).
  - Node unit test suite (`docs/TEST_REPORT.md` + `DEMO-001`): 97 tests (core, input, review, PWA, storage, audio) + 11 bot/strategy tests + 4 demo tests (exact post-run total in `docs/reports/DEMO-001.md`).
  - Scripted production-build runs in Chromium 1243 on Intel Iris Xe (`docs/reports/ART-001.md`): full solo matches (including pause, resume, rematch), full local duels, settings persistence/reset, and panel navigation completed with zero console errors at `1920×1080` (keyboard) and `844×390` (simulated touch). Production `dist` bundle weighs 6 MB.
  - Browser checks on a production build (`docs/reports/QA-001.md`): offline play with the server stopped, simulated four-finger touch, 20 chained matches, several screen sizes. The 3 minor defects found were fixed; the re-check is `QA-002` (`TO CONFIRM`).
  - *Not tested yet (`TO CONFIRM`):* real phones, Safari, Firefox, and sound listened to by a person.

### JetBrains & Development Workflow
- **WebStorm 2026.3.2** is installed and activated by Chrys David for running, debugging, and inspecting the repository (`docs/AI_WORKFLOW.md`, `docs/JETBRAINS.md`).
- Six shared JetBrains run/debug configurations are committed in `.run/`: `1 Jeu (dev)`, `2 Tests unitaires`, `3 Build`, `4 Jeu (production)`, `5 Tests navigateur`, and `Debug du jeu` (configured for live debugging with breakpoints in `src/game/core/index.ts`, `step`).
- A headless WebStorm inspection workflow (`inspect.bat` with `.idea/inspectionProfiles/Project_Default.xml`) is documented in `docs/JETBRAINS.md`. *Final inspection report output: `TO CONFIRM`.*
- **Junie in Air (AI Ultimate subscription):** Independent audit task `JB-001` (auditing `src/storage`, `src/pwa`, and `src/audio` against `src/contracts` and `src/app/session.ts` with failing-first unit tests in `tests/unit/review-services`) was launched by Chrys David. *Final `JB-001` report and findings: `TO CONFIRM`.*
- **Transparency on other tools used (`docs/AI_WORKFLOW.md`):** Parts of the codebase were also developed using Claude Code 2.1.353 (Claude Opus 5.6) and Antigravity CLI 1.6.4 (Gemini Neon High and Claude Sonnet 5.5 High).

---

## 2. Design

- **Visual direction (`docs/reports/ART-001.md`):**
  - All 3D models, textures, skies, and icons (champions, referee, "seed-turbine" core, competition pirogue, Vonkoro scenery, icons) are original creations generated via project scripts (`src/art/blender`, `src/art/icon`).
  - A single bright light source—the energy core—anchors visual focus and carries over as the primary action accent across UI screens.
  - **Accessible visual encoding:** Earth and Water champions are differentiated by silhouette, material, side, and chevron direction—never by color alone. The identity motif uses an offset contour that visually mirrors the delayed Echo mechanic.
  - **In-world readability:** Diegetic/HUD gauges mark the Echo arming threshold and overload danger zone; active Echoes appear as a ghost ring with a numeric countdown and directional chevrons.
- **Typography & localization:** Uses **Anybody** and **Atkinson Hyperlegible Next** (SIL OFL 1.1) with full French and English localization (`src/i18n`, shared keys enforced by TypeScript).
- **Accessibility & controls:** Honors `prefers-reduced-motion` (also disabling camera shake by default), exposes quality (`auto`, `low`, `medium`, `high`), volume/mute, camera-shake, and physical key-remapping settings, and includes portrait-to-landscape prompts and WebGL failure fallbacks.
- **Three finished arenas:** Vonkoro by day, Grand-Bassam at sunset and the Ébrié lagoon at night each have their own scenery, in both 3D and 2D.
- **Story and staging:** a skippable introduction, a hyena referee who opens rounds and names the winner, and expressive champions.
- **Event screens:** daily leaderboard, booth mode that returns to the welcome screen by itself, and an offline status panel.
- **Measured on one laptop (Intel Iris Xe):** 3D stays under 250k triangles with 49–59 draw calls at 1080p in medium quality. The 2D version without WebGL, at 1280×720, runs at 52–60 fps depending on the arena; with the processor slowed four times it drops to 5–29 fps. Final 3D frame rates: `TO CONFIRM` (`QA-002`).

---

## 3. Impact

- **Designed for live event booths and zero-friction play:**
  - **2-button pick-up-and-play:** Charge + Parry/Feint allows spectators and newcomers to understand the loop within seconds, backed by a short playable tutorial (`src/game/tutorial`).
  - **Predictable match length:** 25-second rounds, 6-second sudden-lead overtime, and a 2-null-round draw cap prevent stalls and keep booth queues moving.
  - **Resilient offline-first event deployment:** Designed as an installable PWA with synthesized WebAudio and local daily leaderboards (auto-purged each day, sanitized 12-char aliases), requiring no backend servers, accounts, or paid third-party services—ideal for venues with unreliable Wi-Fi. *Tried in a real venue: `TO CONFIRM`.*
  - **Zero third-party asset risk:** Original scripted 3D art, procedural WebAudio, SIL OFL 1.1 fonts, and MIT runtime libraries (`three`, `vue`).
- **Cultural representation:** Draws original inspiration from a Siti tale of Vonkoro and Ivorian waterside settings (Vonkoro, Grand-Bassam, Ébrié), bringing a distinct, grounded cultural lens to an arcade duel format.
- **Measured audience reach / player feedback / event turnout:** `TO CONFIRM` (no public event or external playtest conducted yet).

---

## 4. Idea

- **The Echo twist on tug-of-war:** Classic two-button tug-of-war games often degrade into pure button mashing. Noyau Volta solves this with a risk-reward **charge-and-echo** loop:
  - Short taps deal minimal travel (`0.04`, balanced via simulation so mashing loses `100%` against level 3+ bots).
  - Holding `1500–2500 ms` unleashes a full push (`0.42`) **and** schedules a delayed **Echo** (`1500 ms` later, `45%` strength)—while holding past `2500 ms` triggers an overload stun (`1 s`).
  - Only one Echo can exist at a time, turning timing and tempo into a mind game.
  - **Parry & Feint on the second button:** Parrying only counters an incoming Echo targeting you (never a direct push), reversing it back at the creator after `900 ms`—who can counter-parry to dissipate it. Pressing Parry mid-charge cancels into a `300 ms` Feint to bait mistimed parries.
  - **Anti-passivity drift:** Waiting more than `3 s` without charging introduces gentle drift (`0.05/s`) toward your own edge, preventing turtling while canceling out if both players stall.
- **Unified solo & social modes:** The same 2-button rules scale smoothly from a 9-challenge solo ladder against distinct AI archetypes (`aggressive`, `defensive`, `echo-master`) to shared-screen local duels and daily score chasing (`500` pts/round won, `200` pts/reversed echo, `10` pts/second saved, `+25%` per bot level above 1).

---

## 5. Presentation

- **Immediate playability & clear framing:** Launch screen leads directly into Quick Play, the 9-challenge solo path, or local Duel mode with arena selection, clear score/timer HUD, instant Rematch, and live 3D menu ambiance.
- **Learning by playing:** The tutorial runs the actual game engine rather than images or video, so it always matches the real rules.
- **Submission media & documentation:**
  - Structured technical documentation (`docs/ARCHITECTURE.md`, `docs/GAME_RULES.md`, `docs/DECISIONS.md`, `docs/ASSET_LICENSES.md`, `docs/JETBRAINS.md`, and per-lot verification reports in `docs/reports/`).
  - Timed sub-3-minute demo video shooting script ready in `docs/VIDEO_SCRIPT.md`.
  - *Final recorded video and final screenshots:* `TO CONFIRM`.
