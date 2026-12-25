# AUDIO-002 : sons expressifs, mesures hors-ligne et protocole playtest

## Fait

- **Script de mesure Chromium** : `tests/unit/audio/measure-audio.mjs`. Bundle `src/audio/index.ts` en mémoire via Vite, lance Chromium Playwright (`--mute-audio`), rend 56 scénarios en `OfflineAudioContext` (44,1 kHz stéréo) en ~2–5 s et mesure crête (dBFS), RMS (dBFS), durée active (ms), sauts/clics de début et de fin, saut maximal et écrêtage sous mélange chargé (`mix-heavy-battle`, `mix-voice-storm`, `mix-max-volume`), ainsi que la séparation spectrale (centroïde et bandes) des paires Terre/Eau et des 3 ambiances. Sorties enregistrées : `docs/reports/audio/baseline.json` (avant) et `docs/reports/audio/after.json` (après).
- **Corrections et enrichissements** dans `src/audio/index.ts` (même API `createAudio`, aucun `AudioContext` avant `unlock()`, voix bornées à `MAX_VOICES = 32`, aucune mélodie existante ni imitation de chant ou d'instrument sacré) :
  - **Anti-clic & saturation** : bus `fxBus`/`ambBus` initialisés dès `unlock()` sans transitoire ; enveloppes démarrant et fermant à `0` ; bruit pré-adouci (passe-bas 1 pôle) éliminant les sauts Nyquist brutaux (`overload` passe de `maxJumpAll` 0,716 à 0,037) ; vol de voix progressif (fondu doux anticipé sous le plafond `MAX_VOICES`) éliminant les clics en rafale (`mix-voice-storm` : 0,451 → 0,220) ; compresseur calibré (`-14 dB`, ratio `8`) sans écrêtage même à volume 100 %.
  - **Équilibrage** : remontée des sons trop faibles (`charge-start`, `charge-cancel`, `echo-refused`, `feint`, `echo-scheduled`, `overtime`) ; `echo-reversed` placé au sommet de la hiérarchie (`-4,08 dBFS` crête, `-20,0 dBFS` RMS, 856 ms, arpège triomphant + signature du champion).
  - **Voix des champions** : Terre (joueur 0 : grave, terreuse, souffle de trompe stylisé) vs Eau (joueur 1 : gargouillis, bulles ascendantes, résonance liquide) sur poussée, surcharge, charge continue, victoire et soupir de défaite du perdant (panoramique opposé).
  - **Montée musicale** : motif modal original ascendant et accélérant dans `update(state)` en fin de manche serrée (`<= 6 s`, `|position| <= 0,45`) et en prolongation (`overtime`), coupé à la pause, en fin de manche et à `suspend()`.
  - **Trois ambiances nettement distinctes** : `vonkoro` (clapotis, brise sèche, insectes aigus, centroïde 1062 Hz), `bassam` (houle océanique et écume rythmée, 434 Hz), `ebrie` (bourdonnement nocturne urbain et reflets harmoniques, 120 Hz).
- **Tests unitaires** : `tests/unit/audio/audio.test.ts` enrichi (voix Terre/Eau, soupir de défaite, montée fin de manche/prolongation, enveloppes anti-clic, initialisation immédiate des bus).
- **Protocole playtest** : `docs/PLAYTEST.md` (français puis anglais, 2 pages max, 10 joueurs × 5 min, consentement/anonymat, consigne mot à mot, interdits observateur, 3 questions finales, seuils 8/10 et 5/10 + plan d'action si manqué, grilles vierges sans données inventées).

## Mesures avant / après (Chromium `OfflineAudioContext`, 44,1 kHz stéréo)

### Synthèse des anomalies (56 scénarios)

| Indicateur | Avant (`baseline.json`) | Après (`after.json`) |
|---|---|---|
| Écrêtage (`CLIP` / `HOT`) | 0 / 0 | 0 / 0 |
| Clics début / fin (`START_CLICK` / `END_CLICK`) | 0 / 0 | 0 / 0 |
| Clics en mélange chargé (`MIX_CLICK`) | **3** (`mix-heavy-battle`, `mix-voice-storm`, `mix-max-volume`) | **0** |
| Sons trop faibles (`TOO_QUIET`, crête < -25 dBFS) | **4** (`charge-start` p0/p1, `echo-refused` p0/p1) | **0** |
| Scénarios silencieux (`SILENT`) | **2** (`tension-close-round`, `tension-overtime`) | **0** |
| Paires indiscernables (`INDISTINCT`, sur 9 paires) | **7** (Terre/Eau ×6, `bassam` vs `ebrie`) | **0** |

### Extrait détaillé (avant → après)

| Scénario | Crête (dBFS) | RMS (dBFS) | Durée (ms) | Saut max | Centroïde (Hz) |
|---|---:|---:|---:|---:|---:|
| `charge-start-p0` | -28,14 → -18,43 | -47,64 → -34,72 | 69 → 62 | 0,001 → 0,003 | 302 → 209 |
| `echo-refused-p0` | -25,25 → -15,14 | -40,87 → -30,69 | 88 → 140 | 0,004 → 0,013 | 166 → 199 |
| `push-full-p0` (Terre) | -3,19 → -5,24 | -22,21 → -23,75 | 384 → 366 | 0,036 → 0,033 | 77 → 89 |
| `push-full-p1` (Eau) | -3,32 → -6,18 | -21,86 → -24,19 | 384 → 355 | 0,035 → 0,028 | 78 → 358 |
| `overload-p0` (Terre) | -3,20 → -10,65 | -30,53 → -30,33 | 428 → 464 | 0,613 → 0,021 | 194 → 134 |
| `overload-p1` (Eau) | -3,80 → -12,16 | -30,47 → -28,60 | 454 → 457 | 0,716 → 0,037 | 144 → 630 |
| `echo-reversed-p0` | -6,11 → -4,08 | -23,38 → -20,02 | 1006 → 856 | 0,252 → 0,046 | 778 → 496 |
| `round-over-p0` / `p1` | -13,37/-13,35 → -11,76/-12,06 | -29,68/-29,74 → -28,42/-25,70 | 472 → 525/488 | 0,022 → 0,032 | 684/684 → 151/508 |
| `match-over-p0` / `p1` | -4,24/-4,19 → -6,89/-7,84 | -23,93/-23,91 → -23,53/-23,23 | 1422 → 1379/1386 | 0,168 → 0,051 | 1032/1032 → 168/756 |
| `tension-close-round` | silencieux → -15,58 | silencieux → -36,30 | 0 → 3542 | 0 → 0,010 | 0 → 235 |
| `tension-overtime` | silencieux → -14,01 | silencieux → -33,26 | 0 → 3483 | 0 → 0,011 | 0 → 482 |
| `ambience-vonkoro` | -22,97 → -19,71 | -36,99 → -34,57 | 3890 → 3891 | 0,030 → 0,036 | 841 → 1062 |
| `ambience-bassam` | -21,28 → -17,40 | -34,87 → -31,36 | 3890 → 3890 | 0,015 → 0,028 | 108 → 434 |
| `ambience-ebrie` | -27,85 → -20,89 | -37,59 → -30,80 | 3891 → 3891 | 0,001 → 0,002 | 85 → 120 |
| `mix-heavy-battle` | -1,80 → -2,38 | -22,28 → -21,06 | 2152 → 2153 | 0,352 → 0,117 | 549 → 519 |
| `mix-voice-storm` | -2,17 → -1,15 | -17,06 → -14,96 | 1440 → 1440 | 0,451 → 0,220 | 116 → 132 |
| `mix-max-volume` | -1,79 → -1,66 | -16,85 → -16,36 | 1752 → 1753 | 0,342 → 0,168 | 608 → 647 |

## Commandes lancées et résultats exacts

1. `node tests/unit/audio/measure-audio.mjs --out docs/reports/audio/baseline.json --label baseline`
   - `56 scénarios en 5.17 s` — `CLIP=0 HOT=0 START_CLICK=0 END_CLICK=0 MIX_CLICK=3 QUIET=4 LOUD=0 SILENT=2 INDISTINCT=7`.
2. `node tests/unit/audio/measure-audio.mjs --out docs/reports/audio/after.json --label after`
   - `56 scénarios en 2.09 s` — `CLIP=0 HOT=0 START_CLICK=0 END_CLICK=0 MIX_CLICK=0 QUIET=0 LOUD=0 SILENT=0 INDISTINCT=0`.
3. `npx vitest run tests/unit/audio`
   - `Test Files 1 passed (1)`, `Tests 30 passed (30)`.
4. `npx vue-tsc --noEmit`
   - Code retour `0`, aucune erreur.

## Limites et restes

- **Personne n'a écouté ces sons.** Toutes les vérifications ont été réalisées par synthèse hors-ligne (`OfflineAudioContext` dans Chromium avec `--mute-audio`) et par tests unitaires. Une écoute humaine sur casque et haut-parleurs (PC et téléphone) reste indispensable pour juger le timbre, la musicalité et la fatigue auditive.
- Le protocole `docs/PLAYTEST.md` est prêt mais aucun des 10 joueurs n'a encore été testé (tableaux laissés vierges).
- Aucune modification de contrat, de dépendance ou de configuration ; aucune commande git exécutée.
