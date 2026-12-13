# MISSES: what did not work, what is simulated, what is unverified

Published on purpose. Every number in this repository comes from `npm run proof` or `npm run smoke`; these are the limits around them.

## What the data is

1. **Sessions are simulated.** The 4,000 sessions follow the Astronomy Shop's own load generator (`src/load-generator/locustfile.py` at the pinned commit): same tasks, weights, products, quantities and waits, with seed 20261211. Two stated deviations: a browser user's cart persists within a session, and screens follow the real frontend code. No real customer was involved.
2. **One injected bug.** `Math.floor` → `Math.ceil` in `CartItem.tsx` (one token). The 1,450 true victims are counted by replaying every cart view of every session with the original and the buggy expression, with no graph.
3. **The replay step is specific to this bug.** It re-runs the price expression before and after the fix. For another bug you need another replay rule (or you stop at the graph's candidates: 1,573 here, 92.2% precision, 100% recall).
4. **Win-back activity is simulated, and so is not evidence.** Each session has one visit, so "did they come back?" uses a fixed-seed model ([src/winback.js](src/winback.js)): 5% uninstall, 9% stop visiting, the same rates for every user. The win-back list therefore shows which affected people are gone, not that the bug made them leave. A real app sends its own (`cli/activity.mjs`: user id, seen since the fix, uninstalled); with that upload nothing is simulated. Teams can now upload their own sessions (`cli/sessions.mjs`); on those, the search finds people who opened a screen drawing the broken code on a bad build. Without a bug-specific replay rule it cannot tell which of them saw a wrong value, so the count is an upper bound, not the demo's exact 554/554.
5. **Baselines are from the original measured run** (log search, same-as-reporter, folder rule, no gate). The Forge app recomputes the ShakeFix numbers live; it shows the baseline numbers from that run.

## Where the gate is wrong or unhelpful

5. **Real-history backtest: 6 of 10 real human fixes are BLOCKED.** Most real fixes reach beyond the screen the user saw (shared providers, API routes, styles of other components). The gate is strict on purpose: it sends those to a person. It does not mean those fixes were bad.
6. **The gate judges scope, not correctness.** P08 and P09 are ALLOWED (in scope) but do not fix the bug; their regression test fails, so they do not ship. The test is the correctness referee, not the graph.
7. **One agent run each (8 Dec).** Agent alone → HOLD (no test, unrequested change); agent with the gate → ALLOW. A demonstration, not a statistic.
8. **The code graph is built once per release** with the TypeScript compiler, outside Forge, and shipped as JSON. ShakeFix reads it; it does not build it from your repository yet.

## Forge-specific (deployed and checked on a real site, 10 Dec)

9. **Bundle size.** Relate's WASM engine ships inside the function as base64 (~9.5 MB) plus 3 MB of sessions. Forge accepted the deploy and runs it (verified 10 Dec). Cold start: scope 2.7 s first call, ~0.2 s warm.
10. **Victim hunt time.** About 9 s locally and **19.3 s of graph work on Forge** (measured 10 Dec on spacenos-cto.atlassian.net), too long for one 25 s call. It runs in chunks of 1,000 sessions with saved progress. Forge's async queue was tried first: every push returned 400 Bad Request with no reason, so it was dropped.
11. **`app.rovo` metadata.** Required for `rovo:mcp` apps from 5 Jan 2027. The field's schema was not published where we looked; `forge lint` will say.
12. **Rovo agent verified on the site (10 Dec)**: it calls get-fix-scope and answers with the real table. **External MCP verified (10 Dec)**: Claude Code → get-fix-scope → fix → check-patch → ALLOW (evidence/mcp-run-10dec). That run produced no HOLD or BLOCK through MCP: the agent stayed in scope.
13. **No Teamwork Graph integration.** "Who to call" reads owners from ShakeFix settings (path prefix → person), not from Teamwork Graph. The 3 support requests that "already wrote in" (KAN-3..5) are simulated and labelled so.
15. **Bitbucket merge check: live on PR #1 in workspace `spacenos-cto` (12 Dec): BLOCK with the drive-by edit, ALLOW after it was removed ([evidence](evidence/bitbucket-pr-12dec/README.md)). On the free plan it only warns.** Bitbucket marks a custom check "recommended" unless the workspace has Premium; only then can a BLOCK stop the merge. The demo repo is private, so the screenshots are the record.
14. **Verified on a real site (10 Dec):** web trigger → KAN-1, fix scope, gate P01 → ALLOW, 1,450 silent victims (1,573 candidates, 123 dropped), notice task KAN-2, verdict comment, Rovo agent.

16. **Not in the Runs on Atlassian program:** `forge eligibility` (2.9.0) flags only the web trigger (shake intake) as able to egress data. The panel says "No outbound calls, no LLM calls", not "Runs on Atlassian".

## Will not do

- No Forge LLM calls, no paid APIs.
- No code writes, no merges: the gate only decides.
- No customer messages: notices are drafted into a Jira task for a person.
17. **Bug 2 first produced an empty fix scope (12 Dec), and the graph was right.** We first injected bug 2 into `CheckoutItem.tsx`, but in Astronomy Shop 3.1.0 no screen renders that component: the order page draws its own lines. ShakeFix found no render path, so every fix was BLOCKed. We moved the bug to the order page itself (`pages/cart/checkout/[orderId]/index.tsx`). Lesson: a bug planted in dead code has no victims, and the graph says so.
18. **Teamwork Graph answers depend on what the site has in it (12 Dec).** On our demo site there is no Atlassian Team and Bitbucket is not linked to Jira, so "team", "backups" and "fix pull requests" come back empty; workload and linked work do come back. ShakeFix says "No Atlassian team found" and "none linked yet" instead of hiding the section. Later the same day we created the team "Storefront Web" and linked Bitbucket to Jira; KAN-1 then showed the team and the open fix PR from Teamwork Graph. Backups stay empty because the team has one member. TWG is a Preview API, reads only as the signed-in user, and reports some failures as HTTP 200 with errors; those show as a "partial data" note (smoke checks 22–23).
19. **Found while filming the demo (12 Dec): a HOLD patch started a victim hunt on the shared ProductPrice component, which overflowed Forge storage.** Fixed: only an ALLOW starts the hunt on its own (a HOLD waits for a person), and a hunt that reaches more than 1,600 sessions (the most one Forge storage key holds) stops with "Too broad … narrow the fix" instead of failing (smoke checks 8–9). The "Who would you tell?" bar chart rendered no bars in Jira; it is now a plain comparison table.
20. **The scanner first read Foo Medical's `src/pages/` folder as Next.js routes (12 Dec).** Foo Medical is a React Router app; a folder named pages is not a router. Fixed: Next.js file routing applies only when the app depends on `next`; otherwise the scanner reads `<Route path element>` trees (nested routes join, parent routes wrap their children). It now finds Foo Medical's 31 real screens.
21. **The patient-portal bug is ours, and the patients are simulated.** Foo Medical shows doses through Medplum's own table, so we added a small `DoseText` component to its medication list with the rounding bug, the way a team might ship a "tidy the number" change. The 3,000 patient sessions and their medication lists are made up (seeded); the drugs and strengths are real. Silent victims on a team's own app still need session data from that app (a shake snippet); scope and the gate work from the uploaded code map alone.

22. **Backtest on 24 real merged AI-agent PRs (13 Dec): the gate is too strict for real agent fixes.** 12 GitHub Copilot coding-agent and 12 Cursor background-agent PRs that fixed UI bugs in one public Next.js app (Official-MoonDao/MoonDAO), each gated at file level against a graph of its base commit, with screen and component labelled by hand first ([results/agent-backtest.md](results/agent-backtest.md), `node scripts/agent-backtest.mjs`). ALLOW 3 · HOLD 1 · BLOCK 20. The 2 PRs that later needed a correction were both held or blocked, and none of the 3 allowed ones did; but 19 of the 22 PRs that turned out fine were held or blocked too. Most real fixes put their logic in hooks, `lib/` and API routes, which are never on the render path, and the scanner does not follow `next/dynamic` imports. Read it as "ShakeFix sends most real agent fixes to a person", not as a precision number. One repo, file level, 2 positive outcomes.
23. **Found by that backtest: a shake on a screen the graph does not know gated as ALLOW with no rows** (file-list gate only). Fixed 13 Dec: such a shake is now refused with "No screen … in the code graph".

