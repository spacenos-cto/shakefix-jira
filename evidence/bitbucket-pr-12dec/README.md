# Live Bitbucket merge check, 12 Dec 2026

Workspace `spacenos-cto`, repo `demo-shop` (OpenTelemetry Astronomy Shop 3.1.0 frontend with the injected KAN-1 cart bug), pull request #1 "KAN-1: fix cart line rounding". The repo is private; these screenshots, the diffs and the app log lines are the record.

| Push | What the PR changed | ShakeFix scope gate on the PR | File |
|---|---|---|---|
| 1 (+ an empty commit to re-run) | the fix in `CartItem.tsx`, a new Cypress regression test, and a drive-by edit to `CurrencySwitcher.tsx` | **Did not pass: BLOCK.** `CurrencySwitcher.tsx` is not on the path from the screen the user saw (path cart page → Layout → Header → CurrencySwitcher) | [1-block.jpg](1-block.jpg), [push1-block.diff](push1-block.diff) |
| 2 | the drive-by edit removed | **Passed: ALLOW.** Every change is on the path, plus a new regression test | [2-allow.jpg](2-allow.jpg), [push3-allow.diff](push3-allow.diff) |

App log (`forge logs`, development):

```
2026-12-12T03:45:39Z  PR 1 KAN-1: BLOCK in 2634 ms   (cold start)
2026-12-12T03:46:06Z  PR 1 KAN-1: BLOCK in 865 ms
```

The same diffs give the same verdicts offline (`shakefix-bitbucket/test/check.mjs` uses the same gate code).

**Limit:** on Bitbucket's free plan the check is "recommended": it shows Passed or Did not pass on the PR but cannot stop the merge. Making it required (so BLOCK stops the merge) needs Bitbucket Premium. Nothing in the app changes; it is one tick box.
