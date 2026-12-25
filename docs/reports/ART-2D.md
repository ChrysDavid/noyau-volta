# ART-2D : rendu Canvas 2D de secours

## Fait
- `src/render2d/index.ts` : `createRenderer2D(canvas)`, interface `ArenaRenderer` complète. Branché dans le jeu par `src/app/renderer.ts`.
- Style : théâtre de papier découpé et gravé, dessiné par le code. Aucune image embarquée, aucun import de Three.js dans les sources du dossier.
- Éléphant et hippopotame articulés, noyau, écho en anneau avec direction et compte à rebours, jauge avec seuil d'écho et zone de risque hachurée, parade, portiques qui comptent les manches.
- Trois arènes : Vonkoro (savane et Volta Noire), Grand-Bassam (façades à arcades, phare, lagune, soleil bas), Ébrié/Plateau (silhouette d'Abidjan et pont, de nuit).
- Qualité automatique en trois niveaux (haute, moyenne, légère).
- Parti pris (sans DESIGN.md) : jeu de duel pour un stand, énergie 3, rythme 2, mouvement 3.

## Vu tourner
Vrai jeu, vrai moteur, Chromium du projet, sur ce PC. Sans WebGL : `--disable-gpu --disable-software-rasterizer --disable-3d-apis`, absence vérifiée dans la page.

Version finale :
- les trois arènes en duel, 1280×720, clavier (un début de manche chacune).

Juste avant les dernières retouches de la qualité automatique, non rejoués depuis :
- un duel jusqu'au résultat à Grand-Bassam pendant que la fenêtre changeait de taille : 667×375, 844×390, 1024×768, 1920×1080, 2560×1080, 390×844, 800×1200, sans débordement horizontal. En 390×844, seul l'écran de résultat a été vu dans cette arène ;
- Ébrié en 390×844, 667×375, 844×390 et 2560×1080 ;
- bascule 3D vers 2D en plein match (`WEBGL_lose_context`) : la 2D est apparue entre 2,6 et 5,2 s après la coupure et le match est allé à son terme, 2 à 0.

Version précédente, avant l'allègement du dessin, non rejoués depuis :
- solo complet au clavier : 31 s, 2 à 0, pause, progression enregistrée, défi suivant ;
- duel complet au clavier : 27 s, 2 à 0, revanche immédiate ;
- solo complet en 844×390, tactile simulé : 28 s, une parade, pause.

## Mesures
D'autres programmes occupaient le PC (Core i7-1255U) pendant ces mesures : elles varient beaucoup d'un essai à l'autre.

| Situation | Images par seconde |
|---|---|
| Sans carte graphique, 1280×720, version finale, environ 4 s par arène | Vonkoro 57,9 ; Grand-Bassam 52,0 ; Ébrié 60,0 |
| Idem, accueil, solo et duel, version précédente | 60,0 ; 57,7 ; 58,5 |
| Processeur ralenti 4 fois, 1280×720, version précédente | match 24 à 29, accueil 22 |
| Idem, après l'allègement, PC plus chargé | match 14 à 15, puis 5 à 7 au plus fort de la charge |
| Avec carte graphique mais sans WebGL, qualité haute forcée | match 26 à 30 |

- **Objectif de 30 images/s à processeur ralenti 4 fois : non atteint** dans aucun essai. Dans les mêmes conditions, en 844×390, la page seule, sans aucun dessin, tournait à 11 puis 22 images/s : une mesure sur un PC au repos reste à faire.
- Objectif de 60 images/s : approché, pas tenu partout.
- Après une bascule sur un PC avec carte graphique, la qualité automatique est descendue à « légère », avec une image interne de 960×540 (704×396 sur un banc). Le jeu reste lisible mais perd en netteté.

## Défauts vus hors de mon périmètre
1. `src/app/renderer.ts` : pendant la perte du contexte 3D, le match continue sans image (chrono passé de 20 à 15). Mettre le match en pause sur `onLost(true)` et réduire `LOST_MS` de 4000 à environ 1500.
2. `src/app/renderer.ts` : Three.js est chargé même sans WebGL et écrit deux erreurs dans la console. Tester WebGL sur un canvas jetable, puis importer `@/render` à la demande.
3. `src/app/renderer.ts` : `SLOW_FRAME_MS = 70` ne réagit qu'en dessous de 14 images/s. Proposition : 45.
4. `src/app/renderer.ts`, à la lecture : si le chargement de `@/render2d` échoue, aucun nouvel essai n'est fait.
5. Interface en 390×844 à la souris : le bouton « Signer » et les valeurs du résultat sont coupés à droite, et le bouton pause recouvre « Eau ».

## Non testé
- Aucun vrai téléphone ni tablette ; ni Firefox ni Safari.
- Match complet à Ébrié, duel tactile, tutoriel et mouvement réduit en 2D dans le vrai jeu.
- Fuite mémoire après de nombreux changements d'arène.
- Version compilée : morceau 2D séparé et présent dans le cache hors connexion.
- Tests unitaires du rendu 2D : non écrits.

## Rejouer
Le port 5182 était pris, le banc utilise 5183.
- `npx vite --config src/render2d/dev/vite.config.ts`
- `node src/render2d/dev/play.mjs <dossier> <accueil|solo|duel|arenes|tailles|bascule> [LxH] [tactile]` ; `GAGNES=6` ouvre toutes les arènes.
- `node src/render2d/dev/bench.mjs 1280x720 4` : cadence, processeur ralenti 4 fois.

Types : `npx vue-tsc --noEmit` sans erreur. Captures : `docs/reports/captures-2d/`.
