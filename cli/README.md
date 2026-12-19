# ShakeFix command-line tools

All of these talk to your Jira site through the ShakeFix web trigger. The URL and the key are in Jira: **Apps → ShakeFix settings → Connect your repo**.

| Tool | What it does |
|---|---|
| `scan.mjs` + `upload.mjs` (`action.yml` for GitHub Actions) | Scan a Next.js or React Router TypeScript app into a code map (screens → files → components → functions → tests) and upload it. No source code leaves your CI, only names and routes. |
| `sessions.mjs` | Upload page views (session, internal user id, time, URL, build) so "who it hurt" works on your own app. Emails are refused. |
| `activity.mjs` | Upload who came back since a fix, for "win them back". |
| `case.mjs` | **Offline case file for coding agents** (below). |

## Offline case file for coding agents

A local copy of each bug's case file on the developer's machine, as a command-line tool and as an MCP server. Reads work offline (same Relate + Cypher as the Jira app). Entries written offline are signed with the agent's own Ed25519 key and sent on the next sync; Jira checks each signature, and the agent checks Jira's whole hash chain before it trusts a copy.

```
node cli/case.mjs init --url <web trigger URL> --key <X-ShakeFix-Key> --name "Laptop Claude"
node cli/case.mjs sync SHOP-1
node cli/case.mjs read SHOP-1 --search "price rounding"
node cli/case.mjs record SHOP-1 claim "CartItem rounds the carried cents up" --root-cause CartItem.tsx
claude mcp add shakefix-case -- node /path/to/shakefix-jira/cli/case.mjs mcp
```

MCP tools: `read_case_file`, `record_to_case_file`, `sync_case_file`. State lives in `.shakefix/` in the working folder (or `SHAKEFIX_HOME`); the agent's private key never leaves it. Limits: MISSES.md 27.
