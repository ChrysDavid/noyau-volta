# JetBrains development workflow / Processus JetBrains

## Documented project evidence

- The project's dated [WEBSTORM-001 report](reports/WEBSTORM-001.md) records a full source inspection with WebStorm 2026.3.2 on 25 December 2026 using the checked-in inspection profile. The report lists 133 findings reviewed by type; no game defect was identified by that pass and no code correction was claimed.
- The repository contains the shared `.run/` configurations for development, unit tests, production build, production preview, browser tests and JavaScript debugging, and `.idea/inspectionProfiles/Project_Default.xml`.
- [AI workflow notes](AI_WORKFLOW.md) record independent development assistance and mention that the Junie review task JB-001 was launched. No completed Junie report or contribution is available; this document does not claim one.
- These files document the inspection and configuration work. They do not by themselves establish that a particular code edit was performed inside the IDE.

## Reproduce the inspection, run and debug

1. Open the cloned `noyau-volta` project in WebStorm with a compatible Node.js interpreter.
2. Run `npm ci` in the project terminal.
3. Choose a shared run configuration: **1 Jeu (dev)**, **2 Tests unitaires**, **3 Build**, **4 Jeu (production)** or **5 Tests navigateur**. For the production preview, build first. Browser tests need Playwright Chromium.
4. Debug the real game by launching the dev configuration, then **Debug du jeu** with a breakpoint in the `step` function of `src/game/core/index.ts`.
5. Inspect the source with the project inspection profile, or run the installed WebStorm CLI's inspect launcher (substitute the real installation path):

```text
<WEBSTORM_INSTALL>/bin/inspect <PROJECT_DIR> <PROJECT_DIR>/.idea/inspectionProfiles/Project_Default.xml <REPORT_OUTPUT_DIR> -d <PROJECT_DIR>/src -v1
```

On Windows, use `inspect.bat`. The local report-output path is not tracked.

## Future independent review (JB-001)

The planned scope was to independently audit `src/storage`, `src/pwa` and `src/audio` for real edge cases (damaged save data, daily expiry, storage quotas, cache readiness and activation during a match, and audio unlock/lifecycle). The intended workflow was to reproduce each issue with a failing test before changing source. This is an uncompleted review plan, not a statement of finished work.

---

**FR :** l'inspection WebStorm du 25 décembre est documentée dans le rapport WEBSTORM-001. Les configurations partagées permettent de relancer, déboguer et inspecter le projet. Aucun résultat Junie n'étant disponible, aucun travail terminé avec Junie n'est revendiqué.
