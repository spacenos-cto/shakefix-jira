# CLAIMS: one link per number

Rerun everything: `npm install`, then `npm run proof` (writes PROOF.md + results/proof.json) and `npm run smoke`.

| # | Claim | Where to check | How it is measured |
|---|---|---|---|
| 1 | 1,450 silent victims found, 0 missed, 0 false alarms | [PROOF.md §4](PROOF.md) · `results/proof.json` → `victims` | Graph candidates (1,573) confirmed by replaying the fix; true count from replaying every cart view with no graph |
| 2 | Log search: 2,255 flagged, 805 false alarms | PROOF.md §4 (baseline row) | Original ShakeFix + Relate run: every session that called `GET /api/cart` while the bad build was live |
| 3 | Same screen + product as the reporter: 25.5% recall | PROOF.md §4 (baseline row) | Original run |
| 4 | Gate matches hand labels 12/12 | PROOF.md §2 · labels in the original `fixtures/candidates.mjs`, copied as `data-src/demo.json` → `patches[].expect` | Labels written before the gate ran |
| 5 | No gate ships 4 harmful patches (P03, P06, P07, P12); ShakeFix ships 0 | PROOF.md §2 | "Ships" = ALLOW + regression test passes; harm measured by replaying the patched code |
| 6 | Agent alone → HOLD, agent + gate → ALLOW | PROOF.md §3b · [evidence/agent-run-8dec](evidence/agent-run-8dec/AGENT_RUN.md) | Two real Claude coding-agent runs on the same ticket, 8 Dec 2026; diffs gated by this app's code |
| 7 | 10 real human fixes: ALLOW 3 · HOLD 1 · BLOCK 6 | PROOF.md §3 | Files from the shop's real git history; screen labelled by hand from each commit subject |
| 8 | Same answers as the original Relate run | PROOF.md checks "identical to the original Relate run" | Scope, 12 verdicts, backtest, 1,573 candidates |
| 9 | The Forge handlers work end to end (intake → panel → gate → chunked hunt → notice task → Rovo/MCP tools) | `npm run smoke` (30 checks) · [test/smoke.js](test/smoke.js); also run on spacenos-cto.atlassian.net on 10 Dec (KAN-1, KAN-2) | Real handlers, in-memory Jira/KVS |
| 10 | Panel and tools act with the caller's Jira permissions | smoke check 17 | Only the web trigger uses the app identity |
| 11 | Victim list fits Forge storage (~135 KB) | smoke check 7 | Packed rows, fake KVS enforces 240 KiB |
| 12 | Scope + gate in ~150–350 ms locally (0.2 s warm / 2.7 s cold on Forge); victim hunt 19.3 s of graph work on Forge, in chunks | PROOF.md (ms columns), the panel's victims tab | MISSES.md 9–10 |
| 14 | A real coding agent asks Jira for permission through MCP and gets ALLOW | [evidence/mcp-run-10dec/MCP_RUN.md](evidence/mcp-run-10dec/MCP_RUN.md) · `agent-stream.jsonl` | Claude Code 2.1.278, headless, 10 Dec, KAN-1 on spacenos-cto |
| 13 | Chunked hunt = full hunt | PROOF.md check "Chunked hunt" | 4 × 1,000 sessions → the same 1,450 sessions |
| 15 | The same gate runs on a real Bitbucket pull request: BLOCK with a drive-by edit, ALLOW without it | [evidence/bitbucket-pr-12dec/README.md](evidence/bitbucket-pr-12dec/README.md) (screenshots, diffs, app log) | Free plan: the check warns, it cannot stop the merge (MISSES 15) |
| 16 | A second bug on a second screen (order confirmation drops the cents, still live): 290 of 290 silent victims, gate 3/3 on its own patches | PROOF.md §5 (true count computed without the graph); live on KAN-6, 12 Dec | One injected bug per screen; sessions simulated |
| 17 | The judge install link works on a brand-new site with no setup | [evidence/fresh-site-12dec/README.md](evidence/fresh-site-12dec/README.md) | Tested by us, not by a judge |
| 18 | "Who to call" reads Teamwork Graph from inside the Forge app: owner team, workload, the bug's linked work and its fix pull request, live on KAN-1 | Who to call tab on KAN-1 (dev, 12 Dec); `src/twg.js`; smoke checks 22–23 | Live: team "Storefront Web", 6 open items, KAN-2, Bitbucket PR "KAN-1: fix cart line rounding" (OPEN). Backups empty: one-person team |
| 19 | Works on a team's own repo: the CI uploader builds the code map from any Next.js / React Router TypeScript app | `cli/scan.mjs`, `cli/upload.mjs`, `cli/action.yml`; smoke check 27; parity 19/19 vs the hand-built shop map (`node scripts/parity.mjs ../demo-shop`) | Next.js and React Router apps only; JavaScript without types is untested |
| 20 | A second real app, a patient portal: 554 of 554 patients who saw a wrong dose found, gate 3/3 | PROOF.md §6 (true count computed without the graph); smoke check 28 | One injected bug; 3,000 simulated patient sessions; real drugs at real strengths |
| 21 | A triage page inside Jira ranks every reported bug worst first (patient dose above shop price) and a dashboard gadget shows who still needs telling; judges load the 3 demo bugs in one click | ShakeFix Triage project page; `src/triage.js`; smoke check 29 | Ranking is a fixed rule, not AI; counts come from the stored gate and victim results |
| 22 | The triage page draws each bug's blast radius map from the code graph (screen → render path → shared files and the other screens they draw; off-path edits in red) | Map button on ShakeFix Triage; `src/map.js`, `src/map-ui/main.js`; smoke check 29 | KAN-9 (shop): ProductPrice HOLD + 3 other screens; KAN-7 (portal): 2-file path |
| 23 | ShakeFix lists the silent victims who have not come back since the fix (and who uninstalled) and drafts a 'we fixed it' message; one Jira task, never a duplicate | Silent victims → Win them back; `src/winback.js`; smoke check 30 | Demo return activity is SIMULATED at equal rates for all users (5% uninstall, 9% stop): it names who to invite back, not why they left. Real activity: `cli/activity.mjs` upload (smoke check 30) |
| 24 | 'Ask ShakeFix' opens Rovo chat with the ShakeFix agent and the question for the bug's next step | Issue panel header; triage rows; `src/frontend/ask.js` (Forge bridge `rovo.open`) | Shown only when Rovo is enabled on the site. A verdict the agent (Rovo or MCP) saved is labelled 'checked by an agent'; the agent is told never to invent a diff |
