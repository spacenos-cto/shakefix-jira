# VIDEO SCRIPT: ShakeFix for Jira (target 3:00, hard limit under 5:00)

Record on the developer site after DEPLOY.md §3. Screen recording + your voice (or captions only). English captions throughout so it works on mute. No music unless it is royalty-free and you have the licence. Upload to YouTube as **Public**.

| # | Time | Screen | Say (or caption) |
|---|---|---|---|
| 1 | 0:00–0:15 | Phone-size browser on the shop's cart: telescope line **$350.95**. Then the product page: **$349.95**. | "Margaret, 78, sees her cart charge a dollar more than the product page. She shakes her phone." |
| 2 | 0:15–0:30 | Terminal: `npm run shake -- <url> SHOP` → `201 {"issueKey":"SHOP-1"}`. Jira: SHOP-1 appears with her words. | "A Jira bug appears, carrying the screen she saw, what she pointed at, and the build. This is a Forge web trigger." |
| 3 | 0:30–0:55 | ShakeFix panel → **Fix scope** tab. Hover `ProductPrice.tsx` → HOLD, also drawn on 3 screens. | "ShakeFix opens a graph of the app's code inside the Forge function and answers: a fix may touch these 7 files. This one is also drawn on three other screens, so a person must approve it. These two tests may not be edited." |
| 4 | 0:55–1:30 | **Gate a patch**: pick P07 → **BLOCK** (currency switcher not on the path). Pick P03 → **HOLD**. Pick P01 → **ALLOW**. Click "Post verdict as a comment". | "Now the AI fixes. A drive-by edit: BLOCK. The shared price formatter: its test passes, but it breaks prices on three other screens. HOLD. The real fix with a new test: ALLOW. No AI decided any of this. Cypher did." |
| 5 | 1:30–2:05 | **Best app with Atlassian MCP.** Claude Code terminal with the ShakeFix MCP server connected. Prompt: "Fix SHOP-1." Show it calling `get-fix-scope`, editing, calling `check-patch` → ALLOW. Flash `skills/shakefix/SKILL.md`. | "Coding agents ask Jira for permission. Through the rovo:mcp module, Claude Code calls get-fix-scope before it edits and check-patch before it finishes. Same agent without the gate: it skipped the test and changed a file nobody asked for. HOLD." |
| 6 | 2:05–2:40 | **Silent victims** tab: spinner → **1,450 silent victims**. The bar chart. The draft notice. Click **Create a task to tell 1,450 customers** → SHOP-2 linked. | "Then the question nobody asks. The fix tells ShakeFix which function was broken. It follows that function through every screen that draws it to every session on the bad build, and replays the fix on what each one saw. 1,450 people saw a wrong price and said nothing. Log search would have flagged 805 people who didn't. Here's the task to tell them." |
| 6b | +0:20 | Same tab, scroll: impact window, "Ruled out, and why" (4,000 accounted for), "3 of 1,450 already wrote in" (KAN-3..5, simulated), then **I checked this: record the evidence** → comment names you. Fix scope tab: **Who to call**. | "Every session is accounted for, so zero false alarms is something you can see. Three of them already wrote in; we answer those directly. A person confirms, and the evidence is recorded with their name." |
| 6c | +0:15 | Bitbucket: open bitbucket.org/spacenos-cto/demo-shop/pull-requests/1, click the check in the right panel. Use the screenshots in evidence/bitbucket-pr-12dec/ (BLOCK, then ALLOW) since the PR now shows the final state. PR "KAN-1: fix" with the drive-by change → merge check **failed** with the BLOCK line; push the clean fix → **passed**. | "And in Bitbucket, the same gate runs on every pull request." |
| 7 | 2:40–2:55 | Rovo chat with the ShakeFix agent: "Who else hit SHOP-1?" → answer with 1,450 and "simulated". | "The ShakeFix Rovo agent explains the verdicts in chat. It never invents one." |
| 8 | 2:55–3:10 | PROOF.md table, then MISSES.md heading. | "12 of 12 patches right. 4 harmful patches shipped without a gate, 0 with it. 1,450 of 1,450 victims found. And our misses are published: 6 of 10 real human fixes reach too wide, so the gate sends them to a person. Sessions are simulated. ShakeFix for Jira." |

## Shot list to capture first

1. Cart vs product page price (the shop running locally, or the two screenshots from the original ShakeFix repo).
2. `npm run shake` terminal + new issue.
3. Panel: all four tabs, the three gate verdicts, the victims tab finishing.
4. Claude Code + MCP: one clean run (do two takes).
5. Rovo chat answer.
6. PROOF.md and MISSES.md in the browser.

## Checklist

- [ ] Under 5:00 (aim for 3:10)
- [ ] Shows Forge modules by name on screen once: issue panel, Rovo agent, rovo:mcp, web trigger
- [ ] Bonus prize moment (scene 5) clearly captioned "Best app with Atlassian MCP"
- [ ] No third-party logos or music without permission
- [ ] YouTube: Public

**Optional 10 s insert (after scene 6):** open KAN-6, the second demo bug (order confirmation drops the cents). Show: a different screen, 3 different files, Q03 BLOCK → Q01 ALLOW, **290** silent victims, window "b3 → now". Line: "Same engine, a different screen, a bug that is still live: 290 more customers."
