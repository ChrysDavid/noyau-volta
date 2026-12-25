# Décisions

- 2026-12-25 : Vue 3, TypeScript strict, Vite, Three.js, moteur maison à pas fixe 60 Hz.
- 2026-12-25 : la parade n'agit que sur l'écho. Un écho renversé repart après 900 ms, pour laisser une vraie chance de contre-parade.
- 2026-12-25 : deux manches nulles d'affilée terminent le match sur un nul, pour garder le format stand.
- 2026-12-25 : sons synthétisés dans le navigateur, donc aucune licence audio tierce.
- 2026-12-25 : parcours solo de 9 défis, 3 par arène.
- 2026-12-25 : pas de worktrees, car les commits attendent l'accord de Chrys David. Un seul dossier, propriété stricte par sous-dossier.
- 2026-12-25 : course légère réduite de 0,06 à 0,04. À 0,06, marteler le bouton battait le bot de niveau 5 dans 75 % des matchs simulés (40 matchs) ; à 0,04, 80 % au niveau 1, 33 % au niveau 2, 3 % au niveau 3, 0 % ensuite.
- 2026-12-25 : une charge maintenue pendant le compte à rebours ou la récupération démarre dès que possible, sinon un appui anticipé était perdu.
- 2026-12-25 : consigne de Chrys David, tout le graphisme est réservé à Claude Opus 5.6 effort Max. L'apparence de ScoresSheet et OfflinePanel, écrite par Sonnet, est à refaire par ART-001.
- 2026-12-25 : sans WebGL, contexte perdu plus de 1,5 s ou appareil trop lent en qualité auto, le jeu passe seul en Canvas 2D (`src/app/renderer.ts`). `?render=2d` force ce mode.
- 2026-12-25 : l'aide devient un tutoriel jouable sur le vrai moteur, avec un adversaire scénarisé.
- 2026-12-25 : second agent Opus 5.6 Max autorisé par Chrys David, réservé au rendu 2D.
- 2026-12-25 : la feinte rend 60 % de la charge si on recharge vite. Sans cela elle ne servait qu'à perdre sa charge.
- 2026-12-25 : la parade se joue sur un rythme en trois temps, le même à l'image, au son et dans le tutoriel.
- 2026-12-25 : pendant une charge, le bouton Parer pare aussitôt si un écho arrive, sinon il feinte. Le débutant n'a plus à relâcher avant de parer.
- 2026-12-25 : charge en courbe (0,68) et écho renversé à 70 %. Mesuré sur 8 styles simulés, 40 matchs par paire : longues+parade, moyennes+parade, moyennes+parade directe et mélange gagnent entre 38 et 63 % l'un contre l'autre ; tous les styles sans parade sont battus. Une droite (1) laissait « longues+parade » à 100 %.
