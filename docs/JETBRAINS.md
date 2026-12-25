# Processus JetBrains

WebStorm sert à lancer, déboguer et contrôler le projet. Ouvrir le dossier `noyau-volta`.

- **Lancer** : configurations partagées dans `.run` (jeu, tests, build, production, tests navigateur).
- **Déboguer** : lancer « 1 Jeu (dev) », puis « Debug du jeu », avec un point d'arrêt dans `src/game/core/index.ts`, fonction `step`.
- **Contrôler** : inspection du code avant chaque jalon, WebStorm fermé :
  `E:\JetBrains\WebStorm\bin\inspect.bat <projet> <projet>\.idea\inspectionProfiles\Project_Default.xml <sortie> -d <projet>\src -v1`
- **Junie dans Air** : lots de revue indépendante, un à la fois, avec les quotas de l'abonnement. Aucune recharge de crédits.

## Lot JB-001, à donner à Junie

> Lis AGENTS.md puis exécute le lot JB-001. Fais un audit indépendant de src/storage, src/pwa et src/audio, dont tu n'es pas l'auteur. Compare-les à src/contracts/index.ts, src/contracts/config.ts et src/app/session.ts. Cherche les vrais bugs : sauvegarde perdue ou abîmée, changement de jour, stockage plein, mise à jour pendant un match, cache incomplet annoncé prêt, son qui reste bloqué, son avant un geste, nœuds audio non libérés. Pour chaque bug, écris d'abord un test qui échoue dans tests/unit/review-services et lance-le. Écris uniquement dans tests/unit/review-services et docs/reports/JB-001.md. Ne corrige pas le code source. Aucune commande git.
