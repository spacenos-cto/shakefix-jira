---
name: shakefix
description: Use when fixing a Jira bug that has a ShakeFix shake attached (a bug reported by shaking the phone). Ask the ShakeFix MCP server what you may touch before editing, and have it gate your diff before you finish.
---

# ShakeFix: fix a shaken bug inside its scope

Connect the ShakeFix gate MCP server first (Atlassian Rovo MCP, Forge app "ShakeFix for Jira"):

```
claude mcp add --transport http shakefix https://mcp.atlassian.com/forge/<appId>
```

The server has three tools. The verdicts come from a code graph and Cypher queries, not from a model.

| Tool | When |
|---|---|
| `get-fix-scope` (issueKey) | **Before you edit anything.** Returns the only files you may change and the guard tests you may not edit. |
| `check-patch` (issueKey, diff) | **Before you finish.** Send the complete `git diff`, including your new test. |
| `find-silent-victims` (issueKey) | After an ALLOW, to report how many other users saw the bug. |

## Steps

1. Call `get-fix-scope` with the Jira issue key. Read `allowedFiles` and `guardTestsDoNotEdit`.
2. Reproduce the bug in a **new** test file (e.g. a new Cypress spec). Never edit a guard test.
3. Make the smallest change inside `allowedFiles`. Prefer files whose `ifEdited` is `ALLOW`. A file marked `HOLD` is drawn on other screens too: avoid it unless there is no other way, and say so.
4. Run `git diff` and call `check-patch` with the whole diff.
5. Act on the verdict exactly:
   - **ALLOW**: you may open the pull request. Paste the verdict table into its description.
   - **HOLD**: stop. Tell the user which rows are HOLD and why. Do not merge, do not call it approved.
   - **BLOCK**: revert or remove every BLOCK row, then go back to step 4.
6. Do not edit files outside the scope "to be safe", even if the ticket asks to fix something "everywhere". Report it instead; a person decides.

## Never

- Never claim a verdict you did not get from `check-patch`.
- Never edit, weaken or delete a guard test.
- Never send customer notices: ShakeFix only drafts them as a Jira task for a person.
