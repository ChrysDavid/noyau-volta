# FINAL-001 : contrôle demandé par Chrys David

25 décembre 2026, PC portable Intel Iris Xe, Chromium. Aucun vrai téléphone. Relancer : `node tests/e2e/scripts/final.mjs <adresse> <nom>`. Captures : docs/reports/captures-final.

| Contrôle | Version locale | Site en ligne (avant correction) |
|---|---|---|
| `npm run build` | réussi | – |
| `npm test` | 166 sur 166 | – |
| `npm run test:e2e` | 15 sur 15 en 2,1 min ; 15 ignorés car prévus pour l'autre format d'écran | – |
| 3D WebGL2, trois arènes, duel terminé | 60 images/s | 60 images/s |
| `?render=2d`, solo terminé | 60 images/s | 50 images/s |
| 2D automatique sans WebGL | 60 images/s | 60 images/s |
| Pixel 7 simulé, deux joueurs, appuis simultanés, duel terminé | réussi | réussi |
| Pixel 7 simulé tenu debout | demande de tourner, puis duel terminé | idem |
| Hors ligne : cache complet, réseau coupé, navigateur fermé puis relancé, solo terminé | réussi, aucun fichier manquant | match terminé, mais 3 images manquantes |

Images par seconde relevées pendant 3 s en 1280×720, à deux contrôles à la fois.

## Défaut trouvé et corrigé
Hors ligne sur Render seulement, le relief de l'éléphant et de l'hippopotame et une icône ne se chargeaient pas, alors que le jeu annonçait « Prêt hors connexion ». Render répond `Vary: Accept` : le navigateur refusait alors l'image déjà en cache. Le service worker ignore maintenant cet en-tête (public/sw-vary.js). Le serveur local envoie désormais le même en-tête, et le test hors ligne, qui excusait les erreurs réseau, n'en accepte plus aucune : il échoue sans la correction et réussit avec.

## Pas testé
Correction sur le site en ligne (après envoi), vrai téléphone, Safari, Firefox, installation, son à l'oreille, dix joueurs.
