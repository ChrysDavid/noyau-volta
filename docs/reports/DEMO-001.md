# Rapport DEMO-001

## Fait

- `src/game/demo/index.ts` : implémentation de `createDemo()` pilotant le vrai moteur (`createEngine`) avec `{ ...defaultConfig, countdownMs: 0 }`, sans DOM ni hasard. Séquence déterministe de 660 pas à 60 Hz (`11,0 s`, sous la limite de 15 s) en trois étapes nommées :
  - `'charge'` (pas 1 à 100) : joueur 0 charge moyennement (750 ms) et pousse sans écho.
  - `'echo'` (pas 101 à 340) : joueur 0 charge longtemps (1700 ms), `echo-armed`, `push`, `echo-scheduled`, puis `echo-fired`.
  - `'parry'` (pas 341 à 660) : joueur 1 charge longtemps (1700 ms), `echo-scheduled`, joueur 0 pare (`parry-start`), renverse l'écho (`echo-reversed`) et l'écho renversé se déclenche (`echo-fired`).
  - Interface exposée : `step(): { events, stage }`, `state`, `prev`, `done`, `stage`, `reset()`.
- `tests/unit/demo/demo.test.ts` : 4 tests couvrant démarrage direct sans compte à rebours, durée `<= 15 s` et arrêt à `done`, ordre strict `'charge' -> 'echo' -> 'parry'` avec continuité `prev -> state`, émission réelle de tous les événements attendus sans incident (`overload`, `parry-miss`, `echo-refused`, `round-over`), et déterminisme exact après `reset()` (complet, mi-parcours et entre instances).
- `docs/SUBMISSION.md` : dossier de soumission en anglais pour la catégorie *Event Mini Game* couvrant les cinq critères (technique & usage JetBrains, design, impact, idée, présentation), fondé uniquement sur les faits présents dans les rapports du dépôt, avec tous les éléments non prouvés marqués `TO CONFIRM`.
- `docs/VIDEO_SCRIPT.md` : plan de tournage minuté en anglais de `2 min 45 s` (< 3 min) couvrant du jeu réel, les deux modes (solo et duel local), une partie hors ligne après coupure réseau et le travail dans WebStorm 2026.3.2 (`.run/`, Vitest, débogueur sur `step()`).

## Commandes exécutées et résultats exacts

1. `npx vitest run tests/unit/demo`
   - `Test Files  1 passed (1)`
   - `Tests  4 passed (4)`
   - `Duration  449ms`
   - Code de sortie : `0`
2. `npx vue-tsc --noEmit`
   - 0 erreur TypeScript/Vue
   - Code de sortie : `0`

## Restes et points non vérifiés

- Aucun test en interface navigateur : le branchement de `createDemo()` sur le rendu 3D (`GameRenderer`) dans `src/ui` relève du lot UI/ART (jalon 2).
- `docs/SUBMISSION.md` et `docs/VIDEO_SCRIPT.md` comportent des marqueurs `TO CONFIRM` à lever avant soumission finale : résultats de `JB-001` (Junie), `QA-001` (E2E), `UI-002`, jalon 2 d'`ART-001` (décors Grand-Bassam/Ébrié, 60 ips en moyen), tests sur vrai téléphone / hors ligne réel / écoute audio réelle, et liens finaux (dépôt public / démo / vidéo).
