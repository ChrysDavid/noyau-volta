# TUTO-ONBOARDING — retour joueur

## Changements

- Le moteur du tutoriel existait déjà (pousser, écho, parer). Les entrées Jouer, Parcours, À deux et Stand proposent désormais ce vrai entraînement avant le premier match, avec continuation vers le mode et la sélection demandés.
- La sortie explicite « Passer le tutoriel » reste possible et est mémorisée. Quitter une leçon inachevée ne la valide pas. Le tutoriel reste accessible en permanence depuis l'accueil.
- Objectif du jeu, raison de chaque geste, repère d'entraînement et aide à la rotation automatique sont visibles en FR/EN. Les commandes restent celles du jeu ; pas de modification du moteur, des contrats ni des dépendances.
- Tests de première partie, duel, abandon, téléphone, rotation ajoutés. La progression et les scores sont préservés.

## Vérifications (26/12/2026)

- `npm run typecheck` : OK.
- `npm run build` : OK, PWA précache 50 entrées.
- `npm run test` : 19 fichiers, 166 tests réussis.
- Playwright, Chromium 158 avec configuration locale non commise : rendu 2D forcé, 6 scénarios réussis (premier lancement, tutoriel réussi, duel, abandon, PWA hors ligne, tactile) ; test mobile de rotation ajouté et réussi.
- WebGL logiciel (SwiftShader), écran tactile émulé : 2 tests réussis, premier duel et rotation. Ordinateur 960×540 : tutoriel complet puis solo et tutoriel complet avant duel, 2 tests réussis. Un premier essai à 1440×810 a dépassé le délai du test de parade ; la machine de test ne reproduit pas les performances d'un téléphone physique.
- Aucun appareil physique ni déploiement en production testé par cette PR. Refaire la recette sur Android/iOS réels, vérifier le tutoriel avec un nouveau joueur et confirmer la fluidité 3D.
