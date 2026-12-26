# Rapport de tests

État au 2026-12-25. Détails et reproductions dans `docs/reports`.

## Exécuté
- Tests unitaires (Node) : moteur, bots, entrées, sauvegarde, audio, PWA, stand, démo, tutoriel.
- Matchs solo et duel complets par script sur le vrai jeu, clavier en 1280×720 et 1920×1080, tactile simulé en 844×390.
- QA-001, sur un build de production antérieur au secours 2D et au tutoriel : jeu hors ligne serveur arrêté, parcours, quatre doigts simultanés, tailles d'écran, 20 matchs enchaînés. Aucun P0 ni P1, trois P2.

## Site en ligne, 2026-12-25 vers 19 h 20 (noyau-volta.onrender.com, version de 18 h 32)
- Chromium 161 avec WebGL et sans WebGL : le menu s'ouvre, le tutoriel se lance, aucune erreur de page, aucune requête vers un autre site.
- Hors connexion après mise en cache : page rechargée et tutoriel lancé, en 3D et en 2D. Cache complet 4,4 s après l'ouverture (2D, une mesure).
- Menu affiché en 0,4 s ; un premier essai avait pris 10 s, cause non trouvée, non reproduit.
- Aucun match complet joué sur le site en ligne pour l'instant.

## Défauts ouverts
- Mise à jour, décor qui ne charge pas et icône hors ligne : corrigés dans le code, à revérifier par le QA.
- Décors 2D de Grand-Bassam et d'Ébrié en cours.

## Jamais testé
- Vrai téléphone, iPhone, Safari, Firefox, installation, sons écoutés par une personne, vrais joueurs.

## 25 décembre 2026, version finale
166 tests de code et 15 tests navigateur réussis. Détail et limites : reports/FINAL-001.md et reports/QA-003.md.
