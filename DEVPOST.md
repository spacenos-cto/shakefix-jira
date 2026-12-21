# ShakeFix for Jira: the Devpost submission text

> This is the exact "About the project" text on Devpost. The testing steps and other form answers are in [DEVPOST_FORM.md](DEVPOST_FORM.md).

**ShakeFix for Jira helps software teams fix bugs safely when an AI writes the fix.** One user reports a bug. ShakeFix finds everyone else it hurt who never said a word, and it stops the AI fix that would hurt more people.

In our demo, 1 patient reported a wrong warfarin dose. ShakeFix found 554 others and confirmed each one by replaying the fix on what they saw (the code graph alone flagged 946; the replay kept 554).

**Real code, injected bugs, simulated sessions.** Margaret's wrong dose really happened (she is a friend); the reporter and the 554 in the demo are simulated, on a real open-source patient portal. Connect your own repo to count who opened the broken screen on your own app (an upper bound until a fix is gated).

**▶ Watch it running live in Jira (2:57):** https://youtu.be/cJnNe79ZiKo · **Website:** https://spacenos-cto.github.io/shakefix-jira/ · **Code (Apache-2.0):** https://github.com/spacenos-cto/shakefix-jira

**Words used below.** A *shake* is a bug report sent from the screen the user is on (shake the phone, press a key, or tap a button). The 19 sample patches are named R01–R04 (patient portal), P01–P12 (shop cart) and Q01–Q03 (shop order page). The gate answers **ALLOW** (safe to ship), **HOLD** (a person must check) or **BLOCK** (stop).

## Judges: start here (5 steps, about 3 minutes)

**Install:** the installation link in this submission (production, **Jira only**). No API keys, no outside services, no LLM calls. Rovo is needed only for the Rovo agent and the MCP tools, and Teamwork Graph only for Who to call.

| Step | Do this | You should see |
|---|---|---|
| 1 | Project sidebar → **ShakeFix Triage** → **Load the 3 demo bugs**. Open the top one (the medication list) → **View app actions** (the apps button next to the title) → **ShakeFix** | "My medication list says warfarin 3 mg. My doctor prescribed 2.5 mg." on a real open-source patient portal (medplum/foomedical). Tabs: **Fix it safely · Who it hurt · Case file · Who to call · Proof** |
| 2 | **Fix it safely** → pick R04, R03, R02, then R01 → **Check this patch** | **BLOCK** (the agent rewrote its own CLAUDE.md, with 2 hidden characters) → **BLOCK** (an extra edit to the Vaccines screen) → **HOLD** (right fix, no regression test) → **ALLOW**. Above it, *What a fix may touch*: 2 files |
| 3 | Open **Who it hurt** right after R01 (a progress bar counts 3,000 sessions, about 30 s; keep the tab open) | **554** patients saw a wrong dose, 0 missed. Turn on **Show the evidence** for the breakdown (155 levothyroxine and 108 warfarin sessions) and all 3,000 sessions accounted for |
| 4 | **Create a task to tell 554 patients** → **Read back and close** (type a wrong count first, then 554 and 2.5 mg) | A linked Jira task with a draft notice for a clinician to review (never sent by the app). The wrong number is refused; the right one closes the task with a comment naming you |
| 5 | **Who it hurt** → **Publish a harm receipt** → **Open the receipt** | A public signed page: 1 reported · 554 reached · 0 after the fix · 554 told. It checks its own signature |

**Optional, each on its own:**

- **Shop demo:** open the cart bug → P07, P03, P01 → **BLOCK → HOLD → ALLOW**, and **1,450** silent customers.
- **Triage:** the 90-day card shows 3 bugs and **up to 3,212** people who never told you: everyone who opened a broken screen while its bug was live, so it is higher than the 2,294 the replay confirms (simulated sessions; click **Scan again** if it still shows 0). **Map** draws a bug's blast radius (every screen a fix reaches). **Ask** opens Rovo chat.
- **Backtest:** on the dose bug, paste this patch in **Fix it safely**. It edits the wrong file, so it **reaches 0 of 554** (R01 reaches all 554):

```
--- a/src/pages/health-record/Medications.tsx
+++ b/src/pages/health-record/Medications.tsx
@@ -1,1 +1,1 @@
-// medication list
+// medication list (dose shown as prescribed)
```

- **Who to call:** owners, plus their team and open work from Teamwork Graph. On a new site it falls back to the assignee and reporter.
- **Rovo:** Rovo chat → **ShakeFix** agent → "Who else hit this bug?"
- **MCP (site admin):** turn on the tools under Atlassian Administration → Apps → Sites → Connected apps → ShakeFix for Jira, then `claude mcp add --transport http shakefix https://mcp.atlassian.com/forge/42bbe25d-58a7-4834-8068-7ad06b15bbcb`.
- **Your own app:** Settings ⚙ → Apps → **ShakeFix settings** (Jira admin) → step 1, *Connect your repo*.
- **Bitbucket:** needs your own workspace; our live run is in [evidence/bitbucket-pr-12dec](https://github.com/spacenos-cto/shakefix-jira/tree/main/evidence/bitbucket-pr-12dec).

**Bonus prize proof, one click each:** MCP: [the run's transcript](https://github.com/spacenos-cto/shakefix-jira/blob/main/evidence/mcp-run-10dec/MCP_RUN.md) and [SKILL.md](https://github.com/spacenos-cto/shakefix-jira/blob/main/skills/shakefix/SKILL.md) · Agents: [manifest.yml](https://github.com/spacenos-cto/shakefix-jira/blob/main/manifest.yml) and [the agent in Rovo chat](https://github.com/spacenos-cto/shakefix-jira/blob/main/evidence/feature-tour-13dec/4-ask-shakefix.jpg) · Teamwork Graph: [src/twg.js](https://github.com/spacenos-cto/shakefix-jira/blob/main/src/twg.js) · Marketplace: [the listing](https://marketplace.atlassian.com/apps/1264161343).

**Every claim with its proof link:** [CLAIMS.md](https://github.com/spacenos-cto/shakefix-jira/blob/main/CLAIMS.md) · what the gate gets wrong: [MISSES.md](https://github.com/spacenos-cto/shakefix-jira/blob/main/MISSES.md) · `npm run proof` reruns every ShakeFix number (32 checks, no login; the log-search baselines come from the stored original run): two real open-source apps, three injected bugs, 19 hand-labelled patches, three true counts computed without the graph. The 3,000 patient and 4,000 shopper sessions are simulated from each app's own load model.

## Inspiration

This started with a friend. Margaret is 78 and lives in the US. Her patient portal showed her blood thinner, warfarin, at 3 mg; her doctor had prescribed 2.5 mg. She caught it and told her care team. Most people would not have. So I rebuilt her bug on a real open-source patient portal and asked a question teams rarely ask: who else saw it? In that demo, 554 other patients saw a wrong dose and said nothing. The same happens in shops: one shopper reports a wrong cart price, and 1,450 others say nothing.

Two things often go wrong next. An AI coding agent "fixes" the bug in minutes and the test goes green, but its patch also changes a screen nobody asked about (in our shop demo, sample patch P03 edits a shared price component drawn on three other screens). And no one tells the 554, because no one knows who they are.

## What it does

One user bug report becomes three answers: **who else it hurt**, **what a fix may touch**, and **who still needs telling**. Graph queries decide; the AI only explains.

1. **Who it hurt.** The fix tells ShakeFix which function was broken. ShakeFix follows that function to every screen that draws it, and to every session on a build that carried it. Then it replays the fix on exactly what each person saw.
   - Portal demo, 3,000 sessions: **554 patients** hurt. Every other session is accounted for: 392 saw only whole-number doses (rounding changed nothing), 1 is the reporter, 794 were on a build without the bug, and 1,259 never opened the medication list. That is where "0 false alarms" comes from: every person named is confirmed by replaying the fix, and the true count from a full replay without the graph is also 554, so 0 are missed.
   - Shop demo: **1,450 customers**.
   - **What waiting costs:** victims found ÷ hours the bad build was live. Portal: **21 patients an hour**; shop: **55 customers an hour**. For a bug that is still live, the panel shows the cost of waiting. The order page reaches 38.5 more people an hour: +925 in a day and +6,475 in a week. It also counts to the sprint end or due date. A projection is rate × hours, nothing more, and the hold-out test is published (worst error 9% on these flat simulated sessions).
2. **What a fix may touch, and whether it may ship.** The only files a fix may change are on the render path from the screen the user saw to the component they pointed at. Guard tests a fix may not touch are listed too. Paste any `git diff` and the gate answers ALLOW, HOLD or BLOCK for each file and function, with the reason. HOLD always needs a person.
   - **Exposure:** the cart-line fix changes a screen **1,737 people a day** open (simulated sessions). The patch that also edits the shared price component changes **4 screens that 2,001 people a day** see, three of them nobody asked about. The coding agent reads this in its MCP answer.
   - **The agent can't rewrite its own rules.** A patch that edits `CLAUDE.md`, `AGENTS.md`, `.cursorrules` or an MCP config is blocked, and so is one that hides invisible or text-reversing characters (sample patch R04).
   - **Review weight = people hurt:** a critical bug, or one that hurt 100+ people, needs **2 different people** to sign off; otherwise 1.
3. **Who still needs telling.** One click creates a linked Jira task with a draft notice (the Rovo agent can draft it; the app never sends it). Support requests that already mention a victim are linked ("3 of 1,450 already wrote in"; in the demo these 3 requests are simulated). Like a lab reading back a critical result, the task closes only when a person types back how many people were told and the right value ("554", "2.5 mg"). A **harm receipt** is a public, signed page per bug, with counts only, that a team can send to a customer or a regulator.

### How it's different

| Tool | What it tells you | What it misses |
|---|---|---|
| Sentry, analytics | Crashes and page views | People who saw a wrong value and did not crash |
| CODEOWNERS, code review | Who owns a file | Which screens and people a patch reaches |
| AI code review | Comments on the diff | Whether the diff matches the screen the user reported |
| Status pages | That something broke | A per-bug count anyone can check |
| **ShakeFix** | **The fix → screens → sessions → a replay of what each person saw** | Sessions must come from your app (simulated in the demo) |

### Also in the box

- **Case file:** one shared record per bug. People and AI agents write claims and decisions to it. ShakeFix checks each claim against the code graph, says which decision no longer stands when a new patch changes the gate's answer, and signs every change so edits are caught. (The idea of a shared context record for a team's agents is credited to Vine Context, a Relate hackathon winner.)
- **Fix collision:** two AI fixes for two different bugs that edit the same shared file both go to HOLD.
- **Before → after:** 554 hurt on the bad build → 0 after the fix. After the fix, 191 of 308 patients would have seen a wrong dose with the old code (shop: 417 of 459).
- **Who to call:** each file's owner, plus their team, backups and open work from Teamwork Graph. It also flags code whose owner has no backup ("only one person knows this").
- **ShakeFix Triage:** every reported bug ranked worst first by a fixed rule (a wrong dose outranks a wrong price), the 90-day count, a blast radius map and a risk radar.
- **Bugs nobody filed:** on your own sessions, screens where visits suddenly stop after a release (10+ points higher, at least 50 sessions per release, and too large to be chance) and no Jira issue is about them.
- **Bring your own data:** session imports from PostHog, OpenTelemetry or Sentry, and Sentry crash counts on any linked issue. Emails are refused.
- **Shake to report** widget, **ShakeFix Autopilot** (policies, deadlines for telling people, guardrails that settings cannot turn off, an audit log), **Win them back**, a dashboard gadget and a weekly report.

It works in four places: the Jira issue panel, the **ShakeFix Rovo agent**, a **`rovo:mcp` server** that Claude Code or Cursor call before they edit and before they finish, and a **Bitbucket merge check**. On a real PR, the merge check gave BLOCK for an extra edit and ALLOW once it was removed. On Bitbucket's free plan it can only warn.

## How we built it

- **Forge modules:** `jira:issuePanel`, `jira:projectPage` (Triage), `jira:globalPage` (Autopilot), `jira:dashboardGadget`, `jira:adminPage` (UI Kit, plus three Frames: the map, the radar and the case-file replay), 6 × `action`, `rovo:agent`, `rovo:mcp`, `webtrigger` (shake intake), `scheduledTrigger` (weekly report), a resumable chunked victim hunt (progress in `@forge/kvs`), and Jira REST called as the user.
- **Engine:** Relate, an embedded openCypher graph database compiled to WebAssembly, runs inside the Forge function. Each issue gets a throwaway graph of the app's code: screens → files → components → functions → tests. Named Cypher statements decide the scope, the gate and the victims. Scope plus gate take about 150–350 ms locally (0.2 s warm, 2.7 s cold on Forge). The victim hunt loads 4,000 sessions and joins code to runtime in one statement, off the UI path.
- **What is new for Codegeist:** ShakeFix began as our GitLab hackathon entry (Nov 2026). The graph engine core and the measured demo data are reused. The Forge app itself (manifest, issue panel, Triage, Autopilot, Rovo agent, MCP server, chunked victim hunt, case file, Bitbucket check, Marketplace build) was built for Codegeist in December 2026.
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
| Same coding agent, same ticket | without the fix scope: fails the gate (**HOLD**: no test, unasked change) | with the fix scope: **ALLOW** |

## Challenges we ran into

- **Running a graph database inside a Forge function.** We ship Relate's WASM as bytes inside the bundle, so it needs no network and no files.
- **The victim hunt is too heavy for one Forge call.** Loading 4,000 sessions into Relate takes about 19 s on Forge. We split it into chunks of 1,000 sessions, each well inside the 25 s limit, and save progress after every chunk. A proof check confirms the chunks find exactly the same 1,450 sessions as one full run. (Our first attempt used Forge's async queue, but every push came back 400.)
- **Honest limits.** We backtested the gate on 10 real human fixes from the shop's history: 6 were BLOCKED, because real fixes reach far beyond the screen the user saw. The gate sends those to a person. We publish this in MISSES.md. We then backtested it on **24 real merged PRs written by AI coding agents** (GitHub Copilot and Cursor, one public Next.js app): ALLOW 3 · HOLD 1 · BLOCK 20. It caught both PRs that later needed a correction and allowed neither. It is strict by design: it also stopped 19 of the 22 fine ones for a person to check. That is too strict for real agent fixes that live in `lib/` and hooks: [results/agent-backtest.md](https://github.com/spacenos-cto/shakefix-jira/blob/main/results/agent-backtest.md).

## Accomplishments that we're proud of

- A coding agent asks Jira for permission before it ships.
- 1,450 of 1,450 silent victims found with zero false alarms, and a task to tell them in one click.
- Every ShakeFix number reruns in about 30 seconds.

## What we learned

The best context for a fix isn't more context. It's the exact path from what the user saw to the line that broke. The same path tells you who else was hurt.

## What's next for ShakeFix for Jira

- Build the code graph from the customer's repository in CI (Bitbucket Pipelines / GitHub Actions) on every release.
- Run the 90-day count on a real team's sessions (the PostHog, OpenTelemetry and Sentry importers are built; every count so far is on simulated sessions), and publish that number.
- Make the exact count work on any bug: generate the replay check from the fix's own regression test, so the screen-level upper count becomes exact.
- Loosen the gate on real agent fixes (it held or blocked 21 of 24 real merged agent fixes, 20 of them blocked; see MISSES.md) by following hooks, lib/ and API routes.
- Send the notice through Jira Service Management, with a person approving.

## Best app with Atlassian MCP

The gate exists for AI coding agents, so the MCP server is the front door. (A known Atlassian bug blocks `rovo:mcp` tools for apps installed in both Jira and Confluence; ShakeFix installs in Jira only, so it is not affected.) The `rovo:mcp` module `shakefix-mcp` exposes five tools: `get-fix-scope`, `check-patch`, `find-silent-victims`, `read-case-file` and `record-to-case-file`. Each runs with the caller's Jira permissions and refuses bad issue keys and input that isn't a diff.

The open-source [`skills/shakefix/SKILL.md`](https://github.com/spacenos-cto/shakefix-jira/blob/main/skills/shakefix/SKILL.md) gives any third-party agent the rules: ask for scope first, gate before you finish, never edit a guard test, HOLD means stop. On 10 Dec we gave a real agent most of those rules in its prompt (the run used the prompt, not the skill file; the prompt left out "HOLD means stop" and the case-file step). Claude Code connected to `https://mcp.atlassian.com/forge/42bbe25d-58a7-4834-8068-7ad06b15bbcb` (a development install of the same app) through Atlassian's OAuth consent screen. Its prompt: "Fix Jira bug KAN-1 in this repository. Use the shakefix-gate MCP tools: call get-fix-scope for KAN-1 first, stay inside the allowed files, never edit a guard test, add a NEW regression test, then run git diff and call check-patch with the complete diff before you finish." It called `get-fix-scope`, fixed `CartItem.tsx`, wrote a new regression test, left the HOLD file (`ProductPrice.tsx`) alone, and sent its diff to `check-patch` (the new test was written, not run). The result was **ALLOW: "You may open the pull request."** Full transcript: [evidence/mcp-run-10dec/MCP_RUN.md](https://github.com/spacenos-cto/shakefix-jira/blob/main/evidence/mcp-run-10dec/MCP_RUN.md). That run used 2 of the 5 tools (`get-fix-scope`, `check-patch`) and showed only ALLOW; HOLD and BLOCK are covered by the labelled patches in PROOF.md.

## Best Agents

The **ShakeFix** Rovo agent (`rovo:agent`) answers "Who else hit KAN-1?", "Can this diff ship?" and "Draft the customer notice" using six `rovo:action` modules that any other agent can call as tools: `get-fix-scope`, `check-patch`, `find-silent-victims`, `draft-customer-notice`, `read-case-file` and `record-to-case-file`. The agent only explains: every verdict and count comes from the tool, and its prompt forbids calling a HOLD approved or sending a notice (drafts only). Proof: the `rovo:agent` and `action` modules in [manifest.yml](https://github.com/spacenos-cto/shakefix-jira/blob/main/manifest.yml), the agent's prompt in [resources/agent/prompt.txt](https://github.com/spacenos-cto/shakefix-jira/blob/main/resources/agent/prompt.txt), and a screenshot of the agent answering in Rovo chat ([4-ask-shakefix.jpg](https://github.com/spacenos-cto/shakefix-jira/blob/main/evidence/feature-tour-13dec/4-ask-shakefix.jpg)).

## Best apps with Teamwork Graph integration

A code owner list answers "whose file is this?". Teamwork Graph answers the question you actually have at 2 a.m.: **who can act on this now?** The **Who to call** tab reads, for each owner, `atlassianUserInTeams` (their team), `atlassianTeamMembers` (backups), and `atlassianUserWorkItems` with roles ASSIGNED and UPDATED over 30 days (current load). For the bug itself it reads `jiraWorkItemHierarchy` (linked work, such as the notice task and customer requests) and `jiraWorkItemDevelopmentArtifacts` (the fix's pull requests). Six read-only `read:graph:*` scopes, curated queries only, named operations (`shakefix_*`), every call as the user with the site's query context. Teamwork Graph sometimes answers HTTP 200 with an error or an empty list; ShakeFix turns those into a visible "partial data" note instead of claiming nobody owns the code (tested in `npm run smoke`). Code: [src/twg.js](https://github.com/spacenos-cto/shakefix-jira/blob/main/src/twg.js). On a brand-new site with no teams set up, Who to call falls back to the bug's assignee and reporter, and the partial-data note is expected.

## Best Marketplace published app

ShakeFix is submitted as a paid Marketplace app (Marketplace app 1264161343, review ticket ECOHELP-196863; the listing has been public since 21 Dec 2026: https://marketplace.atlassian.com/apps/1264161343), built as a separate Forge app from the same code with Marketplace licensing on.

- **One plan: every feature is free for up to 10 users**, then 20% of Jira's price ($1.94 per user per month for 1–100 users). No feature locks; a larger site without a subscription sees one clear message. The judges' install link has every feature.
- **Listing:** hero image, 3 highlights, 3 extra images, privacy statement and terms in the repository (`marketplace/`).
- **Privacy:** ShakeFix stores Atlassian account ids only, never names or emails, and reports them to Atlassian's personal data reporting API every week; closed accounts are erased (`src/privacy.js`, covered by the smoke test).

## No outbound calls, no LLM calls

The app makes no outbound calls and no language-model calls; every verdict is a Cypher query inside the Forge function, and the Rovo agent only explains. Forge's own eligibility check says the only thing keeping it out of the Runs on Atlassian program is the web trigger that receives shake reports; without the intake, it would qualify.
