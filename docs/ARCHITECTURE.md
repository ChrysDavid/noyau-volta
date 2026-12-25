# Architecture

`src/contracts` définit toutes les interfaces. Le moteur (`src/game/core`) est pur : ni DOM, ni horloge, ni `Math.random`. `src/app/session.ts` fait tourner la boucle à pas fixe et relie entrées, bot, moteur, rendu et audio. `src/render` et `src/ui` lisent l'état sans jamais le modifier.

| Dossier | Propriétaire | Export attendu |
|---|---|---|
| src/contracts, src/app, main.ts, configs, docs | A chef | `createSession` |
| src/game/core | D | `createEngine(config?: GameConfig): GameEngine` depuis `index.ts` |
| src/game/bots | D | `createBot(o: BotOptions): Bot` depuis `index.ts` |
| src/input | D | `createInput(): InputAdapter` depuis `index.ts` |
| src/render, src/art, src/ui, src/i18n, public/assets, styles | B | `createRenderer(canvas: HTMLCanvasElement): GameRenderer` depuis `src/render/index.ts` ; `App.vue` dans `src/ui` |
| src/storage | E | `createStore(): Store` depuis `index.ts` |
| src/audio | E | `createAudio(): AudioEngine` depuis `index.ts` |
| src/pwa | E | `createPwa(): PwaService` depuis `index.ts`, `pwa()` dans `plugin.ts` |
| tests | C (chaque auteur ajoute ses tests unitaires dans `tests/unit/<domaine>`) | |

`App.vue` reçoit par props `session: GameSession`, `store: Store`, `pwa: PwaService`, `audio: AudioEngine`. Le bouton Installer, l'état hors ligne et les icônes visibles sont dessinés par B ; `public/icons/icon-192.png`, `icon-512.png`, `maskable-512.png` et `apple-touch-icon.png` sont fournis par B et référencés par E.
