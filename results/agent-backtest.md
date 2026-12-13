# Backtest: ShakeFix's gate on real merged PRs written by AI coding agents

Run it: `node scripts/agent-backtest.mjs`. The cases are in `data-src/agent-prs.json`. The code graphs (one per PR base commit) are in `data-src/agent-graphs/moondao.json`.

## What was tested

- **24 merged PRs** that fix a user-visible UI bug in one public Next.js app, [Official-MoonDao/MoonDAO](https://github.com/Official-MoonDao/MoonDAO) (`ui/`, pages router, TypeScript). Its LICENSE.md is permissive MIT-style text and says the project uses MIT, GPLv3 and other open-source licences.
  - 12 were written by the GitHub Copilot coding agent (Feb to Apr 2026).
  - 12 were written by the Cursor background agent (Jun to Dec 2026).
- **Labels came first.** For each PR, the screen route and the component file where a user saw the bug were labelled by hand from the PR and issue text, before the gate ran.
  - One label was corrected: #1413 said `/marketplace/[id]`, but that route did not exist at the base commit. The first run returned no file rows for it, so no verdict was read. It is now `/marketplace`.
- **The gate ran on the real merged file list,** against a code graph built with `cli/scan.mjs` at that PR's base commit. This is file level only.
- **Skipped:** 3 UI-related PRs had no honest screen or component to label (#1646, #1658, #1907). Many other agent PRs were not UI bug fixes.

## Results

| | PRs |
|---|---|
| ALLOW | 3 |
| HOLD | 1 |
| BLOCK | 20 |

Across 76 files: 21 ALLOW, 4 HOLD, 51 BLOCK.

The real outcome was checked three ways: a revert, a regression fix touching the same files within 30 days, or a reviewer asking to undo an unrelated change. **2 of 24 PRs needed a correction:**

- [#1132](https://github.com/Official-MoonDao/MoonDAO/pull/1132): Network page pagination. 28 days later, human PR [#1171](https://github.com/Official-MoonDao/MoonDAO/pull/1171) replaced its approach, because the client-side pagination "capped at ~3 pages".
- [#1136](https://github.com/Official-MoonDao/MoonDAO/pull/1136): the agent changed `ui/yarn.lock` and a reviewer asked it to undo that.

The key comparison:

- **PRs that needed a correction:** the gate held or blocked both of them (2 of 2).
- **PRs the gate allowed:** 0 of the 3 needed a correction.
- **PRs that were fine afterwards:** the gate held or blocked 19 of 22. **These are false alarms,** and they are the main result.
- **Agent drafts that touched files it later undid** (#1132, #1134, #1136, all `yarn.lock` or `package.json`): the gate blocked all 3 drafts.

## Why it blocks so much (honest reading)

1. **Logic files are always out of scope.** 46 of the 51 blocked files were "not on the path from the screen". At file level, the scope covers only files on the render path. Hooks, `lib/` helpers, API routes and test-registry JSON are never in it, so any fix that puts its logic in `lib/` gets blocked. Most real agent fixes do exactly that.
2. **The scanner misses some components.** In 4 PRs (#1121, #1136, #1220, #1583), the component the user saw was not on the path at all.
   - For #1121 and #1220 the cause is known: `Layout.tsx` loads ProjectBanner and CookieBanner through `next/dynamic`, and the scanner does not follow `dynamic(() => import(...))`.
   - For #1136 and #1583 the cause was not checked.
3. **Editing existing tests counts as a guard-test edit.** 5 blocked files were updates to existing tests that guard the screen. That is by design, but it is noisy here.
4. **Small sample.** 2 positive outcomes in 24 PRs means "2 of 2 caught" says almost nothing. The gate blocks 83% of all PRs, so it would catch most bad PRs by chance.

## Limits

- One repo, one team.
- File level only: no diff, no symbols.
- Labels were written by one person.
- Outcomes come from git history and PR comments only; production incidents are not visible.
- The 30-day window is cut short for PRs merged after 13 Nov 2026.
- #1220 (a reviewer asked to restore the original colours) was judged in scope, so it is not counted as a correction.
