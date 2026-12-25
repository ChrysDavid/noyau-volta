# REVIEW-001 : audit croisé moteur / entrées / session

Périmètre : `docs/GAME_RULES.md`, `src/contracts`, `src/game/core/index.ts`, `src/input/index.ts`, `src/app/session.ts`, tests core et input. Bots non audités. Aucun fichier source modifié.
Tests : `tests/unit/review/review.test.ts` (7 tests : 5 échouent = bugs prouvés, 2 passent = comportements vérifiés).

## Bilan
**Suite donnée par le chef :** n° 1 voulu, règle précisée ; n° 2 à 5 corrigés. Le test du n° 3 était décalé d’un pas, il a été recalé.

Aucun P0 ni P1. La charge maintenue (`held`) est cohérente avec les entrées sur tous les chemins vérifiés (pause, reprise, blur, rematch, surcharge, fin de manche, compte à rebours, clavier + tactile). Cinq écarts P2, tous prouvés par un test rouge.

## Bugs prouvés (test rouge)

| # | Gravité | Fichier:ligne | Scénario exact | Test | Correction proposée |
|---|---|---|---|---|---|
| 1 | P2 | `src/game/core/index.ts:271` et `:317` | P0 charge, surcharge (stun 1 s). Pendant le stun, il relâche puis rappuie et garde appuyé : `held` passe à vrai. À la fin du stun, la charge démarre seule. La règle liste comme seules exceptions le compte à rebours et la récupération ; hors `idle`, l'action est « ignorée, jamais mise en file ». Même mécanisme pendant `parrying` et `feinting`. **Lecture possible comme voulue** : le joueur a bien relâché puis rappuyé. À trancher par le chef. | `BUG-1` | Soit ne mémoriser `held` que si la phase est `idle`, `recovering` ou `countdown`. Soit amender `GAME_RULES.md` (« toute pression maintenue démarre dès que libre »). |
| 2 | P2 | `src/game/core/index.ts:290` (et sortie de `finishRound`) | Fin de manche (temps ou bord) pendant qu'un joueur charge : `round-over` dure 2,2 s et le joueur reste exposé en `charging` (puissance, `echoArmed`) ; en `match-over` c'est définitif. Les phases ne sont remises à zéro qu'à `beginRound`. Aucun événement `charge-cancel` non plus. L'audio est protégé (`phase === 'playing'`), mais un HUD ou un rendu lisant `players[].phase` affichera une jauge figée. | `BUG-2` | Dans `finishRound`, appeler `resetPlayerForRound` pour les deux joueurs (et vider `held` seulement si on ne veut pas de charge maintenue au tour suivant), ou émettre `charge-cancel`. |
| 3 | P2 | `src/game/core/index.ts:303` et `:492` | Un écho tire au pas T (étape 3). Au même pas T, l'autre joueur relâche une charge armée : `echoExistedAtStart` est vrai, donc `echo-refused` alors qu'aucun écho n'est plus en attente. Fenêtre d'un seul pas, symétrique, mais contraire à « s'il en existe un ». Peut aussi se lire comme une règle de priorité voulue. | `BUG-3` | Tester `echo !== null` après l'étape 3 (garder `echoExistedAtStart` uniquement pour le cas des demandes simultanées), ou documenter. |
| 4 | P2 | `src/input/index.ts:162` (avec `:143-153`) | Un joueur charge au clavier ; un champ de saisie (`INPUT`, `TEXTAREA`, `SELECT`, contenteditable) prend le focus (ex. champ alias) ; il relâche la touche. `chargeSource` est vidée à la ligne 148 puis le `return` ligne 162 supprime `chargeRelease`. Côté moteur `held` reste vrai : la charge continue jusqu'à la surcharge (2,5 s) et le joueur est étourdi. | `BUG-4` | Émettre `chargeRelease` (ou `chargeCancel`) avant le test `isTypingInField` dès que `matchedHeldPlayer !== null`. |
| 5 | P2 | `src/app/session.ts:76-77` et `src/game/core/index.ts:243-251` | Pause pendant une charge : `engine.pause()` repasse le joueur en `idle` sans événement ; la session n'émet que `paused`. Un rendu ou un son piloté par `charge-start` / `charge-cancel` ne reçoit jamais la fin de charge (l'audio actuel s'en sort grâce à `paused` et à `update(state)`). | `BUG-5` | Dans `session.pause()`, comparer l'état avant/après et émettre un `charge-cancel` par joueur dont la phase `charging` a disparu, ou faire retourner les événements par `engine.pause()`. |

## Vérifié sans défaut (tests verts ou lecture)
- Pause/reprise : `held` vidé, aucune charge fantôme à la reprise (`OK : après pause/reprise…`).
- Charge maintenue à travers `round-over` et compte à rebours (`OK : une charge maintenue pendant round-over…`).
- Symétrie : miroir exact déjà couvert par `engine.test.ts` (fuzz à graine) ; relecture de l'ordre des impulsions, de l'écho simultané et de la dérive : pas d'asymétrie.
- Cohérence événements/état sur 300 parties aléatoires de 4000 pas (push, charge-start, feint, overload, parry-start/miss, echo-scheduled) : aucun événement manquant ou en double, position toujours dans [-1, 1], phases dans leur durée. Script d'exploration jetable, non conservé.
- Entrées : perte de focus, `visibilitychange`, `pointercancel`/`lostpointercapture`, clavier + tactile sur le même joueur (une seule charge), `setHumans`, `reset()` : cohérents avec `held`.

## Supposé, non prouvé par test
- Un champ ou une règle de rendu non encore écrit (`src/render` absent) pourrait lire `players[].phase` en `round-over` (voir 2).
- Après `rematch()` pendant une pause, `engine.start()` remet `paused` à faux sans événement `resumed` ; à vérifier côté UI (overlay de pause).
- `echo-refused` est aussi émis pour les deux joueurs lors de demandes simultanées alors qu'aucun écho n'attendait (le nom de l'événement est trompeur pour le son/rendu) ; comportement symétrique et documenté en commentaire dans le code.
- Annuler une charge (feinte) réinitialise le compteur de passivité : un joueur peut éviter la dérive en feintant toutes les 3 s sans jamais pousser. Choix de conception probable, à confirmer.
