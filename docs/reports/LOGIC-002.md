# Rapport LOGIC-002

## Modifications effectuées

- `src/game/bots/index.ts` :
  - Correction du décalage d'un pas en sortie de récupération (`cooldownTicks` décrémenté avant décision sur le pas de retour en `idle`) et reprise ajustée après parade réussie.
  - Progression continue et monotone du niveau 1 au niveau 5 de la maîtrise de charge (`chargeSkill`), de la discipline de parade (`parryDiscipline`), de l'usage d'écho (`echoDiscipline`) et de la précision de timing, tout en conservant un délai de réaction strictement entre 200 ms (N5, 12 pas) et 300 ms (N1, 18 pas) ainsi que des erreurs non nulles à tous les niveaux (erreur de timing, oublis de parade/contre-parade, gigue de charge, hésitation et rare surcharge).
  - Observation publique retardée de l'adversaire (uniquement via le tampon retardé `PerceivedState`, aucune information cachée) : lorsqu'un adversaire ne pare presque jamais les échos (> 65 % d'échos subis), les niveaux 3 à 5 punissent ce comportement en augmentant leur fréquence d'échos, en resserrant leur cadence et en réduisant leurs feintes.
  - Suppression de l'affaiblissement artificiel en cas de retard territorial (remplacé par une relâche d'urgence uniquement si la position projetée menace directement le bord `< -0.82` ou en fin de chrono avant le buzzer).
  - Coordination parade/charge améliorée (relâche calibrée selon la fenêtre de parade visée et maintien de quelques pas aux niveaux élevés lorsqu'une pleine charge 1500 ms peut être terminée tout en gardant la marge de parade).
  - Profils différenciés et équilibrés : `aggressive` conserve des charges plus courtes et une cadence plus rapide sans pause neutre, `defensive` privilégie la parade et la contre-attaque, `echo-master` privilégie les échos, feintes et contre-parades.
- `tests/unit/bots/strategies.test.ts` :
  - Harnais permanent à graines déterministes (Mulberry32, aucun `Math.random`) évaluant les trois joueurs simulés cibles (60 matchs par case, 20 par profil), les joueurs inactifs (`rien`, `spamParry`) et la signature de charge/fréquence du profil `aggressive` au niveau 4.

## Tableau final mesuré

Mesures issues de `tests/unit/bots/strategies.test.ts` (60 matchs par case = 20 par profil, `defaultConfig` avec `lightTravel = 0.04`). Pour chaque case : taux de victoire du joueur simulé (moyenne des 3 profils), détail `A/D/E` (`aggressive` / `defensive` / `echo-master`) et durée moyenne de match.

| Joueur simulé | N1 | N2 | N3 | N4 | N5 |
|---|---|---|---|---|---|
| martèlement 30 ms | 78.3 % (A:80 / D:100 / E:55) — 61 s | 21.7 % (A:20 / D:35 / E:10) — 63 s | 0.0 % (A:0 / D:0 / E:0) — 41 s | 0.0 % (A:0 / D:0 / E:0) — 35 s | 0.0 % (A:0 / D:0 / E:0) — 32 s |
| 1500 ms sans parade | 100.0 % (A:100 / D:100 / E:100) — 25 s | 100.0 % (A:100 / D:100 / E:100) — 36 s | 66.7 % (A:90 / D:30 / E:80) — 64 s | 36.7 % (A:85 / D:0 / E:25) — 63 s | 11.7 % (A:35 / D:0 / E:0) — 60 s |
| humain moyen (+250 ms) | 100.0 % (A:100 / D:100 / E:100) — 30 s | 100.0 % (A:100 / D:100 / E:100) — 44 s | 68.3 % (A:55 / D:65 / E:85) — 66 s | 48.3 % (A:20 / D:45 / E:80) — 68 s | 20.0 % (A:15 / D:25 / E:20) — 68 s |

Vérifications complémentaires :
- Joueurs inactifs (`rien`, `spamParry`) : 0.0 % de victoire du N1 au N5, 0 match non terminé.
- Identité des profils (N4 face à `humain moyen (+250 ms)`, 18 matchs par profil) :
  - `aggressive` : durée moyenne de charge **1168 ms**, **38.3 poussées/min**
  - `defensive` : durée moyenne de charge **1276 ms**, **33.6 poussées/min**
  - `echo-master` : durée moyenne de charge **1293 ms**, **33.5 poussées/min**
- Équilibrage bots vs bots (`tests/unit/bots/bots.test.ts`, 400 matchs par paire, côtés alternés, 0 nul, 0 match non terminé) :
  - N1 : `aggressive` vs `defensive` 65.3 % / 34.8 % ; `aggressive` vs `echo-master` 48.5 % / 51.5 % ; `defensive` vs `echo-master` 41.3 % / 58.8 %
  - N3 : `aggressive` vs `defensive` 55.8 % / 44.3 % ; `aggressive` vs `echo-master` 59.3 % / 40.8 % ; `defensive` vs `echo-master` 59.3 % / 40.8 %
  - N5 : `aggressive` vs `defensive` 51.2 % / 48.8 % ; `aggressive` vs `echo-master` 56.0 % / 44.0 % ; `defensive` vs `echo-master` 62.7 % / 37.3 %
  - N5 vs N1 (120 matchs) : 120 / 0 (100.0 %)

## Commandes réellement lancées

1. `npx vitest run --reporter=verbose tests/unit/bots tests/unit/core`
   - `Test Files  4 passed (4)` (`tests/unit/bots/bots.test.ts`, `tests/unit/bots/strategies.test.ts`, `tests/unit/core/engine.test.ts`, `tests/unit/core/held-charge.test.ts`)
   - `Tests  26 passed (26)`
   - `Duration  22.30s` (l'ensemble de `tests/unit/bots` + `tests/unit/core` reste nettement sous 40 s)
2. `npx tsc --noEmit 2>&1 | Select-String -Pattern "src/game/bots|tests/unit/bots"`
   - 0 erreur TypeScript sur `src/game/bots` et `tests/unit/bots`.

## Notes

- Toutes les cibles et contraintes du brief LOGIC-002 sont atteintes sans modifier `src/game/core/index.ts` ni `src/contracts/config.ts`.
- Vérifié par simulation moteur déterministe uniquement (non joué en interface navigateur réelle).
