# Devpost form answers: ShakeFix for Jira (paste each block into its field)

## 1. Installation link for judges

https://developer.atlassian.com/console/install/42bbe25d-58a7-4834-8068-7ad06b15bbcb?signature=AYABeEQvdrG0kVAGIrynz6W0nwkAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucB3I2gYt4Y0TIU2%2FRqayhWyAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDM6tI24RduuLYSb7pQIBEIA7w4Rr7%2Ba8Ift8pybNLzmtFGjiIQ7%2B351lwODL3%2BBbQ%2BjfT%2B9AxzYXYxEX8lgRGB6hHP2cmPwnGi%2B0zpgAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgFzNrSGUkn4RvWiasUAy983AAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMZsBmTbdoGc3KWOwpAgEQgDvcraGbYqsrP1LawWDoXauRPkz0s3niACh%2BTyVBIGZY%2B637tEo6NpPH73n7Oa91J2iAa7ct5nVGO%2Byl6wAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAUWaliprKOHhCn%2FnY3xjY1MAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAyLc8uV9ZDfTScHiHgCARCAO5pSZmM4I11WcmXSHbZj1thNSf2d%2BtM6zJuWLjzjltA5ykEeO21H8Yo4N4BkeE0DDQR%2FmUfTPFJTK6evAgAAAAAMAAAQAAAAAAAAAAAAAAAAAIr14M%2BfcGIwdpq0Y7ip0y%2F%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADKNcFqssnwX3zCRLOgubHHMdnXCs7pUh0V9Lo3fTLivYyTXQw5cdTxj83Xxt6qNQ94WsPSPva%2F15e%2F8LbZEpLXRlVs%3D&product=jira

## 2. Testing instructions or credentials

No credentials needed. Requirements: any Atlassian Cloud site with Jira. Rovo must be enabled for the Rovo agent and the MCP tools; Teamwork Graph for the "Who to call" context. Everything else works without them. The app makes no outbound calls, needs no API keys and is free, with every feature, for sites up to 10 users (the judges' link has every feature).

1. Install from the installation link on your Jira site.
2. In any project's sidebar open **ShakeFix Triage** → **Load the 3 demo bugs**. The 90-day card then shows 3 bugs and up to 3,212 people who opened a broken screen and never reported it (a screen-level upper bound; simulated sessions; if it still shows 0, click **Scan again**).
3. Open the top bug (the medication list) → **View app actions** (the apps button next to the title) → **ShakeFix**. Tabs: Fix it safely · Who it hurt · Case file · Who to call · Proof.
4. **Fix it safely**: pick R04, R03, R02, then R01 → **Check this patch**. You see BLOCK (a sample patch where the agent rewrites its own CLAUDE.md with 2 hidden characters), BLOCK (an extra edit to the Vaccines screen), HOLD (no regression test), then ALLOW.
5. Open **Who it hurt** right after R01 and keep it open (a progress bar counts 3,000 sessions, about 30 s): 554 patients, the clock (20.9 an hour) and Before → after (554 → 0). Turn on **Show the evidence**: every one of the 3,000 sessions accounted for.
6. **Create a task to tell 554 patients** → **Read back and close**: type a wrong count first (refused), then 554 and 2.5 mg. The task closes with a comment naming you.
7. Scroll up in **Who it hurt** to *Harm receipt* → **Publish a harm receipt** (or **Update the receipt**) → **Open the receipt**: a public signed page showing 554 told.

Optional:
- Shop: open the cart bug → P07, P03, P01 → BLOCK, HOLD, ALLOW, and 1,450 customers. Fix collision: gate P03 on the cart bug, then Q02 on the order-page bug; both go to HOLD and name each other.
- Triage: **Map** draws a bug's blast radius; **Ask** (on Rovo sites) opens Rovo chat with the ShakeFix agent.
- Backtest: in **Fix it safely**, clear the sample-patch picker (×), paste the 5-line patch from the About page ("Reach check") and check it; it reaches 0 of 554. Pick R01 again afterwards.
- Rovo chat → **ShakeFix** agent → "Who else hit KAN-1?" (use the key of the bug you loaded)
- MCP: a site admin turns on the tools under Atlassian Administration → Apps → Sites → Connected apps → ShakeFix for Jira, then runs `claude mcp add --transport http shakefix https://mcp.atlassian.com/forge/42bbe25d-58a7-4834-8068-7ad06b15bbcb`.
- Settings (Jira admin): Settings ⚙ → Apps → **ShakeFix settings** shows the setup checklist (connect your repo, the shake widget, code owners, the weekly report).

If anything does not appear: on a new issue, Jira shows app panels only after one click on "View app actions" (the apps button next to the issue title) → ShakeFix.

## 3. App ID (Developer Console)

ari:cloud:ecosystem::app/42bbe25d-58a7-4834-8068-7ad06b15bbcb

(If the field wants only the short ID: 42bbe25d-58a7-4834-8068-7ad06b15bbcb)

## 4. How the project meets the main technology requirement

ShakeFix is built entirely on Atlassian Forge (manifest with 10 module types, UI Kit, Forge KVS, web trigger, scheduled trigger, Forge functions) and integrates with four Atlassian products and capabilities:

- **Jira**: the issue panel (fix scope, the gate, silent victims, who to call), a project page (ShakeFix Triage), a global page (ShakeFix Autopilot), a dashboard gadget and an admin settings page. It reads issues and issue properties and creates linked notice, win-back and weekly-report tasks, all as the signed-in user.
- **Rovo**: a `rovo:agent` (ShakeFix) with six reusable `action` tools (Rovo actions) (get-fix-scope, check-patch, find-silent-victims, draft-customer-notice, read-case-file, record-to-case-file), and a `rovo:mcp` server (five of them) so third-party coding agents such as Claude Code call the same tools before they edit and before they finish.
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

(Submitted for listing on 13 Dec 2026, Marketplace app 1264161343, still in review. The ticket is visible only to our partner account. Its listing page will be https://marketplace.atlassian.com/apps/1264161343 once approved.)

## 9. Experience building with Forge

**What worked well:** UI Kit made the app feel native in Jira from day one, and design tokens kept every page consistent with Jira's own look. Rovo actions are reusable: the same actions power the Rovo agent and the `rovo:mcp` server, so a coding agent and a person in Jira get the same answer. Forge KVS, web triggers, scheduled triggers and `forge deploy` were reliable, and the Teamwork Graph curated queries gave us team and workload context without any extra service.

**What we struggled with:** the 25-second function limit (loading 4,000 sessions into our graph takes about 19 s, so we split the victim search into resumable chunks with progress in KVS); our first attempt with the async events queue returned HTTP 400 on every push; `rovo:mcp` is in preview and has a known issue for apps installed in both Jira and Confluence; Teamwork Graph sometimes answers HTTP 200 with an error inside, which we had to detect; UI Kit allows one Frame per module and no custom chart colours; and the licence context is absent on development and install-link installs, which makes testing paid behaviour harder.

**What we would improve:** longer function timeouts (or a first-class long-running job), chart colour control in UI Kit, a clearer error model for Teamwork Graph, and a way to test Marketplace licence states locally.

## 10. AI tools used

Claude Code (Anthropic) helped write and test the code and the docs, under our direction. ElevenLabs generated the video voiceover from our own script, in our own cloned voice. The design, the labels on the test patches (the 12 cart patches written before the gate ran), the proof and the numbers in this entry are checked by `npm run proof` and `npm run smoke` (the 90-day screen-level count of 3,212 comes from the app's own scan), which anyone can run. The app itself calls no AI model: every verdict is a Cypher query run inside the Forge function.

## 11. How much did this hackathon help you develop new skills?

A lot. It was our first Forge app at this depth: UI Kit and Frames, Rovo agents and actions, `rovo:mcp`, Teamwork Graph queries, Forge storage, web and scheduled triggers, personal data reporting, and the full Marketplace path (partner profile, verification, listing, pricing, privacy questionnaire). We also learned to run a graph database compiled to WebAssembly inside a serverless function.

## 12. How likely are you to use Forge / Atlassian again?

Very likely. ShakeFix is submitted to the Atlassian Marketplace as a paid app, so we will keep building on Forge, Jira, Rovo and Bitbucket after the hackathon.

## 13. Describe your contribution (solo)

I built ShakeFix for Jira alone: the idea (it began with my friend Margaret's wrong warfarin dose), the Forge app and its 10 module types, the code-graph engine and every Cypher rule, the two demo apps and their bugs, the 19 hand-labelled test patches (the 12 cart patches were labelled before the gate ran), the proof and smoke tests, the Bitbucket merge check, the MCP run with Claude Code, the backtest on 24 real AI-agent pull requests, the Marketplace submission, the website and the video.

## 14. Elevator pitch / tagline (≤ 200 characters)

A friend's patient portal showed her 3 mg of warfarin, not 2.5 mg. ShakeFix for Jira finds everyone else the bug hurt (554 in our demo) and holds risky AI fixes for a person to check.

