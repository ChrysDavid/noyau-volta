# Noyau Volta

A two-button duel around an energy core. Hold to charge, release to push it toward your rival's edge. Long charges come back as an echo, which your rival can turn against you. Matches last about a minute, on one screen, with no network.

Loosely inspired by a Siti tale from Vonkoro, Côte d'Ivoire. The world, champions, core and sport are fictional.

Play online: https://noyau-volta.onrender.com

## Run

```
npm install
npm run dev     # http://localhost:5190
```

Production build, needed to test offline play: `npm run build` then `npm run preview`, and open http://localhost:4173.

## Test

`npm test` for the unit tests, `npm run test:e2e` for the browser tests on the production build.

## Controls

| | Charge / push | Parry / feint |
|---|---|---|
| Left player | A | S |
| Right player | K | L |

Keys follow their physical position and can be changed in the settings. On a phone, use the on-screen buttons in landscape.

## Without WebGL

The game switches to a 2D version by itself, even in the middle of a match. Add `?render=2d` to the address to force it.

## Offline

Open the game once with a connection and wait for the "ready to play offline" message. It then runs without any network.

Documentation: [rules](docs/GAME_RULES.md), [architecture](docs/ARCHITECTURE.md), [credits](docs/ASSET_LICENSES.md).

---

# En français

Un duel à deux boutons autour d'un noyau d'énergie. Maintenir pour charger, relâcher pour pousser. Une longue charge laisse un écho, que l'adversaire peut retourner contre toi. Un match dure environ une minute, sur un seul écran, sans réseau.

Librement inspiré d'un conte siti de Vonkoro, en Côte d'Ivoire.

Lancer : `npm install` puis `npm run dev`. Pour le jeu hors connexion : `npm run build`, `npm run preview`, ouvrir http://localhost:4173 une première fois avec le réseau et attendre l'indication « prêt hors connexion ».
