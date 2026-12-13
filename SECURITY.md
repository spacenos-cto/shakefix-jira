# Security policy: ShakeFix for Jira

## Report a security issue

Email **mr.venkatesh.d@gmail.com** with "ShakeFix security" in the subject. Please don't open a public GitHub issue for security problems.

We reply within 2 working days (Monday to Friday, 10:00 to 18:00 IST), and fix confirmed critical issues within 14 days. We will credit you in the release notes if you wish.

## How ShakeFix is built to be safe

1. **Runs entirely on Atlassian Forge.** No outbound network calls; all data stays in Jira and Forge storage, in the customer's Atlassian cloud.
2. **No language-model calls.** Every verdict is a Cypher query run by an embedded graph database inside the Forge function.
3. **No source code leaves the customer's CI.** The CI step uploads only a map of file and component names, routes and test ids.
4. **Least privilege.** Panel and actions call Jira as the signed-in user; only intake, the scheduled report and Autopilot use the app identity.
5. **Keys.** The CI upload key lives in Forge secret storage and is shown once. The widget's report key can be replaced at any time by a Jira admin.
6. **Personal data.** Only Atlassian account ids are stored (never names or emails). They are reported to Atlassian's personal data reporting API every week, and closed accounts are erased. Uploads that look like email addresses are refused.
7. **Human in the loop.** A HOLD is never approved automatically, and notices to end users are drafted as Jira tasks, never sent by the app.

## Supported versions

The latest version on the Atlassian Marketplace is supported.
