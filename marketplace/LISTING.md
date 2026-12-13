# ShakeFix for Jira: Marketplace listing (source of truth for every listing field)

## App name
ShakeFix for Jira

## Tagline (short)
Gate AI-written fixes and find everyone who silently hit the bug.

## Summary
Before an AI fix merges, ShakeFix proves it only touches the screen the user reported, stops edits that reach other screens, and finds every user who saw the bug but never reported it, so your team can tell them. Every decision is a query on your code graph, not an AI guess.

## Highlights (3)

### 1. Gate every AI fix against the screen the user saw
A user reports a bug from the screen they are on. ShakeFix maps that screen through your code graph and decides, file by file, what a fix may touch: ALLOW (on the path), HOLD (shared with other screens: a person approves) or BLOCK (off the path). Readable rule cards explain each verdict; a blast radius map shows it. The same gate runs in Rovo, for coding agents over MCP, and as a Bitbucket merge check.
Image: highlight-1-gate.png

### 2. Find everyone who silently hit the bug
Most people who see a bug never report it. ShakeFix follows the broken code through every screen that draws it, to every session on the bad build, and accounts for every session it rules out. It drafts the notice for a person to review (never sent by the app) and lists who has not come back since the fix, so you can invite them back.
Image: highlight-2-victims.png

### 3. Triage, Autopilot and reports for leads
ShakeFix Triage ranks every reported bug worst first by a fixed rule (a wrong medication dose outranks a wrong price), with charts, a release pipeline that names the bottleneck, and a risk radar per bug. ShakeFix Autopilot sets policies and SLA deadlines with locked guardrails and an audit log of every action. A dashboard gadget and a weekly report keep managers informed.
Image: highlight-3-triage.png

## More details (full description)
AI coding agents now write many bug fixes. A fix can pass its test and still change a component that three other screens draw, and nobody asks who else saw the bug. ShakeFix for Jira closes both gaps, inside Jira.

**How it works**
- **Report from the screen.** Users shake the phone, press Ctrl+Shift+K or tap "Report a problem" (a two-line widget for your web app). The Jira issue arrives with the page, the components under their finger, the build, their words and an optional screenshot.
- **Fix scope.** From the screen the user saw, ShakeFix lists the only files a fix may touch and the tests that must stay green.
- **The gate.** Paste a diff, or let a coding agent check its own patch over MCP: each file is ALLOW, HOLD or BLOCK with the reason and the code path. HOLD is never treated as approved.
- **Silent victims.** Once a fix is allowed, ShakeFix finds every session on a bad build that drew the broken code, and explains every one it rules out.
- **Tell them, win them back.** A Jira task with a draft notice for a person to review, and a list of who has not returned since the fix.
- **Who to call.** Owners, their teams and current work from Teamwork Graph, and the fix's pull requests.
- **ShakeFix Triage and Autopilot.** Ranked queue, charts, release pipeline, risk radar, SLA deadlines, guardrails and an audit log.

**Connect your app**
Add one step to CI: it scans your Next.js or React TypeScript app with the TypeScript compiler and uploads only a map of file names, components, routes and test ids. No source code leaves your CI. Send page views from your analytics to enable the victim search on your own app.

**Trust**
- No outbound calls and no language-model calls: every verdict is a Cypher query run by an embedded graph database inside the Forge function.
- Read-only Teamwork Graph access, as the user. Nothing is sent to your users by the app.
- Open source: https://github.com/spacenos-cto/shakefix-jira

**One plan, every feature**
Every feature is free for sites with up to 10 users. Larger sites pay per user (free 30-day trial); there are no feature locks.

## Categories
Primary: Code review / Developer tools. Secondary: IT & helpdesk (bug triage), Project management.

## Keywords
AI code review, bug triage, AI agents, MCP, Rovo, blast radius, impact analysis, regression, release risk, customer notification, Bitbucket merge check

## Links
- Documentation: https://github.com/spacenos-cto/shakefix-jira#readme
- Support (issues): https://github.com/spacenos-cto/shakefix-jira/issues
- Support email: cto@spacenos.com
- Privacy policy: https://github.com/spacenos-cto/shakefix-jira/blob/main/marketplace/PRIVACY.md
- End-user agreement: Atlassian's standard customizable end-user agreement (select it in the listing)

## Pricing (proposal)
Every feature free for up to 10 users; 11+ users pay 20% of Jira's price per user per month ($1.94 at 1–100 users), paid via Atlassian.

## Privacy & Security tab answers
- **Where data is stored:** only in Atlassian's Forge storage for your site (Forge KVS and Jira issue properties). No other storage.
- **Data egress:** none. The app makes no outbound calls. The only inbound endpoint is the web trigger that receives bug reports, code maps, sessions and return activity, protected by keys an admin creates.
- **Personal data:** Atlassian account ids (code owners chosen by an admin; the users who act); the user ids and session ids a team uploads from its own analytics (internal ids only: uploads that look like email addresses are refused); the reporter's words and optional screenshot (stored as a Jira attachment).
- **Retention:** data stays until the issue, the app's storage or the app is removed; uninstalling removes the app's Forge storage.
- **Logging:** an audit log of ShakeFix actions (last 300) in the app's storage.
- **Data residency:** Forge-hosted storage; follows Forge's data residency support.

## Scopes and why (for the review form)
- `read:jira-work`: read the issue, its shake (issue property) and linked work.
- `write:jira-work`: create the notice, win-back and weekly report tasks, link them, post the verdict as a comment, attach the report's screenshot.
- `storage:app`: gate results, victim searches, code maps, settings and the audit log.
- `read:graph:user:atlassian`, `read:graph:team:atlassian`, `read:graph:issue:jira`, `read:graph:issue-status:jira`, `read:graph:pull-request:external`, `read:graph:repository:external`: "Who to call" (owners' teams, current work, linked work and the fix's pull requests), read-only, as the user.
- Remote hosts: none.


## After approval: make the latest version public with the full listing (v2 images)

Atlassian locks the listing while the app is in review, and the partner preview shows the newest private version (empty). Once approved:
1. Versions → Create version → Forge app → the latest build → **Next: Make public**.
2. **Highlights** (1840×900, in `marketplace/images/v2/`):
   - `highlight-1-gate.png`: **Stop AI fixes from breaking other screens.** Every proposed fix is checked against your code graph, file by file, before it merges: ALLOW on the reported path, HOLD if other screens share the file, BLOCK if it misses the screen.
   - `highlight-2-victims.png`: **554 saw the bug. One reported it.** ShakeFix finds every user who hit the broken screen, explains every session it rules out, and drafts the notice for a person to review. It never sends anything itself.
   - `highlight-3-triage.png`: **One queue. Worst first. On Autopilot.** Every reported bug ranked by a fixed rule, the one thing to do next, SLA deadlines, locked guardrails, an audit log, a dashboard gadget and a weekly report.
3. **Hero** (960×600): `hero-960x600.png`.
4. **More images**: `gallery-4-map.png` (See exactly what a fix reaches), `gallery-5-radar.png` (Risk, scored by a rule), `gallery-6-pipeline.png` (Where your release is stuck), `gallery-7-guardrails.png` (Guardrails no setting can turn off), `gallery-8-setup.png` (Set up in 4 steps).
5. **More details**: use the "One plan" wording: every feature is free for up to 10 users; larger sites pay per user (free 30-day trial).
6. **Links**: documentation https://spacenos-cto.github.io/shakefix-jira/ · support https://github.com/spacenos-cto/shakefix-jira/issues · privacy PRIVACY.md · security https://github.com/spacenos-cto/shakefix-jira/security/policy
