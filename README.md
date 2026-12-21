# ShakeFix for Jira

**Before an AI fix merges, ShakeFix checks it only touches the broken screen, and lists the customers who silently hit the bug.**

Tested on two real open-source apps with three injected bugs:

- **A patient portal** ([medplum/foomedical](https://github.com/medplum/foomedical), Apache-2.0): the medication list rounds the dose, so warfarin 2.5 mg shows as "3 mg" and levothyroxine 0.125 mg as "0 mg". **554 of 554** patients who saw a wrong dose found.
- **A shop** (OpenTelemetry Astronomy Shop): a cart line rounded up (**1,450 of 1,450**) and an order confirmation that drops the cents (**290 of 290**).

0 missed and 0 false alarms in every case; patients and sessions are simulated, the code is real.

**Use it on your own app:** Settings ⚙ → Apps → ShakeFix settings → *Connect your repo*. One CI step scans your Next.js or React TypeScript app and uploads its code map (no source code leaves your CI). See [cli/](cli/).

A Forge app for Jira: an issue panel, a Rovo agent, and a `rovo:mcp` server that coding agents call before they push. Every verdict is a Cypher query on a code graph (Relate, running inside the Forge function). The AI proposes, the graph decides, a person approves anything on HOLD.

Category: **Apps for Software Teams** · Bonus: **Best app with Atlassian MCP** (main), also entered for Best Agents, Best apps with Teamwork Graph integration and Best Marketplace published app

```powershell
npm install
```

```powershell
npm run proof
```

(32 checks across both apps and all 3 bugs, ~30 s, no Atlassian login → [PROOF.md](PROOF.md)) · `npm run smoke` drives the real Forge handlers against an in-memory Jira (65 checks) · [DEPLOY.md](DEPLOY.md) installs it on your site.

---

## The problem (Potential Impact)

It started with a friend. Margaret, 78, lives in the US. Her patient portal showed her blood thinner, warfarin, at **3 mg**; her doctor had prescribed **2.5 mg**. She caught it. Most people would not. ShakeFix rebuilds her bug on a real open-source patient portal (Foo Medical), and the same engine runs on a shop: a shopper sees a cart line of **$350.95** for a $349.95 telescope, shakes their phone, types one line, and a Jira bug appears with the screen, the component they pointed at and the build.

Two things go wrong next, on every team:

1. **The fix.** An AI coding agent "fixes" it. Asked to make prices right "everywhere", it edits the shared price formatter, the regression test passes, and the product page, the home page and the order page now show wrong prices for 7 of 10 products. In our measured run, **4 of 12 plausible patches pass their test and would ship harm** with no gate.
2. **The silence.** That shopper was one of **1,451** who saw a wrong cart line while the bad build was live. 1,450 never said a word. Today a team can tell only the one who complained. Log search flags everyone who touched the cart API: **805 false alarms**. Matching "same screen, same product as the reporter" misses **74%**.

Who it is for: software teams shipping a customer-facing web app (Next.js or React Router with TypeScript today), whose bugs come in through Jira (or Jira Service Management) and are increasingly fixed by AI agents.

## What it does (Design)

Open any bug that carries a shake → **ShakeFix** panel. Three jobs, five tabs:

| Tab | What you see |
|---|---|
| **Fix it safely** (1/2): What a fix may touch | Shop demo (cart bug): the 7 files on the render path from `/cart` to `CartItem`, which other screens draw each one (→ ALLOW or HOLD if edited), the 2 guard tests a fix may not touch. |
| **Fix it safely** (2/2): Check this patch | Below the verdict: **review weight = people hurt** (2 different people sign off when the bug was critical or hurt 100+; otherwise 1). Paste a `git diff` or pick a labelled sample patch (12 cart, 3 order page, 4 patient portal) → **ALLOW / HOLD / BLOCK**, per file and function, with the reason and the path that explains a BLOCK. One click posts it as a comment. |
| **Who it hurt** | Patient-portal demo: **Before → after the fix** (554 hurt → 0 after build b3; after the fix, 191 patients were shown the right dose). Shop demo (cart bug): Once a fix is gated, the hunt follows the fixed function through every screen that draws it to every session on the bad build, then replays the fix on exactly what each saw: **1,450 found**. The **impact window** (first bad build → fix) and a **ruled out, and why** table account for all 4,000 sessions. It finds support requests that already mention a victim ("3 of 1,450 already wrote in"), and offers **I checked this: record the evidence** (a comment naming the person who confirmed) and **Create a task to tell 1,450 customers**. |
| **Case file** | One shared record for every agent and person on the bug, in four tabs (Decisions · Claims · Questions · Conflicts). ShakeFix records its facts (scope, each gate verdict, the victim count) and refutes claims that contradict them; each decision shows whether it **still stands** and why not; **since you last looked** lists what changed for you; conflicts settle in one click; under *More*: search, what other bugs said about the same file, a replay slider over a drawn graph, the Cypher behind each answer, and the tamper check (hash chain, Ed25519). Offline copy for agents: [cli/README.md](cli/README.md). Same record over MCP and the Rovo agent (`read-case-file`, `record-to-case-file`). |
| **Who to call** | The owner of each file and of each other screen (ShakeFix settings), plus from **Teamwork Graph**: their team, backups, current open work, and the bug's linked work and fix pull requests. |
| **Proof** | The measured numbers, how to rerun them, the risk radar, and the "No outbound calls, no LLM calls" note. |
| **The clock** (header tile + Who it hurt) | The cost of waiting, in people: victims found ÷ hours the bad build was live. Cart: **54.7 customers an hour**; patient portal: **20.9 patients an hour**; the still-live order-page bug: **38.5 an hour, +925 a day, +6,475 a week**, and "+N by the end of Sprint 9" when the issue sits in a sprint or has a due date (read from the issue's own fields, no extra scope). |
| **Exposure** (Fix it safely, the posted comment, the MCP answer) | Who sees what a patch changes: distinct users a day on every screen that draws a changed file, next to the one screen the report came from. P01 (cart line only): **1,737 a day on 1 screen**. P03 (also edits the shared price component): **2,001 a day on 4 screens**, three of them nobody asked about. |
| **Backtest** (Fix it safely) | Each patch against the people the bug already hurt: does it change the code that showed them the wrong value, and how many other people opened the screens it *also* changes while the bug was live. R01 on the dose bug: **reaches all 554**; a patch to the page instead of `DoseText`: **reaches 0 of 554**. |
| **Harm receipt** (Who it hurt) | One public page per bug a team can send to a customer, a regulator or its status page: how long it was live, how many people it reached, what fixed it, how many signed it off, who was told and read back. Counts only (no user ids or names), signed with the site's Ed25519 key; the page checks its own signature in the browser, `node cli/receipt.mjs <url>` checks it offline. A person publishes and can withdraw it. |
| **Apps → ShakeFix settings** | Jira admin page: code owners by path prefix (for "who to call"). |
| **ShakeFix Triage → Your Jira, last 90 days** | First-run scan: every recent issue ShakeFix can place on a screen (a ShakeFix report, or a page path written in the issue), and the distinct people who opened that screen while the bug was live and never reported it. With the 3 demo bugs: **3,212 people** (simulated sessions, labelled). An upper bound at the screen level; gating a fix narrows it. Teams upload their own sessions straight from **PostHog, OpenTelemetry (OTLP/JSON) or Sentry** exports: `node cli/sessions.mjs --from posthog --file events.json`. |
| **Crash counts from Sentry** (Who it hurt, and any issue without a shake) | For a crash, Sentry already counted who hit it, so ShakeFix shows that count instead of searching again: `node cli/sessions.mjs --from sentry --file issues.json` sends Sentry's own `userCount` per crash (or, from error events, the distinct users counted on your machine; user ids never leave it). A Jira issue that names the Sentry issue (its link or short id, as Sentry's Jira integration writes) shows "Sentry: 377 people hit this crash"; a shake on the same screen and build shows matching crashes. Smoke check 62. |
| **ShakeFix Triage → Bugs nobody filed** | On a team's own sessions: screens where far more visits stop right after a release (a rise of 10+ points, 50+ sessions on each release, z ≥ 3) and no issue is about that screen, with **Open a bug for it**. On the demo apps nothing is planted, so it honestly reports "No unexplained drop-off: 20 screen-and-release pairs checked". |

Bugs arrive by **web trigger**: the app's "shake to report" SDK posts the shake JSON and a Bug is created with the shake attached (`npm run shake` stands in for the phone). Judges without a phone click **Attach demo bug** on any issue, or **Load the 3 demo bugs** on ShakeFix Triage.

In **Rovo chat**, the **ShakeFix** agent answers "What may a fix for SHOP-1 touch?", "Check this patch", "Who else hit this bug?", always repeating the verdict the action returned, never inventing one.

## How it is built (Technological Implementation)

| Forge module | Used for |
|---|---|
| `jira:issuePanel` (UI Kit, native render) | The five-tab panel (`src/frontend/index.jsx`) |
| `function` + `@forge/resolver` | Panel backend (`src/index.js`) |
| `action` ×6 | `get-fix-scope`, `check-patch`, `find-silent-victims`, `draft-customer-notice`, `read-case-file`, `record-to-case-file` |
| `rovo:agent` | The ShakeFix agent (prompt in `resources/agent/prompt.txt`): explains, never decides; drafts customer notices for a person to review (`draft-customer-notice`) |
| `jira:adminPage` | ShakeFix settings: code owners |
| `jira:projectPage` | ShakeFix Triage |
| `jira:globalPage` | ShakeFix Autopilot |
| `jira:dashboardGadget` | ShakeFix: who still needs telling |
| `scheduledTrigger` | Weekly release-risk report and the weekly personal data report |
| **Second app: `bitbucket:mergeCheck`** ([bitbucket/](bitbucket/)) | The same gate on every Bitbucket pull request: ALLOW passes, HOLD/BLOCK fail with the reason and the code path (16 offline tests; live on a real PR: BLOCK, then ALLOW, [evidence](evidence/bitbucket-pr-12dec/README.md)). Separate app because one Forge app cannot span a Jira site and a Bitbucket workspace. |
| `rovo:mcp` | Five of the same actions as MCP tools for Claude Code, Cursor and other coding agents (all but the notice draft) |
| Resumable resolver calls + `@forge/kvs` | The silent-victim hunt runs in chunks of 1,000 sessions, each well inside Forge's 25 s call limit; progress is saved, and the panel, the agent and MCP can all resume it (measured on Forge: 19.3 s of graph work over a few calls) |
| `webtrigger` | Shake intake: a phone report becomes a Jira bug |
| `@forge/kvs` | Last gate and victim list per issue |
| Jira REST (`asUser`) | Issue properties (the shake), comments, linked notice task; the panel and the tools act with the caller's permissions |

**The engine.** [Relate](https://github.com/relatedb/relate) (embedded openCypher graph engine, Apache-2.0) is compiled to WebAssembly and shipped inside the function. Per issue, ShakeFix opens a throwaway graph of the app's code (screens → files → components → functions → tests, built once per release with the TypeScript compiler), runs the named Cypher statements in [`data-src/shakefix.cypher`](data-src/shakefix.cypher), and closes it. Scope about 0.25–0.35 s, each gate check about 50–150 ms (local, run to run). The victim hunt loads the session layer (4,000 sessions, 41,611 steps) and joins code to runtime in **one** Cypher statement.

**Not a demo path.** Any unified diff can be gated, any issue can carry a shake, and the tools work from Rovo chat, Rovo Studio agents or an external MCP client. `npm run proof` runs the exact service code the app runs.

## What is new (Innovation)

1. **Silent victims from a single report.** Bug tools count reports. ShakeFix uses the *fix* to find everyone the bug hurt: the function the patch changes → every screen that draws it → every session on the build that carried it → confirmed by replaying the fix. We found no other tool that closes this loop inside Jira.
2. **A scope gate keyed to what the user saw.** Not "which files are linked", but "which files are on the render path from the screen the user saw to the thing they pointed at". It lets an AI agent fix fast and still keeps it inside the lines.
3. **Agents ask Jira for permission.** Through `rovo:mcp`, a coding agent calls `get-fix-scope` before editing and `check-patch` before finishing. Jira becomes the referee for AI-written code.
4. **The clock: priority as a rate, not a label.** Because ShakeFix counts the people a bug hurt and knows how long the bad build was live, it can say what waiting costs: "38.5 customers an hour are still seeing this bug; a week's wait is 6,475 more", plus how many more by the end of the issue's sprint. Triage ranks live bugs by that rate. The same traffic, pointed at a patch, says how many people a day see the screens it changes. Both are counted from sessions; nothing is estimated by a model, and the hold-out test is published.
5. **A harm receipt anyone can verify.** Incidents get status pages; the people a bug hurt get nothing they can check. ShakeFix publishes one signed page per bug with the count, the fix and the read-back, verifiable in the browser or offline, with no personal data.
6. **Bugs that hurt people, not only bugs people report.** The 90-day scan puts a number on every past report ("3,212 people never told you"), and the drop-off finder opens the bugs nobody filed, from the team's own sessions.

## Proof (with misses)

| Claim | Number | Source |
|---|---|---|
| Gate matches labels written before it ran | **12 / 12** | [PROOF.md §2](PROOF.md) |
| Harmful patches shipped: no gate vs ShakeFix | **4 → 0** | PROOF.md §2 |
| Silent victims found / true count | **1,450 / 1,450**, 0 false alarms | PROOF.md §4 |
| Log search / same-as-reporter | 805 false alarms / 25.5% recall | PROOF.md §4 |
| Same agent, same ticket: alone vs with gate | **HOLD** (no regression test) vs **ALLOW** | PROOF.md §3b |
| 10 real human fixes from the shop's history | ALLOW 3 · HOLD 1 · **BLOCK 6** (a miss: real fixes reach wide) | PROOF.md §3 |
| The clock: people per hour while the bad build was live | cart **54.7/h**, patient portal **20.9/h**, live order page **38.5/h** | [PROOF.md §7](PROOF.md) |
| Hold-out projection from a quarter / half of the window | worst error **9%** (flat simulated load; real traffic will be worse) | PROOF.md §7 |
| Exposure of a patch: cart-only fix vs shared price component | **1,737** a day on 1 screen vs **2,001** a day on 4 screens | PROOF.md §7 |

Apps under test: the Foo Medical patient portal (one injected dose bug; 554 of 554 patients found, PROOF.md §6) and the [OpenTelemetry Astronomy Shop](https://github.com/open-telemetry/opentelemetry-demo) 3.1.0 (Apache-2.0), with two injected bugs (the cart line and the order page). The table below is the shop. **Sessions are simulated** from the shop's own load-generator model. Everything that did not work is in [MISSES.md](MISSES.md); every claim has a link in [CLAIMS.md](CLAIMS.md).

## Best app with Atlassian MCP

The gate exists *for* AI coding agents, so the MCP server is the product's front door, not an add-on.

1. `rovo:mcp` module `shakefix-mcp` exposes five tools: `get-fix-scope`, `check-patch`, `find-silent-victims`, `read-case-file`, `record-to-case-file` (the same actions the Rovo agent uses).
2. Open-source skill file for third-party agents: [`skills/shakefix/SKILL.md`](skills/shakefix/SKILL.md) ("ask scope first, gate before you finish, never edit a guard test, HOLD means stop").
3. Connect: `claude mcp add --transport http shakefix https://mcp.atlassian.com/forge/42bbe25d-58a7-4834-8068-7ad06b15bbcb` after the site admin turns on the tools (DEPLOY.md §3).
4. **Verified with a real agent (10 Dec):** Claude Code, connected through Atlassian's OAuth consent, called `get-fix-scope` for KAN-1, fixed `CartItem.tsx`, wrote a new regression test (written, not run), left the HOLD file alone, and got **ALLOW** from `check-patch` (16 turns, 62 s). Transcript and diff: [evidence/mcp-run-10dec](evidence/mcp-run-10dec/MCP_RUN.md).
5. **A HOLD over MCP (22 Dec):** the same tool, sent the hand-labelled patch P03, answered **HOLD** ("on the path, but also drawn on /product/[productId], /cart/checkout/[orderId], /"), with the exposure (2,001 people a day on 4 screens) and "Stop and ask a person to review the HOLD rows; do not merge on your own." See [evidence/mcp-hold-22dec/MCP_HOLD.md](evidence/mcp-hold-22dec/MCP_HOLD.md).
6. Tools act with the calling user's Jira permissions; bad issue keys and non-diff input are refused (smoke checks 14 and 16).

## Install for judges

Use the installation link on the Devpost page → install on your Jira site → in any project open **ShakeFix Triage** (project sidebar) → **Load the 3 demo bugs** → open the top one → **View app actions** (next to the title) → **ShakeFix** → follow the panel's tabs. Or open any issue and attach a demo shake from its panel.

**Triage and dashboard, inside Jira.** The **ShakeFix Triage** project page lists every reported bug worst first by a fixed rule (severity: wrong medication dose > wrong money > other; then people not yet told; then fixes waiting on a person), with open bugs, people not yet told, fixes waiting on a person and blocked fixes on top. The **ShakeFix: who still needs telling** dashboard gadget shows the same numbers on any Jira dashboard. Ranking rules are data in [src/triage.js](src/triage.js); smoke check 29.

**Shake widget for your web app.** Two lines in your page ([widget/shakefix.js](widget/shakefix.js), no dependencies): users shake the phone, press Ctrl+Shift+K or tap "Report a problem", tap what looks wrong and say what is wrong. A Jira issue appears with the page, the React components under their finger, the build, their words and an optional screenshot (the browser's own capture prompt), already mapped onto your code map, so the fix scope is ready. A replaceable report key (ShakeFix settings → Shake widget) stops strangers filing issues. Smoke check 28.

**Your own sessions.** Export page views from your analytics (session, user id, time, URL, build) and your build list, then `node cli/sessions.mjs --file views.csv --builds builds.csv --project KEY`. ShakeFix maps each URL to a screen of your code map and keeps only ids, builds and screens. When a fix is gated, Relate's `blast_radius` query lists the screens that draw the fixed code, and ShakeFix lists every session (not the reporter's) that opened one of them on a bad build, with every other session accounted for. There is no replay rule for your bug, so these are people who opened the broken screen, not proof that each saw the wrong value. Smoke check 29.

**One plan.** Every feature is free for sites with up to 10 users (Atlassian issues an active free licence); larger sites need a subscription, and without one every screen shows one clear message (`requireLicence`, applied to every resolver). Installs without a licence object (the judges' link, development) get everything. Smoke check: "one plan".

**Weekly release-risk report.** Pick a project in ShakeFix settings: every week ShakeFix files one issue there with the queue worst first, people not yet told and fixes waiting on a person, so leads get it through Jira's email notifications. Smoke check 34.

**ShakeFix Autopilot (Apps → ShakeFix Autopilot).** The control centre for a release or compliance lead: what ShakeFix does on its own (find who saw a bug once a fix is allowed; draft the notice task for critical bugs), four guardrails that cannot be switched off, an SLA per severity for covering the people affected (met, on track, at risk, breached), and an audit log of every automatic, agent and person action. Policies can only be changed by Jira admins, and every change is logged. Smoke check 34.

**Win them back.** Under the silent victims, ShakeFix lists the affected people who have not come back since the fix shipped, and who uninstalled, with a draft "we fixed it" message and one click to make a Jira task for whoever sends it. In the demo, return activity is simulated at the same rates for everyone ([MISSES.md](MISSES.md)). With real data, your analytics sends who has been seen since the fix and who uninstalled: `node cli/activity.mjs --file activity.csv --project KEY --since "<fix shipped>"` (internal user ids only; emails are refused; people not in the upload are not counted). Smoke check 30.

**Ask ShakeFix.** Buttons on the issue panel and on each triage row open Rovo chat beside the page with the ShakeFix agent and the question for that bug's next step ("Why is this fix on HOLD?", "Who else saw it?").

**Blast radius map.** Under the queue, a map draws the bug's part of the code graph: the screen the user saw, the render path a fix may edit (ALLOW), shared files that need a person (HOLD) with the other screens they draw, and any file the last fix edited off the path (BLOCK). Click **Map** on any row. It is a UI Kit `Frame` running a small SVG renderer ([src/map-ui/main.js](src/map-ui/main.js), built with `npm run build:map`); the boxes and lines come from [src/map.js](src/map.js), i.e. the same Relate answers as the panel. For Rovo and MCP see [DEPLOY.md](DEPLOY.md) §3.

## Where it came from

ShakeFix started as an entry to GitLab's hackathon (Nov 2026), was taken to the Relate graph database, and was **rebuilt as a Forge app in December 2026**, after the Codegeist submission period opened on 27 Oct, as the rules allow for existing projects (new manifest, issue panel, Rovo agent, MCP server, chunked victim hunt, web trigger). The engine core and the measured data are reused; the Jira product is new.

## Licence

Apache-2.0. Relate WASM: Apache-2.0. OpenTelemetry demo code (read, not redistributed): Apache-2.0.
