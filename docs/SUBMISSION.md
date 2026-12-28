# Noyau Volta — Event Mini Game

**Entrant:** Chrys David Brou.  
**Category:** Event Mini Game.  
**Demo:** https://noyau-volta.onrender.com  
**Code:** https://github.com/ChrysDavid/noyau-volta

## What it does

Noyau Volta is a two-button arcade duel set on a fictional competition pirogue, loosely inspired by a Siti tale from Vonkoro, Côte d'Ivoire. Two rivals battle over land and water by pushing an energy core along a shared track. A long charge creates a delayed echo; a timed parry can send it back, and a feint disrupts an opponent's timing. Holding too long causes overload, so timing and strategy matter more than button mashing.

Players can practise all three actions in a tutorial, take on a nine-challenge solo path or play head-to-head on the same screen. Booth mode supports rapid repeatable matches and a daily local leaderboard. The three Ivorian-inspired arenas are rendered in WebGL 3D and Canvas 2D. The same game rules drive both. English and French, remappable physical keys, touchscreen controls and reduced-motion settings are built in.

## Methodology

**Problem.** An event booth needs a mini game that spectators can understand quickly, that turns over matches predictably, and that still works when venue Wi-Fi or graphics support is unreliable.

**Approach.** Start with a deterministic, symmetric two-action engine: hold/release and parry/feint. A delayed echo creates anticipation, rewarding both timing and reading the rival. A first-to-two format, 25-second rounds, a short overtime and a draw cap make matches brief. The tutorial uses the real game engine instead of a static instruction screen. A solo bot path supports practice; local duels support social play without a network or accounts.

**Implementation.** Vue 3 and strict TypeScript orchestrate the UI, input, 60 Hz simulation, seeded bots, Web Audio and rendering. Three.js handles the 3D world; a Canvas 2D renderer shares the engine and can take over when WebGL is unavailable or fails. Vite and a Workbox service worker deliver the game as an offline-ready PWA. Local score and settings storage stay in the browser. Models, textures, icons and procedural sounds are created for the game; bundled fonts and open-source dependencies retain their own licenses.

**Tool evidence.** The repository includes WebStorm run/debug profiles and a checked-in inspection profile. The dated [WEBSTORM-001 report](reports/WEBSTORM-001.md) documents a source inspection on 25 December 2026 with WebStorm 2026.3.2, reviewing 133 findings. See [JetBrains workflow](JETBRAINS.md) and [AI workflow notes](AI_WORKFLOW.md). No completed Junie output is documented. This report records only the evidenced inspection and configuration work, not an unverified claim about code authorship within an IDE.

**Validate.** The deterministic engine and subsystems have automated unit tests, and browser tests cover flows such as tutorial, duels, offline cache, small screens, and booth behaviour. The 25 December report recorded 166 passing unit tests and 15 passing browser tests on that version. Targeted subsequent verification of the 28 December version covered a complete 3D duel using software WebGL 2, all three 3D arenas, a complete 2D duel, the booth/result display, the 2D fallback and small-screen layout. Software rendering checks establish that the scene draws, not physical-device performance. See the [QA reports](reports/) and run the current automated tests using the [README](../README.md). Human playtest, physical phone/GPU, Safari and Firefox results are not claimed.

**Why it matters.** Two actions, short matches, one shared screen, local scoring and offline readiness reduce booth setup and queue friction. The echo mechanic gives the simple controls a distinctive tactical rhythm and the original Ivorian-inspired setting adds a cultural identity without recreating existing game content.

## Judge instructions

Play the live demo in a modern browser, choose English in Settings if needed, and run through the tutorial and a complete duel. Play in 2D by appending `?render=2d` to the URL. To test offline, allow the first online load to complete and wait for the offline-ready message; disconnect, reload the page and play again. Local setup, exact commands and controls are in the [README](../README.md).

## Submission status

This document is the English project description and methodology. The project repository must be public and contain its open-source license at submission. The final demonstration video link belongs on the submission form after review and publication. Official contest requirements: https://cloud9.devpost.com/rules.

No results from a real audience or event deployment are presented as established facts.
