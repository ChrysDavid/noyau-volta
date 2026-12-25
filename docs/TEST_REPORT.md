# Rapport de tests

État au 2026-12-25. Détails et reproductions dans `docs/reports`.

## Exécuté
- Tests unitaires (Node) : moteur, bots, entrées, sauvegarde, audio, PWA, stand, démo, tutoriel.
- Matchs solo et duel complets par script sur le vrai jeu, clavier en 1280×720 et 1920×1080, tactile simulé en 844×390.
- QA-001, sur un build de production antérieur au secours 2D et au tutoriel : jeu hors ligne serveur arrêté, parcours, quatre doigts simultanés, tailles d'écran, 20 matchs enchaînés. Aucun P0 ni P1, trois P2.

## Défauts ouverts
- P2 : mise à jour jamais proposée au joueur (panneau écrit, pas encore branché).
- P2 : décor qui ne charge pas, attente sans fin (bascule 2D écrite, pas encore branchée).
- Sans WebGL, le site en ligne affiche une erreur (rendu 2D en cours).

## Corrigé, à revérifier sur le prochain build
- favicon absent du cache hors ligne.

## Jamais testé
- Vrai téléphone, iPhone, Safari, Firefox, installation, sons écoutés par une personne, vrais joueurs.
