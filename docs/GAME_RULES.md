# Règles du jeu

Unités et valeurs : `src/contracts/config.ts`. Joueur 0 à gauche, pousse vers +1 ; joueur 1 à droite, pousse vers -1. Atteindre ±1 donne la manche au pousseur.

## Match
- Premier à 2 manches. Manche de 25 s, compte à rebours court avant chaque manche.
- Fin du temps : l'avance territoriale gagne si |position| > tolérance. Sinon prolongation de 6 s : dépasser l'avance fixée gagne aussitôt ; à la fin des 6 s, l'avance gagne ; toujours égal = manche nulle, rejouée. Deux manches nulles d'affilée = match nul.
- `start()` remet tout à zéro et sert de rematch. Entre deux manches : noyau, écho, phases et compteurs remis à zéro, scores conservés.

## Charger
- Relâche avant 250 ms : poussée légère constante. De 250 à 1500 ms : la course monte de légère à pleine, vite au début puis plus lentement. De 1500 à 2500 ms : pleine poussée et demande d'écho. À 2500 ms : surcharge, étourdi 1 s, aucune poussée.
- Après une poussée : récupération de 220 ms. Une action reçue hors `idle` (sauf relâche/parade pendant la charge) est ignorée, jamais mise en file. Exception : une pression de charge encore maintenue démarre dès que le joueur redevient libre, quelle que soit la phase. La pression qui a causé une surcharge ne compte plus : il faut relâcher et rappuyer.

## Parer / feinter
- Parade : active 300 ms, puis récupération 500 ms. Elle n'agit que sur un écho qui se déclenche pendant la fenêtre et qui menace ce joueur ; elle ne bloque pas une poussée directe.
- Pendant une charge : si un écho menace le joueur, la commande pare aussitôt. Sinon elle montre une feinte de 300 ms, sans protection ni poussée. Dans les deux cas la charge est annulée. La moitié du temps de charge est gardée si on recharge dans les 1200 ms qui suivent.
- Rythme pour parer : trois temps, quand il reste 1000, 600 puis 200 ms à l'écho. Appuyer au troisième réussit.
- Parade ratée : « trop tôt » si l'écho arrive encore, « trop tard » si elle commence dans les 600 ms après l'impact, sinon « aucun écho ».

## Écho
- Un seul en attente. S'il en existe un, il est préservé et la nouvelle poussée est normale (`echo-refused`).
- Il se déclenche 1500 ms après la relâche, à 45 % de la course principale.
- Première parade réussie : renversé contre son créateur, nouveau délai de 900 ms. Le créateur peut parer à son tour : l'écho est dissipé.

## Équité
- Les deux joueurs sont traités sur le même pas, impulsions additionnées, sans ordre de priorité. Inverser les entrées des joueurs doit donner l'état miroir exact.
- Passivité : après 3 s sans charger, légère dérive vers le bord de ce joueur. Deux joueurs passifs : dérives annulées. Le chrono ne s'arrête jamais sauf pause.
