# Noyau Volta

**Two rivals. Two actions. One energy core.** A quick, shared-screen arcade duel designed for events: charge a push, anticipate its delayed echo, and parry or feint at the right moment.

Loosely inspired by a Siti tale from Vonkoro, Côte d'Ivoire. The world, champions, core and sport are fictional.

**[Play the game online](https://noyau-volta.onrender.com)** · [Contest overview and methodology](docs/SUBMISSION.md) · [Asset credits](docs/ASSET_LICENSES.md)

## What you can play

- A short, playable three-step tutorial: push, echo, parry.
- Quick solo play and a nine-challenge solo path, with different bot styles and levels.
- Local two-player duels on one keyboard or touch screen; no account or multiplayer network required.
- Booth mode with short, repeatable matches, a daily local leaderboard and an automatic return to the welcome screen.
- Three arenas (Vonkoro, Grand-Bassam, Ébrié lagoon), in both WebGL 3D and Canvas 2D.
- French/English interface, remappable physical keys, touch controls, reduced-motion settings, synthesized audio and offline play after the first successful cache.

## Install and run locally

Prerequisites: Git, Node.js 22.12+ (or Node.js 20.19+ in the 20.x series), and npm. A modern browser is required; WebGL 2 is recommended for 3D but not mandatory.

```bash
git clone https://github.com/ChrysDavid/noyau-volta.git
cd noyau-volta
npm ci
npm run dev
```

Open <http://localhost:5190>. All runtime models, textures, fonts, icons and game code are in this repository; there is no backend, API key, database or paid service to configure.

Production build, including the offline service worker:

```bash
npm run build
npm run preview
```

Open <http://localhost:4173>. The dev server does not exercise production offline caching.

## Test and judge

1. Open the live demo or the local production URL.
2. Select English in Settings if needed. Start the practice tutorial and try the three actions.
3. Play solo or select the two-player duel. Win two rounds to win a match. Check the results and try another match.
4. Enable booth mode and try its short local games and score screen.
5. Open the same URL with `?render=2d` to check the 2D renderer. Without WebGL 2, the game switches automatically while retaining its match state.
6. To check offline play, load the production URL while online, wait for the in-game offline-ready message, then disconnect, reload the page and play again.

On a phone, use the on-screen controls; landscape is recommended. On a desktop, use:

| Player | Charge / push | Parry / feint |
| --- | --- | --- |
| Left | A | S |
| Right | K | L |

Keys follow their physical position (AZERTY/QWERTY) and can be remapped. Hold charge, then release to push; long charges create an echo, excessive holding overloads. A well-timed parry sends the echo back. During charging, the second button feints if no threatening echo is present.

Automated verification:

```bash
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

The browser tests run against the production build. Depending on graphics support, a headless environment may use the 2D fallback; simulated mobile tests are not a substitute for a real phone.

## Engineering and development tools

The deterministic game engine is independent of the input, rendering, audio and persistence layers. Both renderers share one rules engine. The source includes shared JetBrains WebStorm run/debug configurations in `.run/` and a project inspection profile in `.idea/inspectionProfiles/`. The [recorded WebStorm inspection](docs/reports/WEBSTORM-001.md) documents the project-specific source inspection executed on 25 December 2026; see the [English workflow summary](docs/JETBRAINS.md) for the actual evidence and reproduction instructions.

- [Architecture](docs/ARCHITECTURE.md)
- [Game rules](docs/GAME_RULES.md)
- [Contest methodology and testing](docs/SUBMISSION.md)
- [QA reports](docs/reports/)
- [Licenses and credits](docs/ASSET_LICENSES.md)

## License

Project-owned source code and original project material are available under the [MIT License](LICENSE). Bundled fonts and other third-party components retain their respective licenses and copyright notices; see [asset credits](docs/ASSET_LICENSES.md). No rights to third-party names, trademarks or traditional cultural material are asserted.

---

## En français

Un duel arcade à deux commandes autour d'un noyau d'énergie : maintenir pour charger, relâcher pour pousser, anticiper l'écho et le contrer au bon moment. Trois arènes en 3D et en 2D, tutoriel jouable, parcours solo, duel sur un seul écran, mode stand et fonctionnement hors connexion après mise en cache.

[Jouer en ligne](https://noyau-volta.onrender.com).

Pour lancer en local : `npm ci` puis `npm run dev`, ouvrir <http://localhost:5190>. Pour tester le hors ligne : `npm run build`, `npm run preview`, ouvrir <http://localhost:4173> et attendre le message de disponibilité hors ligne avant de déconnecter le réseau.

Voir le [dossier de présentation et la méthodologie en anglais](docs/SUBMISSION.md) et les [licences/crédits](docs/ASSET_LICENSES.md).
