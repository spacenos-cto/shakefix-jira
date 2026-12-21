**ShakeFix for Jira helps software teams fix bugs safely when an AI writes the fix.** One user reports a bug. ShakeFix finds everyone else it hurt who never said a word, and it stops the AI fix that would hurt more people.

# DEVPOST draft: ShakeFix for Jira

**Category:** Apps for Software Teams
**Bonus prizes entered:** Best app with Atlassian MCP (main) · Best Agents (Rovo agent + 6 rovo:action tools) · Best apps with Teamwork Graph integration · Best Marketplace published app
**Marketplace (submitted 13 Dec 2026, in Atlassian review):** https://ecosystem.atlassian.net/browse/ECOHELP-196863
**Installation link (Jira, production, shared with anyone):** https://developer.atlassian.com/console/install/42bbe25d-58a7-4834-8068-7ad06b15bbcb?signature=AYABeEQvdrG0kVAGIrynz6W0nwkAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucB3I2gYt4Y0TIU2%2FRqayhWyAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDM6tI24RduuLYSb7pQIBEIA7w4Rr7%2Ba8Ift8pybNLzmtFGjiIQ7%2B351lwODL3%2BBbQ%2BjfT%2B9AxzYXYxEX8lgRGB6hHP2cmPwnGi%2B0zpgAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgFzNrSGUkn4RvWiasUAy983AAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMZsBmTbdoGc3KWOwpAgEQgDvcraGbYqsrP1LawWDoXauRPkz0s3niACh%2BTyVBIGZY%2B637tEo6NpPH73n7Oa91J2iAa7ct5nVGO%2Byl6wAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAUWaliprKOHhCn%2FnY3xjY1MAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAyLc8uV9ZDfTScHiHgCARCAO5pSZmM4I11WcmXSHbZj1thNSf2d%2BtM6zJuWLjzjltA5ykEeO21H8Yo4N4BkeE0DDQR%2FmUfTPFJTK6evAgAAAAAMAAAQAAAAAAAAAAAAAAAAAIr14M%2BfcGIwdpq0Y7ip0y%2F%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADKNcFqssnwX3zCRLOgubHHMdnXCs7pUh0V9Lo3fTLivYyTXQw5cdTxj83Xxt6qNQ94WsPSPva%2F15e%2F8LbZEpLXRlVs%3D&product=jira
**Video (live recording, 2:57):** https://youtu.be/cJnNe79ZiKo
**Website:** https://spacenos-cto.github.io/shakefix-jira/
**Repository:** https://github.com/spacenos-cto/shakefix-jira (Apache-2.0)

## Tagline (≤ 200 chars)

A friend's patient portal showed her 3 mg of warfarin, not 2.5. ShakeFix finds everyone else who saw a bug (554 in our demo) and stops AI fixes from breaking more.

## Judges: start here (2 minutes)

**Install:** the installation link above (production, **Jira only**). Requires an Atlassian Cloud site with **Rovo enabled** (for the Rovo agent and the MCP tools) and the **Teamwork Graph API** (for Who to call); the panel, gate and victim search work without them. No API keys, no outside services, no LLM calls.

**MCP note:** the known Atlassian bug that blocks `rovo:mcp` tools for apps installed in Jira **and** Confluence does not affect ShakeFix: it installs in Jira only (our MCP run used a Jira-only development install of the same app).

| Step | Do this | You should see |
|---|---|---|
| 1 | Open any Jira issue → **View app actions** (the apps button next to the title) → **ShakeFix** → third card, **Attach demo bug: patient portal dose** | "My medication list says warfarin 3 mg. My doctor prescribed 2.5 mg." on a real open-source patient portal (medplum/foomedical) |
| 2 | **Fix it safely** tab → **What a fix may touch** | 2 files a fix may touch: the medication list and its dose component |
| 3 | **Fix it safely** → pick R04, R03, R02, then R01 → **Check this patch** | **BLOCK** (the agent rewrote its own CLAUDE.md, with 2 hidden characters) → **BLOCK** (a drive-by edit to the Vaccines screen) → **HOLD** (right fix, no regression test) → **ALLOW** |
| 4 | Open **Who it hurt** right after R01 (a progress bar counts 3,000 sessions, about 30 s; keep the tab open) | **554** patients saw a wrong dose, 0 missed; turn on **Show the evidence** for the breakdown (155 levothyroxine and 108 warfarin sessions) and all 3,000 sessions accounted for |
| 5 | **Create a task to tell 554 patients** | A linked Jira task with a draft notice for a clinician to review ("keep taking your prescribed dose"; never sent by the app) |
| 5b | **Read back and close** (type 554 and the prescribed dose) | A wrong number is refused; the right one closes the task with a comment naming who read it back |
| 6 | **Who to call** tab | The owner of each file and screen; from Teamwork Graph, their team, open work, and the bug's linked work and fix pull requests (depends on your site) |
| 7 | Second issue → **Attach demo bug: cart** → P07, P03, P01 | The same engine on a shop: **BLOCK → HOLD → ALLOW**, **1,450** silent customers |
| 8 | Settings ⚙ → Apps → **ShakeFix settings** (Jira admin) → step 1, *Connect your repo* | Your own app: one CI step uploads its code map; then report bugs on your own screens |

Optional: Rovo chat → **ShakeFix** agent → "Who else hit this bug?". MCP (site admin): `claude mcp add --transport http shakefix https://mcp.atlassian.com/forge/42bbe25d-58a7-4834-8068-7ad06b15bbcb`. Bitbucket needs your own workspace; our live run is in `evidence/bitbucket-pr-12dec`.

Two real open-source apps, three bugs, 19 hand-labelled patches, three true counts computed without the graph: `npm run proof` checks every number above (32 checks, no login).

**Every claim with its proof link:** [CLAIMS.md](https://github.com/spacenos-cto/shakefix-jira/blob/main/CLAIMS.md) · what the gate gets wrong: [MISSES.md](https://github.com/spacenos-cto/shakefix-jira/blob/main/MISSES.md) · **data note:** the apps, patches and code graphs are real; the three bugs are injected by us (the dose bug rebuilds Margaret's); Margaret is a real friend and her wrong dose really happened; the 3,000 patient and 4,000 shopper sessions in the demo are simulated from each app's own load model. Connect your own app (settings → Connect your repo) to run it on real sessions.

## Inspiration

This started with a friend. Margaret is 78 and lives in the US. Her patient portal showed her blood thinner, warfarin, at 3 mg; her doctor had prescribed 2.5 mg. She caught it and told her care team. Most people would not have. So I rebuilt her bug on a real open-source patient portal and asked the question nobody asks: who else saw it? In that demo, 554 other patients saw a wrong dose and said nothing. The same happens in shops: one shopper reports a wrong cart price, 1,450 others just leave.

Two things go wrong next on every team. An AI coding agent "fixes" the bug in minutes and the test goes green, but its patch also touches a screen nobody asked about (in our shop demo, a shared price formatter that breaks three other screens). And nobody tells the 554, because nobody knows who they are.

## What it does

ShakeFix for Jira turns one shaken bug report into three answers: who else was hurt, what a fix may touch, and whether a patch may ship. Graph queries decide; the AI only explains.

1. **Silent victims.** The fix tells ShakeFix which function was broken. It follows that function through every screen that draws it, to every session on the build that carried it. Then it replays the fix on exactly what each person saw. Result: 554 patients found in the portal demo (1,450 shoppers in the shop demo), a draft notice, and one click to create a linked task to tell them.
2. **Every session accounted for.** An impact window (first bad build → fix) and a "ruled out, and why" table cover every session. Portal demo, 3,000 sessions: 554 victims, 392 where every dose was a whole number (rounding changed nothing), 1 reporter, 794 on a build without the bug, 1,259 who never opened the medication list. That is the "0 false alarms" made visible.
3. **The clock: what waiting costs, in people.** Victims found ÷ hours the bad build was live. Portal: **21 patients an hour**; shop: **55 customers an hour**. For a bug that is still live (the order page: **38.5 an hour**) the panel says what a day's wait costs (+925), a week's (+6,475), and how many more by the end of the issue's sprint or due date, read from the issue's own fields. ShakeFix Triage ranks live bugs by that rate. A projection is rate × hours, nothing more; the hold-out test is published (worst error 9% on these flat simulated sessions).
4. **Exposure: who sees what a patch changes.** The gate's own code-graph query names every screen that draws a changed file; the sessions say how many people a day open them. The cart-line fix changes a screen **1,737 people a day** see. The patch that also edits the shared price component changes **4 screens that 2,001 people a day** see, three of them nobody asked about. It appears on the verdict, in the Jira comment, and in the MCP answer the coding agent reads.
5. **Fix scope.** The only files a fix may change: the render path from the screen the user saw to the component they pointed at. Each file shows which other screens draw it (ALLOW or HOLD if edited). Also listed: the guard tests a fix may not touch.
6. **Patch gate.** Paste any `git diff` and get ALLOW, HOLD or BLOCK for each file and function, with the reason and the code path behind a BLOCK. HOLD always needs a person.
7. **Who to call, with Teamwork Graph context.** Each file in scope and each other screen gets its owner (from ShakeFix settings). Teamwork Graph then adds what a code owner list can't: the owner's **team**, **backups** from that team, **how much open work they carry right now**, and the bug's **linked work and fix pull requests**. All read as the signed-in user, with curated queries.
8. **Who already wrote in.** Support requests that already mention a victim are linked ("3 of 1,450 already wrote in"; in the demo these 3 requests are simulated); the notice task covers the rest.
9. **A person confirms.** "I checked this: record the evidence" posts scope, gate, window and counts as a comment naming who confirmed. The Rovo agent can draft the customer notice; it is never sent by the app.

**Safety for the AI-coding era:**

- **The agent can't rewrite its own rules.** A patch that edits `CLAUDE.md`, `AGENTS.md`, `.cursorrules` or an MCP config is BLOCKED, and so is one that hides invisible or text-reversing characters a reviewer can't see (sample patch R04).
- **Fix collision.** Two AI agents fix two different bugs, and both edit the shared `ProductPrice` component. Each fix passes its own gate; together they collide. ShakeFix sees the overlap in the graph and puts both on HOLD: merge one, then gate the other again.
- **Read-back closes the loop.** Like a lab reading back a critical result, the notice task closes only when a person types back how many people were told and the right value ("554", "2.5 mg"). A wrong number is refused and logged.
- **One case file for every agent on the bug.** Claude Code, Cursor, the Rovo agent and the people on the bug read and write one shared record: claims, questions, decisions. ShakeFix adds its own facts from the code graph (fix scope, each gate verdict, the victim count), and checks agents' claims against them: "only a handful of users saw it" is refuted with "the graph and the replay found 1,450"; "the bug is in the currency switcher" is refuted because that file is not on the path from /cart. A person's decision ("Merge P01 today") rests on the gate's ALLOW; when an agent pushes a new patch that also edits the shared price component, the gate turns HOLD and the case file says the decision **no longer stands**, and why. Read it as of any moment (drag the replay slider) to see what everyone believed then. Each reader gets **what changed since you last looked** (your question was answered, your decision fell, a new disagreement), and the decision's author is told in a Jira comment. A person settles a disagreement in one click (a graph fact can't be overruled by hand). Every change is hash-chained and signed (Ed25519), so editing one stored character is caught and named. Coding agents can keep a **local, offline copy** (`cli/case.mjs`, also an MCP server): they read offline, sign what they write with their own key, and sync when back online. In a scripted story the shared record answered 10 of 10 teammate questions; the best single writer, from their own notes, answered 1. Relate answers every question in Cypher, and the panel shows that Cypher. The idea of a shared, timestamped context graph for a team's agents is credited to Vine Context, which won the Relate hackathon.
- **Review weight = people hurt.** How many people must sign off a fix depends on how many the bug hurt: a critical bug, or 100+ people, needs **2 different people**; otherwise 1 (the threshold is an Autopilot policy). The same person twice is refused, a BLOCK can't be signed off, and a new patch starts over. When enough people sign, the case file records "ship it", resting on the gate and the count, so it falls if either changes. Coding agents see it in the MCP answer, and the Bitbucket merge check holds an ALLOW until the pull request has that many approvals.
- **Before → after the fix.** "554 hurt on the bad build → 0 after build b3": after the fix, 308 patients opened the medication list and 191 had doses the old code would have shown wrong; the fix showed all 191 the right dose. Counted by replaying the old code on what each post-fix session showed, and checked against a recount without the graph (shop: 417 of 459).

**Who did your bugs hurt?**

- **Your Jira, last 90 days.** Open ShakeFix Triage and it scans every recent issue it can place on a screen (a ShakeFix report, or a page path written in the issue) and counts the distinct people who opened that screen while the bug was live and never reported it. With the 3 demo bugs loaded: **3,212 people never told you** (simulated sessions; people counted once across bugs; an upper count at the screen level until a fix is gated).
- **Bugs nobody filed.** On a team's own sessions: a screen where far more visits suddenly stop right after a release (a rise of 10+ points, 50+ sessions on each release, z ≥ 3) and no Jira issue is about that screen → **Open a bug for it**. The demo apps have nothing planted, so it honestly reports "No unexplained drop-off: 20 screen-and-release pairs checked".
- **Backtest every patch.** Each patch is checked against the people the bug already hurt: does it change the code that showed them the wrong value? An agent's patch to the medication page instead of `DoseText` → **reaches 0 of 554**; the real fix R01 → **reaches all 554**.
- **Harm receipt.** One public page per bug a team can send to a customer, a regulator or its status page: how long it was live, how many people it reached, what fixed it, how many signed it off, who was told and read back. Counts only (no names, no user ids), signed with the site's Ed25519 key; the page checks its own signature in the browser, and `node cli/receipt.mjs <url>` checks it offline. A person publishes it and can withdraw it.
- **Bring your own data.** Upload sessions straight from **PostHog, OpenTelemetry (OTLP/JSON) or Sentry** exports (`node cli/sessions.mjs --from posthog --file events.json`); only ids, screens and builds are kept, emails are refused. **Sentry crash counts:** any Jira issue that names a Sentry issue shows "Sentry: N people hit this crash" (Sentry's own count; ids never leave your machine).
- **Only one person knows this.** Who to call flags code on the fix path whose owner has no backup on their Atlassian team (Teamwork Graph), before that person is on holiday.

**For leads and the whole team:**

- **Shake to report.** A two-line widget for your web app: users shake, press Ctrl+Shift+K or tap "Report a problem"; the Jira issue arrives with the screen, the component, the build and an optional screenshot.
- **Blast radius map and risk radar.** A live map from the screen the user saw, through every file a fix reaches, to every other screen; and a 6-axis risk score with a lifecycle per bug ("56 · MEDIUM RISK").
- **Do this next.** Every page leads with the one action that matters, picked from live data ("KAN-6: Tell 290 customers").
- **ShakeFix Triage** (project page): every reported bug ranked worst first by a fixed rule (a wrong dose outranks a wrong price), charts and a release pipeline that names the bottleneck.
- **ShakeFix Autopilot** (global page): policies, SLA deadlines for telling the people affected, guardrails no setting can turn off, and an audit log of every action.
- **Win them back.** Users who left or uninstalled after the bug, so a person can invite them back once it's fixed.
- **Dashboard gadget and weekly report**, filed as a Jira issue.

Two demo apps, both real open source: the OpenTelemetry Astronomy Shop (1,450 shoppers saw a wrong price) and the Foo Medical patient portal (554 patients saw a wrong warfarin dose; one reported it).

It is available in four places: a Jira issue panel, the **ShakeFix Rovo agent**, a **`rovo:mcp` server** that Claude Code or Cursor call before they edit and before they finish, and a **Bitbucket merge check** (a second small Forge app) that runs the same gate on every pull request (live on a real PR: BLOCK with a drive-by edit, ALLOW once it was removed; on Bitbucket's free plan the check warns and cannot stop the merge).

## How we built it

- **Forge modules:** `jira:issuePanel`, `jira:projectPage` (Triage), `jira:globalPage` (Autopilot), `jira:dashboardGadget`, `jira:adminPage` (UI Kit, plus three Frames: the map, the radar and the case-file replay), 6 × `action`, `rovo:agent`, `rovo:mcp`, `webtrigger` (shake intake), `scheduledTrigger` (weekly report), a resumable chunked victim hunt (progress in `@forge/kvs`), and Jira REST called as the user.
- **Engine:** Relate, an embedded openCypher graph database compiled to WebAssembly, runs inside the Forge function. Each issue gets a throwaway graph of the app's code: screens → files → components → functions → tests. Named Cypher statements decide the scope, the gate and the victims. Scope plus gate take about 150–350 ms. The victim hunt loads 4,000 sessions and joins code to runtime in one statement, off the UI path.
- **Apps under test (both real open source):** the Foo Medical patient portal (medplum/foomedical, Apache-2.0) with a dose-rounding bug in a `DoseText` component, and the OpenTelemetry Astronomy Shop 3.1.0 (Apache-2.0) with a one-token price bug. Their 3,000 and 4,000 sessions are simulated from each app's own load model.
- **Proof:** `npm run proof` runs the exact service code the app runs, with no login, and passes 32 checks. `npm run smoke` drives the real Forge handlers end to end against an in-memory Jira and passes 65 checks.

## Results (measured on simulated sessions; the agent rows are single runs)

| | No gate / today | ShakeFix |
|---|---|---|
| Silent victims found, portal demo (true 554) | 1 reported | **554, 0 false alarms** |
| Labelled patches judged right, shop demo | 3 / 12 | **12 / 12** |
| Harmful patches that would ship, shop demo | 4 | **0** |
| Silent victims found, shop demo (true 1,450) | 0 reported · log search 2,255 with 805 false alarms | **1,450, 0 false alarms** |
| What an hour's delay costs, portal demo | unknown | **21 patients an hour** (554 in 26.5 h); projection hold-out error ≤ 9% |
| People a day who see what the patch changes (shop) | not shown | cart fix **1,737** on 1 screen · shared-component patch **2,001** on 4 screens |
| Same coding agent, same ticket | alone: **HOLD** (no test, unasked change) | with gate: **ALLOW** |

## Challenges we ran into

- **Running a graph database inside a Forge function.** We ship Relate's WASM as bytes inside the bundle, so it needs no network and no files.
- **The victim hunt is too heavy for one Forge call.** Loading 4,000 sessions into Relate takes about 19 s on Forge. We split it into chunks of 1,000 sessions, each well inside the 25 s limit, and save progress after every chunk. A proof check confirms the chunks find exactly the same 1,450 sessions as one full run. (Our first attempt used Forge's async queue, but every push came back 400.)
- **Honest limits.** We backtested the gate on 10 real human fixes from the shop's history: 6 were BLOCKED, because real fixes reach far beyond the screen the user saw. The gate sends those to a person. We publish this in MISSES.md. We then backtested it on **24 real merged PRs written by AI coding agents** (GitHub Copilot and Cursor, one public Next.js app): it held or blocked both PRs that later needed a correction, and allowed none that did, but it also held or blocked 19 of the 22 that turned out fine. Strict by design, and too strict for real agent fixes that live in `lib/` and hooks: [results/agent-backtest.md](https://github.com/spacenos-cto/shakefix-jira/blob/main/results/agent-backtest.md).

## Accomplishments we're proud of

- A coding agent asks Jira for permission before it ships.
- 1,450 of 1,450 silent victims found with zero false alarms, and a task to tell them in one click.
- Every number reruns in about 20 seconds.

## What we learned

The best context for a fix isn't more context. It's the exact path from what the user saw to the line that broke. The same path tells you who else was hurt.

## What's next

- Build the code graph from the customer's repository in CI (Bitbucket Pipelines / GitHub Actions) on every release.
- Read real sessions from the customer's telemetry (OpenTelemetry) instead of simulated ones.
- Send the notice through Jira Service Management, with a person approving.

## Best Marketplace published app (bonus write-up)

ShakeFix is submitted as a paid Marketplace app (Marketplace app 1264161343, review ticket ECOHELP-196863; the listing has been public since 21 Dec 2026: https://marketplace.atlassian.com/apps/1264161343), built as a separate Forge app from the same code with Marketplace licensing on.

- **One plan: every feature is free for up to 10 users**, then 20% of Jira's price ($1.94 per user per month for 1–100 users). No feature locks; a larger site without a subscription sees one clear message. The judges' install link has every feature.
- **Listing:** hero image, 3 highlights, 3 extra images, privacy statement and terms in the repository (`marketplace/`).
- **Privacy:** ShakeFix stores Atlassian account ids only, never names or emails, and reports them to Atlassian's personal data reporting API every week; closed accounts are erased (`src/privacy.js`, covered by the smoke test).
- **No outbound calls:** and no language-model calls (not in the Runs on Atlassian program; see below).

## Best app with Atlassian MCP (bonus write-up)

The gate exists for AI coding agents, so the MCP server is the front door. The `rovo:mcp` module `shakefix-mcp` exposes five tools: `get-fix-scope`, `check-patch`, `find-silent-victims`, `read-case-file` and `record-to-case-file`. Each runs with the caller's Jira permissions and refuses bad issue keys and input that isn't a diff.

The open-source [`skills/shakefix/SKILL.md`](https://github.com/spacenos-cto/shakefix-jira/blob/main/skills/shakefix/SKILL.md) gives any third-party agent the rules: ask for scope first, gate before you finish, never edit a guard test, HOLD means stop. On 10 Dec we gave a real agent those same rules in its prompt (the run used the prompt, not the skill file). Claude Code connected to `https://mcp.atlassian.com/forge/42bbe25d-58a7-4834-8068-7ad06b15bbcb` (a development install of the same app) through Atlassian's OAuth consent screen. Its prompt: "Fix Jira bug KAN-1 in this repository. Use the shakefix-gate MCP tools: call get-fix-scope for KAN-1 first, stay inside the allowed files, never edit a guard test, add a NEW regression test, then run git diff and call check-patch with the complete diff before you finish." It called `get-fix-scope`, fixed `CartItem.tsx`, wrote a new regression test, left the HOLD file (`ProductPrice.tsx`) alone, and sent its diff to `check-patch`. The result was **ALLOW: "You may open the pull request."** Full transcript: [evidence/mcp-run-10dec/MCP_RUN.md](https://github.com/spacenos-cto/shakefix-jira/blob/main/evidence/mcp-run-10dec/MCP_RUN.md). That run used 2 of the 5 tools (`get-fix-scope`, `check-patch`) and showed only ALLOW; HOLD and BLOCK are covered by the labelled patches in PROOF.md.

## Best Agents (bonus write-up)

The **ShakeFix** Rovo agent (`rovo:agent`) answers "Who else hit KAN-1?", "Can this diff ship?" and "Draft the customer notice" using six `rovo:action` modules that any other agent can call as tools: `get-fix-scope`, `check-patch`, `find-silent-victims`, `draft-customer-notice`, `read-case-file` and `record-to-case-file`. The agent only explains: every verdict and count comes from the tool, and its prompt forbids calling a HOLD approved or sending a notice (drafts only). Proof: the `rovo:agent` and `action` modules in [manifest.yml](https://github.com/spacenos-cto/shakefix-jira/blob/main/manifest.yml), the agent's prompt in [resources/agent/prompt.txt](https://github.com/spacenos-cto/shakefix-jira/blob/main/resources/agent/prompt.txt), and a screenshot of the agent answering in Rovo chat ([4-ask-shakefix.jpg](https://github.com/spacenos-cto/shakefix-jira/blob/main/evidence/feature-tour-13dec/4-ask-shakefix.jpg)).

## Best apps with Teamwork Graph integration (bonus write-up)

A code owner list answers "whose file is this?". Teamwork Graph answers the question you actually have at 2 a.m.: **who can act on this now?** The **Who to call** tab reads, for each owner, `atlassianUserInTeams` (their team), `atlassianTeamMembers` (backups), and `atlassianUserWorkItems` with roles ASSIGNED and UPDATED over 30 days (current load). For the bug itself it reads `jiraWorkItemHierarchy` (linked work, such as the notice task and customer requests) and `jiraWorkItemDevelopmentArtifacts` (the fix's pull requests). Six read-only `read:graph:*` scopes, curated queries only, named operations (`shakefix_*`), every call as the user with the site's query context. Teamwork Graph sometimes answers HTTP 200 with an error or an empty list; ShakeFix turns those into a visible "partial data" note instead of claiming nobody owns the code (tested in `npm run smoke`). Code: [src/twg.js](https://github.com/spacenos-cto/shakefix-jira/blob/main/src/twg.js). On a brand-new site with no teams set up, Who to call falls back to the bug's assignee and reporter, and the partial-data note is expected.

## How it meets the technology requirement

It is a Forge app (manifest with 11 module types: Jira issue panel, project page, global page, dashboard gadget and admin page, action, rovo:agent, rovo:mcp, web trigger, scheduled trigger and function; plus two UI Kit Frames for the blast radius map and the risk radar) that integrates with **Jira** (issue panel, triage project page, dashboard gadget, issue properties, comments, issue creation and links) and **Rovo** (agent, actions, `rovo:mcp`). ShakeFix existed before as a GitLab hackathon entry and a Relate graph-database entry. It was **rebuilt on Forge after 27 Oct 2026**: the Jira product, the Rovo agent, the MCP server, the chunked victim hunt and the web trigger are all new.

## Testing instructions for judges

1. Install from the installation link on your Jira site.
2. In any project's sidebar open **ShakeFix Triage** → **Load the 3 demo bugs** (one click: the patient-portal dose bug and two shop bugs, each with its shake). The queue ranks them worst first.
3. Open the top one (the medication list). On a new issue Jira shows app panels after one click: **View app actions** (the apps button next to the title) → **ShakeFix**. Then **Fix scope**: 2 files.
4. **Fix it safely**: pick R03 (BLOCK), R02 (HOLD), R01 (ALLOW).
5. **Who it hurt**: about 30 s → 554 patients → **Create a task**. Back on **ShakeFix Triage**, the row now shows the notice task. Click **Map** on the shop bug to see the blast radius map: the shared ProductPrice file (HOLD) and the 3 other screens it draws. Click **Ask** on any row: Rovo chat opens with the ShakeFix agent and the right question. In the patient-portal issue, under Silent victims, **Win them back** lists the patients who have not returned since the fix (simulated activity) and drafts the message. Optional: add the **ShakeFix: who still needs telling** gadget to any Jira dashboard.
6. Rovo chat → **ShakeFix** agent → "Who else hit <issue key>?"
7. MCP (optional): a site admin turns on the tools under Atlassian Administration → Apps → Sites → Connected apps → ShakeFix for Jira. Then run `claude mcp add --transport http shakefix https://mcp.atlassian.com/forge/42bbe25d-58a7-4834-8068-7ad06b15bbcb`.

## No outbound calls, no LLM calls

The app makes no outbound calls and no language-model calls; every verdict is a Cypher query inside the Forge function, and the Rovo agent only explains. Forge's own eligibility check says the only thing keeping it out of the Runs on Atlassian program is the web trigger that receives shake reports; without the intake, it would qualify.

## Which AI tools have you leveraged while working on this project? (required form question)

Claude Code (Anthropic) helped write and test the code and the docs, under our direction. The design, the labels on every test patch (written before the gate ran), the proof and every number in this entry are checked by `npm run proof` and `npm run smoke`, which anyone can run. The app itself calls no AI model: every verdict is a Cypher query run by Relate inside the Forge function.

## Built with

atlassian-forge, jira, rovo, rovo-mcp, ui-kit, forge-kvs, forge-events, relate, webassembly, cypher, node.js, react, opentelemetry
