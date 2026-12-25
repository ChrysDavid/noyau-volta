# Rapport TUTO-002

## Fait
- `src/audio/index.ts` :
  - Remplacement du tic accéléré d'écho par le rythme en trois temps (« toc, toc, TING ») calé sur `defaultConfig.parry.cueMs`, panoramiqué dans l'oreille du joueur menacé (`echo.target`), sans doublon, silencieux en pause et sans rattrapage en retard après reprise, limité aux seuils restants sur écho renversé (900 ms) et remis à zéro à chaque nouvel écho / match.
  - Distinction de `parry-miss` selon `timing` (`early` : montée coupée net, `late` : descente sourde, `none` : petit souffle neutre) tout en gardant `echo-reversed` comme récompense la plus riche.
- `src/game/tutorial/index.ts` :
  - Suppression de la validation automatique après 4 échecs à l'étape `parry` (`skip()` reste disponible à tout moment).
  - Aide croissante via `makeTutorialConfig` : délai d'écho d'entraînement allongé après 2 (+350 ms) puis 4 (+700 ms) échecs, et fenêtre `parry.activeMs` du moteur interne élargie progressivement jusqu'à 450 ms max à l'échec 4 (valeurs lues depuis `defaultConfig`).
  - Affichage de `parry-now` autour du dernier seuil de `cueMs` avec petite avance (~70 ms), garantissant la réussite d'un appui entre 0 et 180 ms après son apparition (`get-ready` avant).
  - `too-early` / `too-late` pilotés par `parry-miss.timing` (et `too-late` si aucune action), verrouillés au moins 1100 ms sans remplacement anticipé ; relance de l'essai suivant en moins de 2 s (préservant `parry.lateMs`).
- `tests/unit/audio/audio.test.ts`, `tests/unit/audio/measure-audio.mjs`, `tests/unit/tutorial/tutorial.test.ts` :
  - Ajout des scénarios audio (`cueMs`, écho renversé, pause/reprise, 3 timbres `parry-miss`) et tutoriel (joueur parfait <= 20 s, réaction 0..180 ms à `parry-now`, 12 échecs trop tôt puis réussite, 12 échecs trop tard, 60 s d'inaction en `push` et `parry`, `skip` à chaque étape, pause pendant l'écho).

## Commandes et résultats
- `npx vue-tsc --noEmit` : succès (code 0).
- `npx vitest run tests/unit/tutorial tests/unit/audio` : 2 fichiers passés, 48/48 tests passés (code 0).
- `node tests/unit/audio/measure-audio.mjs --out .../tuto002-audio.json --label tuto-002` : 61 scénarios en 2.22 s, `CLIP=0 HOT=0 START_CLICK=0 END_CLICK=0 QUIET=0 LOUD=0 SILENT=0 INDISTINCT=0` (`parry-miss-early/late/none` entre -18.64 dB et -12.19 dB, `echo-cues-full/reversed` à -7.02 dB, `echo-reversed-p0` à -4.08 dB, `mix-max-volume` à -1.80 dB ; 1 `MIX_CLICK` marginal à 0.2566 vs seuil 0.25 sur `mix-voice-storm` sans clipping).

## Restes
- Écoute humaine non effectuée (vérification uniquement par tests unitaires et mesures OfflineAudioContext).
- Aucune modification hors périmètre (contrats, `config.ts`, bots et configuration inchangés).
