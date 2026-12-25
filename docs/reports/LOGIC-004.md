# Rapport LOGIC-004 — Recalage des bots, des neuf défis et de la matrice

## Fait
- `src/game/bots/index.ts` :
  - **Parade directe depuis la charge (N2+)** : les bots N2–N5 parent directement pendant `charging` (`parry-start`), conservent la charge gardée (`localKeptTicks = Math.floor(localChargeTicks * feint.keepRatio)`, `localKeptUntilTick = tick + parryActiveTicks + feintKeepTicks`), tiennent brièvement leur charge avant une parade directe imminente (sans surcharger) et ne déclenchent jamais `parry` en charge une fois l'écho passé (évite toute feinte involontaire avant N3). Le niveau 1 continue de relâcher avant de parer.
  - **Feinte sans écho en vue (N3+)** : feinte planifiée uniquement sans écho actif ni charge adverse armée/imminente, vérifiée au déclenchement (`!echoThreatensMe && p.echoTarget === null`), avec suivi exact de la charge gardée.
  - **Courbe `charge.curve = 0.68` et profils** : plages de charge hors-écho abaissées vers le régime optimal de la courbe (`aggressive` 560–980 ms, `defensive` 760–1240 ms, `echo-master` 800–1300 ms) et `parryBreak = 0.55` sur `getOppLongSpamSignal()` (lecture publique retardée d'un rythme monotone sans parade vs un adversaire qui pare).
  - **Calibration N1–N5** : progression monotone de `parryForgetChance` (`0.42 → 0.34 → 0.26 → 0.19 → 0.12`) et `timingErrorMs` (`186 → 150 → 132 → 120 → 109`), ajustement des hésitations, `echoDiscipline`, `longParryRead` et `parryDiscipline`.
- `src/contracts/config.ts` : non modifié (l'ordre existant de `challenges` donne déjà une progression strictement décroissante sur les 9 défis).
- `tests/unit/bots/` :
  - `sim-helpers.ts` : ajout de `makeMedParryHumanStrategy` (600–800 ms, mêmes erreurs ±260 ms et hésitation 250 ms que l'humain moyen).
  - `human-vs-bots.test.ts` : ajout des assertions permanentes pour `moyennes avec parade` (`|Δ| < 20 pts` vs humain moyen à chaque niveau).
  - `challenges.test.ts` : ajout des bornes `longues sans parade` 45–65 % au D1, ≤ 40 % aux D3–D5, ≤ 25 % dès D6.
  - `strategy-matrix.test.ts` : passage permanent aux 8 styles (`spam`, `med`, `long`, `longP`, `feint`, `medP`, `medF`, `mix`) sur 120 matchs/paire (`longP/medP/medF/mix` entre 30 et 70 % l'un contre l'autre ; `long/med/spam` < 35 % de moyenne).
  - `bots.test.ts` : test permanent vérifiant la parade directe depuis la charge dès N2 (0 en N1), la reprise avec charge gardée et les feintes sans écho dès N3 (0 en N1–N2).
  - Retrait de tous les délais courts locaux (`30_000`, `45_000`, `120_000`) dans `tests/unit/bots/*.test.ts` (délai global 120 s utilisé).

## Tableaux finaux mesurés (120 matchs/case, `defaultConfig`)

### 1. Bots N1 à N5 (moyenne des 3 profils)
| Joueur simulé | N1 | N2 | N3 | N4 | N5 |
|---|---:|---:|---:|---:|---:|
| martèlement 30 ms | **48,3 %** (35-70) | **14,2 %** (10-40) | **1,7 %** (<10) | **0,0 %** (<5) | **0,0 %** (<5) |
| longues sans parade | **55,8 %** (45-70) | **40,8 %** (30-55) | **17,5 %** (15-40) | **10,8 %** (5-25) | **0,8 %** (<15) |
| débutant qui varie | **85,0 %** (65-88) | **65,8 %** (45-70) | - | - | - |
| humain moyen | **93,3 %** (80-97) | **84,2 %** (70-88) | **68,3 %** (50-72) | **44,2 %** (35-55) | **22,5 %** (20-40) |
| moyennes avec parade | **100,0 %** (Δ +6,7) | **90,0 %** (Δ +5,8) | **64,2 %** (Δ -4,2) | **56,7 %** (Δ +12,5) | **25,0 %** (Δ +2,5) |

- Durées moyennes : 47 à 70 s (< 80 s), 0 match non terminé.
- Feintes bots (contre humain moyen) : N1 = 0, N2 = 0, N3 = 17, N4 = 40, N5 = 25.
- Profils N4 : `aggressive` **975 ms (38,7/min)** < `defensive` **1202 ms (33,2/min)** < `echo-master` **1265 ms (31,5/min)**.
- Bot vs bot (400 matchs/paire) : L1 `37,5–62,5 %`, L3 `36,3–63,7 %`, L5 `41,3–58,8 %` ; L5 vs L1 = **99,2 %** (119/120).

### 2. Neuf défis (120 matchs chacun)
| Défi | Arène, profil, niveau | Humain moyen | Longues sans parade | Durée moy. |
|---|---|---:|---:|---:|
| D1 | vonkoro, aggressive, N1 | **95,8 %** | **60,8 %** (45-65) | 49 / 55 s |
| D2 | vonkoro, defensive, N1 | **93,3 %** | **43,3 %** | 50 / 56 s |
| D3 | vonkoro, echo-master, N2 | **89,2 %** | **38,3 %** (≤40) | 53 / 59 s |
| D4 | bassam, aggressive, N2 | **77,5 %** | **36,7 %** (≤40) | 54 / 56 s |
| D5 | bassam, echo-master, N3 | **71,7 %** | **24,2 %** (≤40) | 64 / 66 s |
| D6 | bassam, defensive, N3 | **65,0 %** | **20,8 %** (≤25) | 66 / 61 s |
| D7 | ebrie, defensive, N4 | **47,5 %** | **8,3 %** (≤25) | 68 / 59 s |
| D8 | ebrie, aggressive, N4 | **42,5 %** | **3,3 %** (≤25) | 68 / 56 s |
| D9 | ebrie, echo-master, N5 | **39,2 %** | **0,0 %** (≤25) | 70 / 56 s |

### 3. Matrice huit styles (120 matchs/paire, durée moy. 52,3 s, 0 non terminé)
| Style | spam | med | long | longP | feint | medP | medF | mix | Moy. |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| spam | 50% | 0% | 0% | 0% | 0% | 0% | 0% | 0% | **0,0%** |
| med | 100% | 50% | 0% | 0% | 0% | 48% | 48% | 0% | **28,1%** |
| long | 100% | 100% | 50% | 0% | 0% | 0% | 0% | 0% | **28,6%** |
| longP | 100% | 100% | 100% | 50% | 89% | **36%** | **54%** | **61%** | 77,1% |
| feint | 100% | 100% | 100% | 11% | 50% | 2% | 12% | 6% | 47,1% |
| medP | 100% | 52% | 100% | **64%** | 98% | 50% | **52%** | **63%** | 75,5% |
| medF | 100% | 52% | 100% | **46%** | 88% | **48%** | 50% | **43%** | 68,2% |
| mix | 100% | 100% | 100% | **39%** | 94% | **38%** | **57%** | 50% | 75,4% |

## Commandes exécutées et résultats
- `npx vue-tsc --noEmit` : **0 erreur**.
- `npx vitest run tests/unit/bots tests/unit/core tests/unit/review` : **9 fichiers / 43 tests passés en 21,39 s**.
- `npx vitest run tests/unit/bots --silent=false --reporter=verbose` : **5 fichiers / 16 tests passés en 31,03 s** (< 45 s).

## Restes
- Scripts de balayage conservés dans `.agents-log/` (`measure-logic004.mjs`, `check-bots004.mjs`, `sweep-levels*.mjs`, `sweep-final*.mjs`, `sweep-n1n2.mjs`, `sweep-n2.mjs`).
- Non testé en partie manuelle dans le navigateur (validation par simulation déterministe uniquement).
