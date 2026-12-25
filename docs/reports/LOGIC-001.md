# Rapport LOGIC-001

## Fait

- `src/game/core/index.ts` : implémentation de `createEngine(config = defaultConfig)` pur et déterministe (sans DOM, `Date` ni `Math.random`). Durées comptées en pas entiers pour des seuils exacts (250, 1500, 2500 ms), physique à amortissement exponentiel exact (`travel = v / damping`), traitement symétrique simultané des deux joueurs sans ordre de priorité (y compris demandes d'écho simultanées annulées mutuellement), gestion complète des phases (`idle`, `countdown`, `playing`, `round-over`, `match-over`), échos (programmé, refusé, renversé à 900 ms, dissipé), parades/feintes, récupération, étourdissement, dérive anti-passivité, prolongation, manches nulles, match nul, rematch propre et `pause()`/`resume()`.
- `src/game/bots/index.ts` : implémentation de `createBot(options)` avec RNG déterministe à graine (Mulberry32), tampon circulaire de copie retardée de l'état (300 ms au niveau 1 jusqu'à 200 ms au niveau 5), erreurs de timing et oublis décroissants avec le niveau, prise de risque adaptative selon la position et le score, au plus une action par pas (aucune action contradictoire), et trois profils distincts : `aggressive`, `defensive`, `echo-master`.
- `src/input/index.ts` : implémentation de `createInput(targets?)` avec gestion clavier par `event.code`, filtrage `event.repeat` et champs de saisie actifs (`INPUT`, `TEXTAREA`, `SELECT`, `contentEditable`), `preventDefault()` uniquement sur les touches liées à un joueur humain quand actif, Pointer Events avec `setPointerCapture` et un seul `pointerId` actif par bouton, `pointercancel` / `lostpointercapture` / `blur` / `visibilitychange` (caché) émettant `chargeCancel`, blocage `contextmenu` sur les boutons, verrouillage d'une seule charge simultanée clavier/tactile par joueur, et filtrage par `setHumans`.
- Tests unitaires ajoutés :
  - `tests/unit/core/engine.test.ts` (11 tests)
  - `tests/unit/bots/bots.test.ts` (6 tests, dont 3600 matchs d'équilibrage + 120 matchs niveau 5 vs niveau 1)
  - `tests/unit/input/input.test.ts` (6 tests sur faux `EventTarget` en environnement Node)

## Commandes exécutées et résultats exacts

1. `npx vitest run --reporter=verbose tests/unit/core tests/unit/bots tests/unit/input` (avant nettoyage d'un `%%` dans un intitulé de test et du check TS sur `round-over`) :
   - `Test Files 3 passed (3)`
   - `Tests 23 passed (23)`
   - `Duration 18.48s`
   - A permis de relever les statistiques complètes ci-dessous.

2. Vérification finale après correction TypeScript (`TS2367` dans `src/game/core/index.ts`) :
   - `npx tsc --noEmit` filtré sur le périmètre `src/game/core`, `src/game/bots`, `src/input`, `tests/unit/core`, `tests/unit/bots`, `tests/unit/input` : `NO_TS_ERRORS_IN_SCOPE` (0 erreur TypeScript dans le périmètre).
   - `npx vitest run tests/unit/core tests/unit/bots tests/unit/input` :
     - `Test Files 3 passed (3)`
     - `Tests 23 passed (23)`
     - `Duration 18.30s` (< 60 s)

## Tableau des taux de victoire des bots

Chaque paire à niveau égal a été jouée sur **400 matchs** (200 matchs en joueur 0, 200 en joueur 1, graines déterministes distinctes). Tous les matchs se sont terminés sans limite atteinte et avec 0 action contradictoire.

| Niveau | Matchup (A vs B) | Victoires A | Taux A | Victoires B | Taux B | Nuls |
|---|---|---:|---:|---:|---:|---:|
| 1 | `aggressive` vs `defensive` | 194 | 48.5 % | 206 | 51.5 % | 0 |
| 1 | `aggressive` vs `echo-master` | 122 | 30.5 % | 278 | 69.5 % | 0 |
| 1 | `defensive` vs `echo-master` | 165 | 41.3 % | 235 | 58.8 % | 0 |
| 3 | `aggressive` vs `defensive` | 203 | 50.7 % | 197 | 49.3 % | 0 |
| 3 | `aggressive` vs `echo-master` | 151 | 37.8 % | 249 | 62.3 % | 0 |
| 3 | `defensive` vs `echo-master` | 219 | 54.8 % | 181 | 45.3 % | 0 |
| 5 | `aggressive` vs `defensive` | 255 | 63.7 % | 145 | 36.3 % | 0 |
| 5 | `aggressive` vs `echo-master` | 155 | 38.8 % | 245 | 61.3 % | 0 |
| 5 | `defensive` vs `echo-master` | 236 | 59.0 % | 164 | 41.0 % | 0 |

Comparaison **Niveau 5 vs Niveau 1** (120 matchs répartis équitablement entre les 3 profils, côtés alternés) :
- Niveau 5 : **120 victoires (100.0 %)**
- Niveau 1 : **0 victoire (0.0 %)**
- Nuls : **0**

## Choix notables et problèmes restants

- **Parade réussie** : lorsqu'une parade renvoie ou dissipe un écho dans le moteur, le joueur revient immédiatement en `idle` (sans `parry-miss` ni récupération de 500 ms) afin de permettre la contre-attaque ; seule la parade ratée à expiration des 300 ms émet `parry-miss` et applique les 500 ms de récupération.
- **Demandes d'écho simultanées** : si les deux joueurs relâchent simultanément une charge avec `echoArmed` sur le même pas alors qu'aucun écho n'est actif, les deux demandes reçoivent `echo-refused` afin de préserver la symétrie miroir exacte.
- **Contrat** : aucun blocage constaté dans `src/contracts/index.ts`, `src/contracts/config.ts` ou `src/app/session.ts`.
- **Non testé en conditions réelles navigateur** : `src/input/index.ts` a été vérifié uniquement en environnement Node via de faux `EventTarget` (`tests/unit/input/input.test.ts`), pas dans un vrai navigateur tactile/bureau.
- **Avertissement Vite préexistant** : `vite.config.ts:4:21` importe `./src/pwa/plugin` sans extension (hors périmètre LOGIC-001, non modifié).
