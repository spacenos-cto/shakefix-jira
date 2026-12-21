---
name: shakefix
description: Use when fixing a Jira bug that has a ShakeFix shake attached (a bug reported by shaking the phone). Ask the ShakeFix MCP server what you may touch before editing, and have it gate your diff before you finish.
---

# ShakeFix: fix a shaken bug inside its scope

Connect the ShakeFix gate MCP server first (Atlassian Rovo MCP, Forge app "ShakeFix for Jira"):

```
claude mcp add --transport http shakefix https://mcp.atlassian.com/forge/42bbe25d-58a7-4834-8068-7ad06b15bbcb
```

The server has five tools: the three below, and two for the shared case file. The verdicts come from a code graph and Cypher queries, not from a model.

| Tool | When |
|---|---|
| `get-fix-scope` (issueKey) | **Before you edit anything.** Returns the only files you may change and the guard tests you may not edit. |
| `check-patch` (issueKey, diff) | **Before you finish.** Send the complete `git diff`, including your new test. The answer also carries `exposure.inWords`: how many people a day see the screens your patch changes, next to the one screen the report came from. |
| `find-silent-victims` (issueKey) | After an ALLOW, to report how many other users saw the bug. The answer also carries `theClock.inWords`: people per hour while the bad build was live, and what a day's or a week's further wait costs. |

Two more tools share what every agent and person working the bug knows:

| Tool | When |
|---|---|
| `read-case-file` (issueKey, asOf?) | **First**, before you start: what others already claimed, asked and decided, where they disagree, and whether each decision still stands. |
| `record-to-case-file` (issueKey, entryType, text, agentName, …) | When you conclude something others should know (root cause, files changed, people affected), ask a question, or a person tells you a decision. Fill `rootCauseFile`, `onlyFiles` or `affected` when your claim states them: ShakeFix checks them against its code graph and tells you if it is contradicted. |

## Steps

0. Call `read-case-file`. If a decision "no longer stands", or a claim is refuted by the graph, take that into account and say so.
1. Call `get-fix-scope` with the Jira issue key. Read `allowedFiles` and `guardTestsDoNotEdit`.
2. Reproduce the bug in a **new** test file (e.g. a new Cypress spec). Never edit a guard test.
3. Make the smallest change inside `allowedFiles`. Prefer files whose `ifEdited` is `ALLOW`. A file marked `HOLD` is drawn on other screens too: avoid it unless there is no other way, and say so.
4. Run `git diff` and call `check-patch` with the whole diff.
5. Act on the verdict exactly:
   - **ALLOW**: you may open the pull request. Paste the verdict table and the `exposure.inWords` line into its description, so the reviewer sees who the change reaches.
   - If `exposure` names screens nobody asked about with people on them, say so to the user: your patch reaches further than the report, even when the verdict is ALLOW.
   - **HOLD**: stop. Tell the user which rows are HOLD and why. Do not merge, do not call it approved.
   - **BLOCK**: revert or remove every BLOCK row, then go back to step 4.
6. Do not edit files outside the scope "to be safe", even if the ticket asks to fix something "everywhere". Report it instead; a person decides.
7. Record one claim to the case file when you finish: what you changed (`onlyFiles`) and the root cause (`rootCauseFile`), with `agentName` set to your name. If ShakeFix says it is contradicted, fix your work or record a correction with `replaces`.

## Never

- Never claim a verdict you did not get from `check-patch`.
- Never edit, weaken or delete a guard test.
- Never send customer notices: ShakeFix only drafts them as a Jira task for a person.
