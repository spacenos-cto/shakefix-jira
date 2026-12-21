# The judge path on the production install (22 Dec 2026)

**Setup**
- **Site:** one-atlas-sdwq.atlassian.net, the same production install the judges' link creates. It was app version 3.39.0, deployed 22 Dec.
- **Project:** PLAT, a software project with no ShakeFix data before this run.
- **Who ran it:** we did, in a browser, on 22 Dec 2026. This is not a judge's run.

| Step | What we did | What the site showed |
|---|---|---|
| Before | Opened **ShakeFix Triage** | The 90-day card read **0** bugs placed ([1-triage-before-demo.jpg](1-triage-before-demo.jpg)) |
| 1 | **Load the 3 demo bugs** | 3 issues were created (PLAT-33510, PLAT-33511, PLAT-33512). The card rescanned on its own to **3 bugs, 3,212 people**: cart 1,959, dose 946, order page 307 ([2-triage-after-demo.jpg](2-triage-after-demo.jpg)) |
| 1 | Opened PLAT-33512 → **View app actions** → **ShakeFix** | The panel opened with the tabs Fix it safely · Who it hurt · Case file · Who to call · Proof |
| 2 | Picked **R01** → **Check this patch** | **ALLOW** |
| 3 | Opened **Who it hurt** | The search finished, and the counter read "**554** … patients saw a wrong dose and never reported it." |
| Extra | Opened ShakeFix on an issue with no shake (PLAT-33509) | The empty state named three demo bugs: two from the shop and one from the patient portal |

**Not run here**
- Step 2's R04, R03 and R02. Their verdicts are covered by `npm run proof` and `npm run smoke`.
- Step 4 (the notice task and read-back) and step 5 (the harm receipt). These are covered by the smoke test's run through the real handlers and by the 20 Dec screenshot tour on the development site.
- Rovo chat. The Rovo panel did not open in our narrow test browser.
