# Devpost form answers: ShakeFix for Jira (paste each block into its field)

## 1. Installation link for judges

https://developer.atlassian.com/console/install/42bbe25d-58a7-4834-8068-7ad06b15bbcb?signature=AYABeEQvdrG0kVAGIrynz6W0nwkAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucB3I2gYt4Y0TIU2%2FRqayhWyAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDM6tI24RduuLYSb7pQIBEIA7w4Rr7%2Ba8Ift8pybNLzmtFGjiIQ7%2B351lwODL3%2BBbQ%2BjfT%2B9AxzYXYxEX8lgRGB6hHP2cmPwnGi%2B0zpgAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgFzNrSGUkn4RvWiasUAy983AAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMZsBmTbdoGc3KWOwpAgEQgDvcraGbYqsrP1LawWDoXauRPkz0s3niACh%2BTyVBIGZY%2B637tEo6NpPH73n7Oa91J2iAa7ct5nVGO%2Byl6wAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAUWaliprKOHhCn%2FnY3xjY1MAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAyLc8uV9ZDfTScHiHgCARCAO5pSZmM4I11WcmXSHbZj1thNSf2d%2BtM6zJuWLjzjltA5ykEeO21H8Yo4N4BkeE0DDQR%2FmUfTPFJTK6evAgAAAAAMAAAQAAAAAAAAAAAAAAAAAIr14M%2BfcGIwdpq0Y7ip0y%2F%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADKNcFqssnwX3zCRLOgubHHMdnXCs7pUh0V9Lo3fTLivYyTXQw5cdTxj83Xxt6qNQ94WsPSPva%2F15e%2F8LbZEpLXRlVs%3D&product=jira

## 2. Testing instructions or credentials

No credentials needed. Requirements: any Atlassian Cloud site with Jira. Rovo must be enabled for the Rovo agent and the MCP tools; Teamwork Graph for the "Who to call" context. Everything else works without them. The app makes no outbound calls, needs no API keys and has no paid features for sites up to 10 users (the judges' link has every feature).

1. Install from the installation link on your Jira site.
2. In any project's sidebar open **ShakeFix Triage** → **Load the 3 demo bugs** (one click: the patient-portal dose bug and two shop bugs, each with its shake). The queue ranks them worst first. At the top, **Your Jira, last 90 days** counts the people who opened each broken screen and never reported it (demo sessions are simulated), and shows 3 bugs, 3,212 people (if it still shows 0, click **Scan again**). **Bugs nobody filed** checks every screen and release for sudden drop-offs once you upload your own sessions; on the demo it explains how to connect them.
3. Open the top one (the medication list). On a new issue Jira shows app panels after one click: **View app actions** (the apps button next to the title) → **ShakeFix**. Tabs: **Fix it safely · Who it hurt · Case file · Who to call · Proof**. Under Fix it safely, **What a fix may touch**: 2 files.
4. **Fix it safely**: pick R04 (BLOCK: the agent also rewrote its own CLAUDE.md, hiding 2 invisible characters), R03 (BLOCK: a drive-by edit to another screen), R02 (HOLD: no regression test), then R01 (ALLOW). Once Who it hurt has run, each verdict shows a **Backtest** (R01 reaches all 554; a pasted patch that edits only `src/pages/health-record/Medications.tsx` reaches 0 of 554; a one-line patch: `--- a/src/pages/health-record/Medications.tsx` / `+++ b/src/pages/health-record/Medications.tsx` / `@@ -1,1 +1,1 @@` / `-// medication list` / `+// medication list (dose shown as prescribed)`, each on its own line) and the **review weight** (2 different people sign off).
5. **Who it hurt** (open it right after R01 and keep it open; a progress bar counts 3,000 sessions, about 30 s) → 554 patients, the clock (20.9 an hour) and **Before → after** (554 → 0) → **Create a task**. Then **Read back and close**: type a wrong count first (refused), then 554 and 2.5 mg; the notice task closes with a comment naming you. Then **Publish a harm receipt** → **Open the receipt**: a public signed page showing 554 told. Back on **ShakeFix Triage**, the row now shows the notice task. Click **Map** on the shop bug to see the blast radius map: the shared ProductPrice file (HOLD) and the 3 other screens it draws. Click **Ask** on any row: Rovo chat opens with the ShakeFix agent and the right question. In the patient-portal issue, at the bottom of **Who it hurt**, **Win them back** lists the patients who have not returned since the fix (simulated activity) and drafts the message. Optional: add the **ShakeFix: who still needs telling** gadget to any Jira dashboard.
6. **Fix collision** (optional): on the cart bug gate P03, then on the order-page bug gate Q02. Both edit the shared ProductPrice component, so both go to HOLD and each names the other.
7. Rovo chat → **ShakeFix** agent → "Who else hit <issue key>?"
8. MCP (optional): a site admin turns on the tools under Atlassian Administration → Apps → Sites → Connected apps → ShakeFix for Jira. Then run `claude mcp add --transport http shakefix https://mcp.atlassian.com/forge/42bbe25d-58a7-4834-8068-7ad06b15bbcb`.

9. Settings (optional, Jira admin): Settings ⚙ → Apps → **ShakeFix settings** shows the setup checklist: connect your own repo (one CI step uploads only a map of names and routes), the shake widget for your web app, code owners, and the weekly report.

If anything does not appear: on a new issue, Jira shows app panels only after one click on "View app actions" (the apps button next to the issue title) → ShakeFix.

## 3. App ID (Developer Console)

ari:cloud:ecosystem::app/42bbe25d-58a7-4834-8068-7ad06b15bbcb

(If the field wants only the short ID: 42bbe25d-58a7-4834-8068-7ad06b15bbcb)

## 4. How the project meets the main technology requirement

ShakeFix is built entirely on Atlassian Forge (manifest with 10 module types, UI Kit, Forge KVS, web trigger, scheduled trigger, Forge functions) and integrates with four Atlassian products and capabilities:

- **Jira**: the issue panel (fix scope, the gate, silent victims, who to call), a project page (ShakeFix Triage), a global page (ShakeFix Autopilot), a dashboard gadget and an admin settings page. It reads issues and issue properties and creates linked notice, win-back and weekly-report tasks, all as the signed-in user.
- **Rovo**: a `rovo:agent` (ShakeFix) with six reusable `rovo:action` tools (get-fix-scope, check-patch, find-silent-victims, draft-customer-notice, read-case-file, record-to-case-file), and a `rovo:mcp` server (five of them) so third-party coding agents such as Claude Code call the same tools before they edit and before they finish.
- **Teamwork Graph**: six read-only `read:graph:*` scopes with curated queries for "Who to call": the owner's team, backups, current workload, the bug's linked work and its fix pull requests.
- **Bitbucket**: a companion Forge app runs the same gate as a merge check on every pull request (ALLOW passes; HOLD and BLOCK fail with the reason and the code path; on Bitbucket's free plan a failed check only warns and cannot stop the merge).

The decisions run inside the Forge function: an embedded graph database (Relate, WebAssembly) answers Cypher queries on a code graph of the app. No outbound calls, no language-model calls.

## 5. Category

Apps for Software Teams

## 6. Why this track

ShakeFix is built for software teams at the moment AI coding agents change how bugs get fixed. Developers and AI agents use it to keep a fix inside the screen the user reported; QA and release managers use Triage and Autopilot to rank bugs, set deadlines and audit every action; and the team uses the silent-victim search to tell every affected user, not only the one who reported it. Every feature lives in Jira, Rovo and Bitbucket, where software teams already work.

## 7. Bonus prize

Primary: **Best app with Atlassian MCP**. (If the form allows more than one, also tick Best Agents, Best apps with Teamwork Graph integration and Best Marketplace published app; the write-up for each is in "About the project".)

## 8. Best Marketplace published app URL

https://ecosystem.atlassian.net/browse/ECOHELP-196863

Listing page (public since 21 Dec 2026): https://marketplace.atlassian.com/apps/1264161343 (Marketplace app 1264161343, submitted for listing on 13 Dec 2026).

## 9. Experience building with Forge

**What worked well:** UI Kit made the app feel native in Jira from day one, and design tokens kept every page consistent with Jira's own look. Rovo actions are reusable: the same actions power the Rovo agent and the `rovo:mcp` server, so a coding agent and a person in Jira get the same answer. Forge KVS, web triggers, scheduled triggers and `forge deploy` were reliable, and the Teamwork Graph curated queries gave us team and workload context without any extra service.

**What we struggled with:** the 25-second function limit (loading 4,000 sessions into our graph takes about 19 s, so we split the victim search into resumable chunks with progress in KVS); our first attempt with the async events queue returned HTTP 400 on every push; `rovo:mcp` is in preview and has a known issue for apps installed in both Jira and Confluence; Teamwork Graph sometimes answers HTTP 200 with an error inside, which we had to detect; UI Kit allows one Frame per module and no custom chart colours; and the licence context is absent on development and install-link installs, which makes testing paid behaviour harder.

**What we would improve:** longer function timeouts (or a first-class long-running job), chart colour control in UI Kit, a clearer error model for Teamwork Graph, and a way to test Marketplace licence states locally.

## 10. AI tools used

Claude Code (Anthropic) helped write and test the code and the docs, under our direction. ElevenLabs generated the video voiceover from our own script, in our own cloned voice. The design, the labels on every test patch (written before the gate ran), the proof and every number in this entry are checked by `npm run proof` and `npm run smoke`, which anyone can run. The app itself calls no AI model: every verdict is a Cypher query run inside the Forge function.

## 11. How much did this hackathon help you develop new skills?

A lot. It was our first Forge app at this depth: UI Kit and Frames, Rovo agents and actions, `rovo:mcp`, Teamwork Graph queries, Forge storage, web and scheduled triggers, personal data reporting, and the full Marketplace path (partner profile, verification, listing, pricing, privacy questionnaire). We also learned to run a graph database compiled to WebAssembly inside a serverless function.

## 12. How likely are you to use Forge / Atlassian again?

Very likely. ShakeFix is submitted to the Atlassian Marketplace as a paid app, so we will keep building on Forge, Jira, Rovo and Bitbucket after the hackathon.

## 13. Describe your contribution (solo)

I built ShakeFix for Jira alone: the idea (it began with my friend Margaret's wrong warfarin dose), the Forge app and its 10 module types, the code-graph engine and every Cypher rule, the two demo apps and their bugs, the 19 hand-labelled test patches (labelled before the gate ran), the proof and smoke tests, the Bitbucket merge check, the MCP run with Claude Code, the backtest on 24 real AI-agent pull requests, the Marketplace listing, the website and the video. Claude Code helped write and test code under my direction; ElevenLabs voiced the video in my own cloned voice.

## 14. Elevator pitch / tagline (≤ 200 characters)

A friend's patient portal showed her 3 mg of warfarin, not 2.5. ShakeFix finds everyone else who saw a bug (554 in our demo) and stops AI fixes from breaking more.

