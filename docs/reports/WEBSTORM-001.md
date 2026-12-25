# WEBSTORM-001 : inspection du code avec WebStorm

25 décembre 2026, WebStorm 2026.3.2, inspection complète du dossier src lancée par la commande de docs/JETBRAINS.md, avec le profil du projet.

Résultat : 133 remarques, lues par type. Aucune ne signale un défaut visible dans le jeu, aucune correction faite.

- Références non résolues, types incompatibles : uniquement dans des scripts d'outillage (src/ui/dev, src/render2d/dev, src/art), pas dans le jeu livré.
- Variables et classes de style « non résolues » ou « jamais utilisées » : posées par Vue au moment de l'affichage, donc fausses alertes.
- Le reste concerne le style : champs qui pourraient être en lecture seule, écritures simplifiables, code répété, orthographe.

| Inspection | Remarques |
|---|---|
| TypeScriptFieldCanBeMadeReadonly | 18 |
| CssUnresolvedCustomProperty | 17 |
| JSUnresolvedReference | 15 |
| CssUnusedSymbol | 14 |
| DuplicatedCode | 12 |
| JSCheckFunctionSignatures | 9 |
| GrazieStyle | 8 |
| PointlessArithmeticExpressionJS | 8 |
| CssNonIntegerLengthInPixels | 7 |
| GrazieInspection | 4 |
| HtmlUnknownAttribute | 4 |
| PointlessBooleanExpressionJS | 3 |
| Annotator | 2 |
| JSNonASCIINames | 2 |
| JSVoidFunctionReturnValueUsed | 2 |
| ES6RedundantAwait | 1 |
| JSIncompatibleTypesComparison | 1 |
| JSUnusedGlobalSymbols | 1 |
| JSValidateTypes | 1 |
| NpmUsedModulesInstalled | 1 |
| TrivialIfJS | 1 |
| TypeScriptAbstractClassConstructorCanBeMadeProtected | 1 |
| UnnecessaryLocalVariableJS | 1 |
