# VIDEO SCRIPT v2: "554 patients" (target 4:00, hard limit under 5:00)

Format from Devpost's demo-video guide and its winners (MyFixam: a human story, the app as the rescue; Polyfork: a bold claim at 0:00, numbers with a visible failure, "unattended, never unsupervised", ends on proof). Captions only (no voice, no music, by choice). Margaret and all patients are illustrative and simulated; the apps and the code are real. Say so on screen once, early and at the end.

**Every jury question gets a captioned beat:** what it is (USP), who it is for, how teams do it today, what it saves, how big the problem is, why now, how teams get it, is it production-grade, how it works (Relate), bonuses (MCP, Teamwork Graph, Agents).

| # | Time | Picture | Caption (no voice) |
|---|---|---|---|
| **HOOK** | 0:00–0:05 | A patient-portal medication list. "Warfarin sodium — **3 mg**", circled. | "Her doctor prescribed 2.5 mg." |
| 1 Story | 0:05–0:15 | Phone: Foo Medical patient portal, medication list. Margaret, 78, on a blood thinner. She shakes the phone; "Report a problem: my list says 3 mg, my doctor said 2.5." | "Margaret noticed. She reported it." |
| 2 The silent ones | 0:15–0:22 | The real ShakeFix panel in Jira (KAN-7) behind a count-up to **554** (the app on screen within the first 20 s). Then: "77 saw warfarin as 3 mg · 60 saw levothyroxine as 0 mg · 29 saw digoxin as 0 mg". | "ShakeFix found 554 other patients who saw a wrong dose. None reported it." |
| 3 How teams handle it today | 0:22–0:40 | Three short cards in sequence (not side by side): ticket → an AI writes the fix → its test passes → it ships. Then "Who else saw it? Search the logs: flags hundreds who didn't. Or nobody is told." | "Today: an AI fixes the bug, the test passes, it ships. Nobody asks who else saw it." |
| 4 How big | 0:40–0:50 | Two sourced numbers: "Only 16–29% of users report a bug (Amplitude; SurveyMonkey/Retail Dive)". "AI-written pull requests: 1.7× more major issues (CodeRabbit, Dec 2025)". | "Most people who hit a bug never tell you. More code is now written by AI." |
| 5 Why now | 0:50–1:00 | "9 December 2026: the EU's new Product Liability Directive treats software as a product." Small: "Directive (EU) 2024/2853 · not legal advice". | "From this month, 'which patients were affected, and when?' needs an answer." |
| 6 What it is (USP) | 1:00–1:10 | Statement card. | "ShakeFix for Jira: before an AI fix merges, it proves the fix only touches the broken screen, and finds everyone who silently hit the bug." |
| 7 In Jira | 1:10–1:25 | KAN-7 opens: the patient's words, header tiles, progress tracker. Caption "Forge app · Jira issue panel". | "Her report lands in Jira with the screen, the build and her words." |
| 8 Scope | 1:25–1:35 | Fix scope (2): Medications.tsx, DoseText.tsx. | "A fix may touch these 2 files. Nothing else on the site." |
| 9 Gate (failure shown) | 1:35–2:00 | R03 **BLOCK** (a drive-by edit to the Vaccines screen) → R02 **HOLD** (right fix, no test) → R01 **ALLOW**. | "An AI wrote three fixes. Off-path change: blocked. No test: a person decides. The real fix with a test: allowed." |
| 10 MCP (bonus) | 2:00–2:12 | Claude Code terminal: get-fix-scope → edit → check-patch → ALLOW. Caption "Best app with Atlassian MCP". | "Coding agents ask Jira first, over MCP." |
| 11 The 554 | 2:12–2:35 | Silent victims (554): ruled-out table (all 3,000 sessions accounted for), the dose list, the draft notice for a clinician ("keep taking your prescribed dose"; never sent). | "Every patient session on the bad build, replayed. 554 found. 0 false alarms. A clinician reviews the note before anyone is told." |
| 12 Who to call (bonus) | 2:35–2:47 | Who to call: team, open work, fix PR (Teamwork Graph). | "Teamwork Graph: who can act on this right now." |
| 13 Agent (bonus) | 2:47–2:57 | Rovo chat: the ShakeFix agent answers, refuses to judge a fix it hasn't seen. Caption "Best Agents". | "The Rovo agent explains. It never invents a verdict." |
| 14 How it works (Relate) | 2:57–3:10 | Diagram: code graph (screens → components → functions) + sessions, inside the Forge function. "Relate: an embedded graph database. Every verdict is a Cypher query. No outbound calls. No LLM." | "No AI decides. A graph does." |
| 15 How teams get it | 3:10–3:25 | Settings → Connect your repo (key, one GitHub step). CLI output: "31 screens, 45 components". | "Install from the link. Add one CI step. No source code leaves your CI." |
| 16 Same engine, second app | 3:25–3:35 | The shop: cart 1,450, order page 290. | "The same engine on a shop: 1,450 and 290 more." |
| 17 Proof + misses | 3:35–3:50 | "23/23 checks · 18/18 patches · 554/554 · 1,450/1,450 · 290/290". "Published miss: 6 of 10 real human fixes reach too wide, so they go to a person." | "Every number is checked by one command. Our misses are published." |
| **CLOSE** | 3:50–4:05 | Margaret's phone: "Your dose is 2.5 mg, as prescribed. Our app showed it wrong. We've fixed it." End card: ShakeFix for Jira · Forge · Jira · Rovo · rovo:mcp · Teamwork Graph · Bitbucket · Relate. "Margaret and all patients are illustrative; sessions are simulated; the code is real." | "Margaret got an answer. So did 554 others." |

## Captures still needed (Chrome must be visible)

KAN-7: header, Fix scope, gate R03/R02/R01, Silent victims (top, dose rows, notice), notice task, Who to call; Settings → Connect your repo; Rovo chat on KAN-7. Already captured: KAN-1 shop shots, Bitbucket, Rovo on KAN-1, MCP transcript.

## Checklist

- [ ] Hook in 5 s; app on screen by 1:10 at the latest (story first, as in MyFixam); who/what by 1:10
- [ ] Sources on screen for every outside number; EU line says "not legal advice"
- [ ] "Illustrative / simulated" said at the start and the end
- [ ] Bonus captions: MCP, Teamwork Graph, Best Agents
- [ ] Under 5:00
