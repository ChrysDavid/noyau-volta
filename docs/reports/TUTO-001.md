# Rapport TUTO-001

## Fait
- Implémentation complète de `createTutorial(): TutorialEngine` dans `src/game/tutorial/index.ts` :
  - Enveloppe `createEngine` (`countdownMs: 0`) sans modifier les règles de charge, d'écho ni de parade ; joueur 0 actif, joueur 1 entièrement scénarisé (entrées parasites sur joueur 1 ignorées).
  - Étape `push` : charge >= 600 ms sans surcharge (`press` -> `hold` -> `release` -> `success` ~700 ms) ; relâche trop courte -> `too-short` avec nouvel essai immédiat ; surcharge -> `overload`.
  - Étape `echo` : charge jusqu'à `echoArmed` puis relâche avant surcharge ; attente réelle du déclenchement de l'écho (`watch`) avant `success` ; surcharge -> `overload`, relâche trop courte -> `too-short`.
  - Étape `parry` : adversaire scénarisé qui charge et programme un écho (`get-ready`), puis `parry-now` uniquement dans la fenêtre permettant une réussite immédiate comme avec 250 ms de temps de réaction humain (17 pas restants). Échecs distingués en `too-early` / `too-late` ; après 2 échecs, charge adverse allongée (2200 ms vs 1650 ms), pause plus calme et fenêtre `parry-now` élargie à 18 pas (300 ms, sans changer les règles moteur) ; après 4 échecs, étape validée automatiquement.
  - Fin `done` : `state.phase === 'match-over'` avec `matchWinner: 0`, sans émettre d'événement `match-over` (ni `round-over`, `overtime`, `countdown`).
  - Recentrage automatique avant les bords ou la fin du chrono interne sans perte d'étape, déterministe (sans DOM, `Date` ni `Math.random`), `start()`, `pause()`, `resume()` et `skip()` gérés.
- Suite de tests unitaires ajoutée dans `tests/unit/tutorial/tutorial.test.ts` (11 tests : joueur parfait et durée <= 20 s, parade 0 ms et 250 ms, relâche trop tôt, surcharges, parades trop tôt/trop tard + aide après 2 échecs + validation après 4, inactivité 60 s, clics frénétiques, pause en pleine charge y compris en `parry`, `skip()` à chaque étape, déterminisme après `start()`).

## Commandes lancées et résultats exacts
- `npx vitest run tests/unit/tutorial` -> code 0 (`Test Files 1 passed (1)`, `Tests 11 passed (11)`, `1.26s`).
- `npx vue-tsc --noEmit` -> code 2 : aucune erreur dans `src/game/tutorial/index.ts` ni `tests/unit/tutorial/tutorial.test.ts` ; 1 erreur hors périmètre dans `src/ui/dev/mock.ts(127,3)` (`error TS2739`: propriétés `startTutorial` et `tutorial` manquantes sur `MockSession`).

## Restes / Hors périmètre
- `src/ui/dev/mock.ts` n'a pas été modifié (hors périmètre du lot TUTO-001) ; à mettre à jour par le propriétaire de `src/ui` pour implémenter `startTutorial` et `tutorial` sur `MockSession`.
