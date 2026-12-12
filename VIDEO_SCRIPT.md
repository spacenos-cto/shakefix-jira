# VIDEO SCRIPT: ShakeFix for Jira — "The 1,450" (target 3:20, hard limit under 5:00)

Format taken from Devpost's demo-video guide and its winning examples: **MyFixam** (a human story, the app arrives as the rescue), **Tailored Labs** (an emotional open, then the reveal), **Polyfork** (a bold claim on screen in the first seconds, numbers with a visible failure, "runs unattended, never unsupervised", ends on proof). Plus our retention hooks: result first, break a belief, a mid-video re-hook.

**Rules:** hook in the first 5 s; the app on screen by 0:10; who and what by 0:30; every judging criterion and bonus gets a captioned moment; one honest failure on screen; end on proof, not "thanks for watching". Captions throughout (works on mute). Margaret is an illustrative customer; say so in the end card. Sessions are simulated; say so once.

## The story in one line

One customer reported a wrong price. 1,450 others saw it and said nothing. An AI was about to "fix" it and break three more screens. ShakeFix stops the bad fix and finds every one of the 1,450.

## Script

| # | Time | Picture | Voice (caption) |
|---|---|---|---|
| **HOOK** | 0:00–0:05 | Black. One cart line fades in: **Starsense Explorer … $350.95**, circled red. Then big text: **"1 person reported this. 1,450 didn't."** | "One person reported this bug. Fourteen hundred and fifty didn't." |
| 1 Story | 0:05–0:10 | Phone mockup: the product page **$349.95**, swipe to the cart **$350.95**. A hand shakes the phone; a small "Report a problem" sheet; she types "it should be $349.95". | "Margaret noticed. Her cart said a dollar more than the shelf price." |
| 2 Product | 0:10–0:20 | Cut to Jira **KAN-1**, her words as the title. The ShakeFix panel opens: tiles **7 files · ALLOW · 1,450 · KAN-2**. | "Her shake lands in Jira with the screen she saw, what she pointed at, and the build. This is ShakeFix, a Forge app for software teams." |
| 3 Who/what | 0:20–0:30 | Caption on the panel: **"Before an AI fix merges, ShakeFix proves it only touches the broken screen, and lists every customer who silently hit the bug."** | "Two things go wrong after a bug like this. And everyone worries about the wrong one." |
| **RE-HOOK** (break a belief) | 0:30–0:40 | Split screen: left "The fix" (green tick), right "The people" (a crowd of 1,450 dots, grey). | "Everyone thinks the hard part is fixing the bug. It isn't. The hard part is the fix that breaks something else, and the people nobody tells." |
| 4 Scope (Tech) | 0:40–1:00 | **Fix scope (7)** tab. Zoom `ProductPrice.tsx` → **HOLD, also drawn on 3 screens**. Guard test `Checkout.cy.ts`. Small caption: "Cypher on the shop's real code graph, inside the Forge function". | "ShakeFix maps the shop's real code inside Jira. A fix may touch these seven files. This one is shared by three other screens, so a person decides. These tests may not be touched." |
| 5 The bad fix (failure on screen) | 1:00–1:30 | **Gate a patch**: P07 → **BLOCK** with the path "cart → Layout → Header → CurrencySwitcher"; P03 → **HOLD**; P01 → **ALLOW**. | "An AI wrote three fixes. One sneaks in a change nobody asked for: blocked, and here is the path that proves it. One changes the shared price formatter. Its test passes. It would break three screens: held for a person. The real fix, with a new test: allowed." |
| 6 MCP (bonus) | 1:30–1:50 | Caption **"Best app with Atlassian MCP"**. Claude Code terminal: "Fix Jira bug KAN-1" → `get-fix-scope` → edit → `check-patch` → **"ALLOW: You may open the pull request."** | "Coding agents ask Jira for permission first. Claude Code called ShakeFix over MCP before it edited and before it finished." |
| 7 Bitbucket | 1:50–2:00 | Bitbucket PR #1: check **Did not pass: BLOCK**, then **Passed: ALLOW** (evidence/bitbucket-pr-12dec). | "And on every pull request, the same gate." |
| 8 The 1,450 (Impact, the turn) | 2:00–2:30 | **Silent victims** tab. The number counts up to **1,450**. Impact window b2 → b3. **Ruled out, and why**: all 4,000 accounted for. Then 3 rows of the victim table: names as session ids, "$350.95 shown, $349.95 right". | "Now the question nobody asks: who else saw it? The fix tells ShakeFix which function broke. It follows it to every screen that draws it, every session on the bad build, and replays the fix on what each person saw. Fourteen hundred and fifty people. Zero false alarms. Log search would have blamed eight hundred and five who never saw it." |
| 9 Who to call (Teamwork Graph bonus) | 2:30–2:45 | Caption **"Teamwork Graph"**. **Who to call** tab: you, team **Storefront Web**, **6 open work items**, fix PR **"KAN-1: fix cart line rounding · OPEN"**. | "Who can act on this right now? Teamwork Graph shows the owner's team, how busy they are, and the fix already in review." |
| 10 Human in the loop (Agents bonus) | 2:45–3:00 | Click **I checked this: record the evidence** → comment with your name. **KAN-2: Tell 1,450 customers**, draft notice visible. Caption **"Best Agents"** over the Rovo agent answering "Who else hit KAN-1?". | "AI proposes. The graph decides. A person approves. The evidence is recorded with their name, and the Rovo agent drafts the note. It never sends it." |
| 11 Proof | 3:00–3:12 | Quick cuts: PROOF.md **18/18**, a second bug (KAN-6, order page, **290**), MISSES.md heading "6 of 10 real fixes reach too wide". | "Every number here is checked by one command. A second bug on a second screen: 290 more, found the same way. And we publish where it falls short." |
| **CLOSE** (callback) | 3:12–3:20 | Phone mockup again: a message arrives for Margaret: "You were charged the right price. We fixed the display. Thank you for telling us." Then end card: **ShakeFix for Jira** · install link · "Margaret is illustrative; sessions are simulated." | "Margaret got an answer. So did the fourteen hundred and fifty who never asked." |

## How each judging criterion is shown

| Criterion (20% each) | Where |
|---|---|
| Technological implementation | Scenes 4, 5, 8: code graph inside Forge, verdicts with paths, every session accounted for; two bugs, not one demo path (scene 11) |
| Design | Scene 2 (header tiles, tracker), every tab shown clean, one click per step |
| Potential impact | Hook + scenes 8 and CLOSE: real audience (shop teams and their customers), concrete number, the notice task |
| Innovation | Re-hook + scene 8: nobody else counts silent victims with a measured miss rate |
| Presentation | Story arc, captions, under 3:30, ends on proof |
| Bonuses | MCP (scene 6), Teamwork Graph (scene 9), Agents (scene 10) |

## Production

1. **Screens:** KAN-1 and KAN-6 panels, every tab, the gate verdicts; Bitbucket screenshots; the Claude Code transcript; PROOF.md and MISSES.md on GitHub.
2. **Story shots (hook, scenes 1 and CLOSE):** a phone-frame mockup made in HTML (the cart and product page from the real shop screenshots, the shake sheet, the closing message), animated with HyperFrames and rendered on this PC, free.
3. **Voice:** your own voice (best for "Tailored Labs" warmth), or captions only. A paid AI voice needs your yes first.
4. **Music:** none, or a royalty-free track with its licence.
5. **Ship early:** upload a one-take version to YouTube as Public as soon as it exists, then replace it with the polished cut before 23 Dec 01:30 IST.

## Checklist

- [ ] Hook in the first 5 s; app on screen by 0:10; who/what by 0:30
- [ ] One failure on screen (BLOCK with its path; published misses)
- [ ] Bonus captions: Best app with Atlassian MCP, Teamwork Graph, Best Agents
- [ ] Says once: Margaret is illustrative, sessions are simulated
- [ ] Under 5:00 (aim 3:20); no speed-up audio
- [ ] No third-party logos or music without permission
- [ ] YouTube Public; link in DEVPOST.md; plays in a logged-out window
