# ART-2D : rendu Canvas 2D de secours

## Fait
- `src/render2d/index.ts` : `createRenderer2D(canvas)`, interface `ArenaRenderer` complète. Branché dans le jeu par `src/app/renderer.ts`.
- Style : théâtre de papier découpé et gravé, dessiné par le code. Aucune image embarquée, aucun import de Three.js dans les sources du dossier.
- Éléphant et hippopotame articulés, noyau, écho en anneau avec direction et compte à rebours, jauge avec seuil d'écho et zone de risque hachurée, parade, portiques qui comptent les manches.
- Hyène arbitre (`referee.ts`) : introduction, compte à rebours, fin de manche, désignation du vainqueur, jamais pendant le jeu. Règles d'apparition reprises de `src/render/referee.ts`.
- Cadrages de l'introduction et de la victoire (`cue`), sans travelling en mouvement réduit.
- Trois arènes : Vonkoro (savane et Volta Noire), Grand-Bassam (façades à arcades, phare, lagune, soleil bas), Ébrié/Plateau (silhouette d'Abidjan et pont, de nuit).
- Qualité automatique en trois niveaux (haute, moyenne, légère).
- Mouvement réduit : vagues, clapotis et flèches immobiles, hyène posée sans vol.

## Vu tourner
Vrai jeu, vrai moteur, Chromium du projet, sur ce PC. Sans WebGL : `--disable-gpu --disable-software-rasterizer --disable-3d-apis`, absence vérifiée dans la page. Console sans erreur dans tous les essais de la version finale.

Version finale, 1280×720 sauf mention :
- introduction entière, en mouvement normal, en mouvement réduit et en 667×375 ;
- tutoriel terminé en 11 s, panneau « Tu sais jouer » ;
- solo complet à Ébrié : 59 s, défaite 0 à 2, 7 parades, chrono figé en pause, « Rejouer » relance aussitôt. La hyène désigne l'hippopotame ;
- duel complet en 390×844 à la souris : 26 s, 2 à 0, revanche immédiate. La hyène désigne l'éléphant ;
- un début de manche dans chacune des trois arènes ;
- bascule 3D vers 2D en plein match (`WEBGL_lose_context`) : au contrôle fait à 2,6 s la 2D était affichée, chrono figé à 21 et menu de pause ouvert. Après « Reprendre », match terminé 2 à 0.

Juste avant les trois dernières petites retouches (vagues, clapotis, eau sous la berge) :
- solo complet à Ébrié gagné 2 à 0 en 59 s, progression passée de 6 à 7, « Défi suivant ».

Versions plus anciennes, sans la hyène, non rejoués depuis :
- 844×390, 1024×768, 1920×1080, 2560×1080 et 800×1200, sans débordement horizontal ;
- solo complet en 844×390, tactile simulé.

## Mesures
D'autres programmes occupaient le PC (Core i7-1255U) : les valeurs varient d'un essai à l'autre.

| Situation, sans carte graphique | Images par seconde |
|---|---|
| Vonkoro, Grand-Bassam, Ébrié, environ 4 s chacune | 55,2 ; 56,5 ; 54,2 |
| Solo complet à Ébrié | 51,6 (pire image 250 ms, 50 images sur 3049 au-delà de 34 ms) |
| Introduction, tutoriel | 59,4 ; 60,0 |
| Duel complet en 390×844 | 58,3 |
| Introduction en 667×375 | 29,9 (cause non cherchée) |
| Processeur ralenti 4 fois, version sans la hyène | 24 à 29, puis 5 à 15 sur PC plus chargé |

- **Objectif de 30 images/s à processeur ralenti 4 fois : non atteint** dans aucun essai, et non remesuré avec la hyène.
- Objectif de 60 images/s : approché, pas tenu partout.
- Avec carte graphique mais sans WebGL, version sans la hyène : 26 à 30 images/s en qualité haute forcée. L'automatique peut descendre à une image interne de 960×540, lisible mais moins nette.
- Mouvement réduit, pixels changés en 0,5 s de jeu : scène 2,09 % contre 10,69 % en normal ; vagues 0 % contre 13,13 %.

## Défauts hors de mon périmètre
- Corrigés et revus en jeu : pause à la perte du contexte, bascule plus rapide, erreurs Three.js sans WebGL, résultat coupé et bouton pause en 390×844.
- Reste, à la lecture de `src/app/renderer.ts` : si le chargement de `@/render2d` échoue, aucun nouvel essai n'est fait.

## Non testé
- Aucun vrai téléphone ni tablette ; ni Firefox ni Safari.
- Tactile avec la version finale, et duel tactile.
- Hyène dans les autres tailles que 1280×720, 667×375 (introduction seulement) et 390×844. Fin de manche vue sur le banc, pas capturée en jeu. Pas de comparaison à l'écran avec la hyène 3D.
- Bascule automatique pour appareil lent (seuil de 50 ms).
- Fuite mémoire après de nombreux changements d'arène.
- Version compilée : morceau 2D séparé et présent dans le cache hors connexion.
- Tests unitaires du rendu 2D : non écrits.

## Rejouer
Le port 5182 était pris, le banc utilise 5183.
- `npx vite --config src/render2d/dev/vite.config.ts`
- `node src/render2d/dev/play.mjs <dossier> <accueil|intro|tutoriel|solo|duel|arenes|tailles|bascule|mouvement> [LxH] [tactile]` ; `GAGNES=6` ouvre toutes les arènes et place le solo à Ébrié, `ARENE=2` choisit Ébrié en duel, `CALME=1` active le mouvement réduit.
- `node src/render2d/dev/bench.mjs 1280x720 4` : cadence, processeur ralenti 4 fois.

Types : `npx vue-tsc --noEmit` sans erreur. Captures : `docs/reports/captures-2d/`.
