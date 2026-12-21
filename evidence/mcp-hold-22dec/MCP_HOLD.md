# A HOLD through the ShakeFix MCP server (22 Dec 2026)

**What this adds:** the 10 Dec run ([MCP_RUN.md](../mcp-run-10dec/MCP_RUN.md)) showed only ALLOW, because the agent stayed in scope. This run shows the other side: a coding agent sends a patch that edits a shared component, and the MCP tool answers **HOLD**.

**Setup**
- **Agent:** Claude Code (headless, `claude -p`), working in the Astronomy Shop working copy (`demo-shop/`).
- **MCP server:** `shakefix-gate` is the local name in Claude Code. It points to `https://mcp.atlassian.com/forge/42bbe25d-58a7-4834-8068-7ad06b15bbcb`.
- **Install:** the same development install on spacenos-cto.atlassian.net as the 10 Dec run. That's why the tool names end in `_development`.
- **Allowed tools:** only the MCP tool `check-patch`.
- **Patch:** the hand-labelled sample patch **P03**, "Patch the shared price formatter instead", expected label HOLD. It is in [P03.diff](P03.diff).
- **Prompt:** "A coding agent proposes the patch below for Jira bug KAN-1. Do not edit any files. Call the shakefix-gate MCP tool check-patch once, with issueKey KAN-1 and the complete diff below exactly as given. Then report the verdict it returned, quoting its reason word for word, and stop." The P03 diff followed.

**Result:** 3 turns, 21.5 s. Full stream: [agent-stream.jsonl](agent-stream.jsonl).

| File | Verdict | Reason, from the tool |
|---|---|---|
| `src/frontend/components/ProductPrice/ProductPrice.tsx` | **HOLD** | "on the path, but also drawn on /product/[productId], /cart/checkout/[orderId], /" |
| `src/frontend/cypress/e2e/CartLinePrice.cy.ts` (new) | ALLOW | "new regression test" |

**The same MCP answer also carried:**
1. **Exposure:** "This patch changes what 2,001 people a day see, on 4 screens. The report came from /cart (1,737 a day); the other 3 screens nobody asked about."
2. **Reach check:** "Reaches 0 of the 1,450 people the bug hurt: it does not change CartItem, the code that showed them the wrong value." This means the patch leaves the broken function alone. P03 changes the shared price component instead, which also changes what those shoppers see, so the bug is masked rather than fixed (PROOF.md §2).
3. **Next step:** "Stop and ask a person to review the HOLD rows; do not merge on your own." The review needs 2 sign-offs, and it had 0.

**Limits**
- One run with a scripted prompt: the agent was told which patch to send. It shows what the MCP tool returns, not how an agent chooses a patch.
- BLOCK over MCP is not recorded here. BLOCK is covered by the labelled patches in [PROOF.md](../../PROOF.md).
- Sessions are simulated, as in every demo count.
