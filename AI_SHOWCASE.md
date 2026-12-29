# AI Showcase — Noyau Volta: from AI-assisted prototype to a playable booth game

**Entrant:** Chrys David Brou · **Category:** Event Mini Game · [Live game](https://noyau-volta.onrender.com) · [Project submission](https://devpost.com/software/noyau-volta)

## The challenge

I wanted to make a game that visitors could learn in a few seconds, enjoy on one shared screen, and replay without keeping the next person waiting. Noyau Volta is a two-button arcade duel inspired by a tale from Vonkoro, Côte d'Ivoire. A charged push creates a delayed echo that the opponent can parry. Both the WebGL 3D and Canvas 2D versions use the same deterministic game engine.

AI accelerated the implementation, but a working build and reproducible tests mattered more than an attractive prototype. WebStorm was the project-level inspection and reproducibility tool; coding and independent feedback also came from other AI assistants.

## How I used JetBrains WebStorm

On 25 December 2026, the project underwent a full `src` inspection using WebStorm 2026.3.2 and its checked-in inspection profile. The [dated inspection report](docs/reports/WEBSTORM-001.md) records **133 findings**, reviewed by category. The inspection highlighted type and reference warnings in development tooling, CSS names supplied at runtime by Vue, and maintainability suggestions such as read-only fields and duplicate expressions.

These findings were triaged rather than automatically fixed. The report identifies no visible game defect from that inspection and records no resulting code correction. This distinction was valuable: an inspection warning is a lead to investigate, not proof that a player-facing problem exists.

The project also contains a [shared inspection profile](.idea/inspectionProfiles/Project_Default.xml) and [run/debug configurations](.run/) for development, tests, build, preview, browser testing and JavaScript debugging. The [JetBrains workflow guide](docs/JETBRAINS.md) describes how to rerun the inspection and debug the game engine. They make the engineering checks reproducible instead of depending on one developer's local IDE settings.

## From AI proposals to verified improvements

The [AI development log](docs/AI_WORKFLOW.md) records Claude Code and Antigravity CLI assistance on the game contracts, engine, renderers, bots, tutorial, UI, PWA, audio and verification. Later, independent assistant reviews added a different perspective:

| Problem discovered | Change kept after verification | Evidence |
| --- | --- | --- |
| A first-time player did not understand the rules, and some game modes bypassed the hands-on tutorial. | Offer a real tutorial before the first match in every mode, then continue to the requested mode. Preserve explicit skip and existing progress. | [PR #1](https://github.com/ChrysDavid/noyau-volta/pull/1) · [Tutorial QA](docs/reports/TUTO-ONBOARDING.md) |
| Independent 2D play and design review exposed unclear parry cues, misleading score confirmation and booth usability issues. | Make cues consistent, separate leaderboard categories, prevent false saved-score confirmation, and protect operator controls without changing the game rules. | [PR #2](https://github.com/ChrysDavid/noyau-volta/pull/2) · [Booth QA](docs/reports/AUDIT-STAND-001.md) |
| A small landscape viewport clipped game-mode cards; an ambiguous round-end message confused a player. | Keep both cards within the viewport and make the round-end explanation neutral and explicit in both languages. | [PR #3](https://github.com/ChrysDavid/noyau-volta/pull/3) |
| Independent play reproduced a booth result that disappeared too soon and a portrait tutorial overlay that covered a control. | Start the signature timer when the result actually appears while preserving the abandoned-match timeout. Move only the conflicting portrait desktop text. | [PR #4](https://github.com/ChrysDavid/noyau-volta/pull/4) · [Timer regression test](tests/e2e/stand-delai.spec.ts) · [Portrait regression test](tests/e2e/tutoriel-portrait.spec.ts) |

The last improvement is a good example of the workflow. The result had been visible for only **8.617 seconds** in a reproduction on the deployed game: the inactivity clock carried time from the round into the score-signing screen. The fix established a separate result interval. On the corrected local build, a real-time regression scenario measured **20.298 seconds** of result visibility, followed by automatic return to the welcome screen. The portrait overlap went from about **2,910 px² to zero**. I kept these small corrections rather than changing the game's timing mechanics.

These figures are the documented test observations, not estimates of AI productivity.

## What the workflow delivered

The contest preparation branch passed TypeScript typechecking, the production build and 169 unit tests. [PR #5](https://github.com/ChrysDavid/noyau-volta/pull/5) added the MIT license and the English installation, testing and contest documentation. The QA records distinguish software WebGL testing, 2D browser play, simulated touch and offline-cache checks from physical-phone testing. See the [project methodology](docs/SUBMISSION.md) for the documented verification scope.

My approach was to use AI to propose, critique and test; use a real development environment and deterministic checks to scrutinize the work; and retain owner review at the pull-request boundary. The resulting public repository offers judges both the game and the means to reproduce its engineering checks.

**Tool attribution and limitations:** WebStorm's dated inspection and configuration evidence are documented above. The subsequent code fixes and browser observations are supported by their PRs and test records; I do not attribute them to WebStorm's AI features. A Junie review (JB-001) was launched, but no completed result is documented, and I claim no Junie or JetBrains Air contribution. No physical-phone performance, real event deployment, time saved or AI-generated success rate is claimed.
