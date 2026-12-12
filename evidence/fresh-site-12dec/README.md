# Judge path on a brand-new site, 12 Dec 2026

Site: `one-atlas-sdwq.atlassian.net`, a fresh Atlassian demo site made with `forge site provision` (sample projects only, ShakeFix never installed before).

| Step | Result |
|---|---|
| Open the production installation link from DEVPOST.md → Get app → pick the new site → Install | "Installation successful" (permissions shown: view Jira issue data, create and manage issues, app storage) |
| Open an existing sample issue (MOBL-57 "Compliance", project Mobile Dev) → app actions → ShakeFix | Panel opens: "No shake on this issue" + attach button |
| Attach the demo shake | Fix scope: 7 files on the /cart path |
| Gate a patch → P01 | **ALLOW** |
| Silent victims | **1,450** silent victims, 1,573 candidates, 123 dropped by replay, window b2 → b3, all 4,000 sessions accounted for (21.9 s of graph work) |

No setup beyond the install: no API keys, no project to create, no admin step. The second demo bug (order confirmation, 290 victims) was verified the same day on spacenos-cto (KAN-6) in the development environment.
