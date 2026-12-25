# Rapport LOGIC-003 — Équilibrage des stratégies, des bots et des neuf défis

## Fait
- `src/contracts/config.ts` : `echo.reversedRatio` relevé de `0.45` à `0.78` ; `challenges` réordonné à niveau/arène conservés (D5 `echo-master` N3 avant D6 `defensive` N3, D7 `defensive` N4 avant D8 `aggressive` N4, ordre `vonkoro` ×3, `bassam` ×3, `ebrie` ×3). Aucune nouvelle clé ; `parry.cueMs` et `lightTravel` inchangés.
- `src/game/bots/index.ts` : lecture publique retardée (200–300 ms) du rythme des charges longues répétées (`longParryRead`, `longCounterTempo`), correction de la détection de dissipation d'écho renversé, suivi local de la charge conservée après feinte, feintes désactivées aux N1–N2 et actives dès N3 (dont feinte-pour-parer sur charge courte), calibrage N1–N5 et des trois profils.
- `tests/unit/bots/` : suite découpée en parallèle (`sim-helpers.ts`, `strategy-matrix.test.ts`, `strategies.test.ts`, `human-vs-bots.test.ts`, `challenges.test.ts`, `bots.test.ts`).

## Mesures avant / après

### 1. Stratégie contre stratégie (80 matchs/paire, côtés alternés)
- **Avant (`reversedRatio = 0.45`)** : `longues sans parade` gagnait **100 %** contre `moyennes avec parade` (0 % contre `longues avec parade`).
- **Après (`reversedRatio = 0.78`)**, durée moyenne globale **44,4 s** (0 match inachevé) :

| Stratégie | spam30 | med700 | longNoP | longPar | feintTac | medPar | Moy. (adv) |
|---|---:|---:|---:|---:|---:|---:|---:|
| martèlement 30 ms | 50.0% | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% |
| moyennes ~700 ms | 100.0% | 50.0% | 0.0% | 0.0% | 0.0% | 50.0% | 30.0% |
| longues sans parade | 100.0% | 100.0% | 50.0% | **0.0%** | **0.0%** | **28.7%** | 45.8% |
| longues avec parade | 100.0% | 100.0% | 100.0% | 50.0% | 98.8% | 100.0% | 99.8% |
| feinte tactique | 100.0% | 100.0% | 100.0% | 1.2% | 50.0% | 50.0% | 70.3% |
| moyennes avec parade | 100.0% | 50.0% | 71.3% | 0.0% | 50.0% | 50.0% | 54.3% |

### 2. Bots (moyenne des 3 profils, 120 matchs/case, `defaultConfig`)
| Joueur simulé | Avant N1..N5 | Après N1 | N2 | N3 | N4 | N5 |
|---|---|---|---|---|---|---|
| martèlement 30 ms | 67.5 / 15.0 / 0.0 / 0.0 / 0.0 % | **55.0%** (35-70) | **24.2%** (10-40) | **0.0%** (<10) | **0.0%** (<5) | **0.0%** (<5) |
| longues sans parade | 100 / 100 / 40.0 / 16.7 / 2.5 % | **45.8%** (45-70) | **34.2%** (30-55) | **30.0%** (15-40) | **10.0%** (5-25) | **0.8%** (<15) |
| débutant qui varie | 97.5 / 50.8 % | **77.5%** (65-88) | **53.3%** (45-70) | - | - | - |
| humain moyen | 100 / 100 / 62.5 / 48.3 / 21.7 % | **96.7%** (80-97) | **84.2%** (70-88) | **71.7%** (50-72) | **48.3%** (35-55) | **26.7%** (20-40) |

- Feintes bots (contre humain moyen) : N1 = 0, N2 = 0, N3 = 346, N4 = 432, N5 = 496.
- Durées moyennes : 41 à 70 s (< 80 s), 0 match non terminé.
- Bot vs bot (400 matchs/paire) : L1 38–62 %, L3 39–61 %, L5 40–60 % ; L5 vs L1 = 100 %.
- Profils N4 : `aggressive` 1270 ms (35,0/min) < `defensive` 1328 ms (32,6/min) < `echo-master` 1364 ms (31,5/min).

### 3. Neuf défis (120 matchs chacun, `defaultConfig`)
| Défi | Avant (humain / longNoP) | Après (arène, profil, niveau) | Humain | Longues sans parade | Durée moy. |
|---|---|---|---:|---:|---:|
| D1 | 100.0% / 100.0% | vonkoro, aggressive, N1 | **90.8%** | **59.2%** (<=65) | 50 / 56 s |
| D2 | 100.0% / 100.0% | vonkoro, defensive, N1 | **92.5%** | 42.5% | 50 / 54 s |
| D3 | 100.0% / 100.0% | vonkoro, echo-master, N2 | **80.8%** | 29.2% | 57 / 56 s |
| D4 | 100.0% / 100.0% | bassam, aggressive, N2 | **79.2%** | 49.2% | 57 / 57 s |
| D5 | 60.8% / 7.5% | bassam, echo-master, N3 | **65.8%** | 23.3% | 65 / 57 s |
| D6 | 85.0% / 39.2% | bassam, defensive, N3 | **66.7%** | **15.0%** (<=25) | 68 / 59 s |
| D7 | 33.3% / 37.5% | ebrie, defensive, N4 | **55.8%** | **3.3%** (<=25) | 66 / 53 s |
| D8 | 38.3% / 1.7% | ebrie, aggressive, N4 | **48.3%** | **18.3%** (<=25) | 65 / 60 s |
| D9 | 33.3% / 0.8% | ebrie, echo-master, N5 | **35.0%** | **0.8%** (<=25) | 70 / 49 s |

## Cibles impossibles sans modifier `src/game/core` (propositions mesurées)
1. **« Aucune stratégie > 60 % en moyenne »** (`longues avec parade` reste à 99,8 %) : dans `src/game/core/index.ts`, la rampe linéaire `(250 ms → 0.04, 1500 ms → 0.42)` avec `recoveryMs = 220` donne un débit direct strictement croissant (`0.192/s` à 700 ms vs `0.244/s` à 1500 ms) **plus** l'écho (`+0.110/s`). Les 3 stratégies sans parade (50 % du plateau) perdent donc ~100 % face à `longues avec parade`.
   - *Proposition* : courbe de charge concave (ex. `t^0.65`, donnant ~`0.25` à 700 ms = `0.27/s` direct contre `0.244/s` direct à 1500 ms) pour que les charges moyennes battent les longues en poussée directe dès que leurs échos sont parés.
2. **« Feinter pour parer fait mieux que relâcher sa charge pour parer »** (`feinte tactique` fait **1,2 %** contre `longues avec parade`, et reste à 21 % même en testant `keepRatio = 1.0`, ou 47,5 % avec `feint.signalMs = 100` et `charge.recoveryMs = 260`) : `feint.signalMs` (300 ms, verrouillé dans `tests/unit/core/engine.test.ts`) est plus lent que `charge.recoveryMs` (220 ms), et renoncer à la poussée directe immédiate `P(t)` fait perdre davantage que les `keepRatio × t` ms économisés, d'autant qu'un écho renversé (900 ms) bloque un nouvel écho (`echo-refused`).
   - *Proposition* : autoriser l'enchaînement direct charge → parade via feinte courte (`<= 100 ms`) tout en allongeant la récupération d'une relâche anticipée (`>= 320 ms`), afin que feinter soit la voie la plus sûre pour parer tardivement tout en conservant sa charge.

## Commandes exécutées et résultats
- `npx vue-tsc --noEmit` : **0 erreur**
- `npx vitest run tests/unit/bots tests/unit/core tests/unit/review` : **9 fichiers / 41 tests passés en 40,81 s** (< 60 s).

## Restes
- Scripts de balayage temporaires conservés dans `.agents-log/` (`measure-baseline.mjs`, `sweep-*.mjs`, `test-*.mjs`, `verify-all.mjs`).
- Non testé en partie manuelle dans le navigateur (validation par simulation déterministe uniquement).
