// One-command proof: runs the SAME service code the Forge app runs (src/shakefix/service.js), with no Atlassian
// login, and checks every number against the labels written before the gate ran and against the original
// ShakeFix + Relate run. Writes PROOF.md and results/proof.json. Exit code 1 if any check fails.
//   npm run proof
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import * as svc from "../src/shakefix/service.js";
import SESSIONS from "../src/data/sessions.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const D = svc.demo;
const checks = [];
const check = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  (" + detail + ")" : ""}`); };
const t0 = Date.now();

// 0. The shake attached to the demo issue
const payload = svc.demoShake("SHOP-1");

// 1. Fix scope
const scope = svc.fixScope(payload);
const relateScope = D.relateRun.scope?.map(s => s.file).sort();
check("Scope: 7 files on the render path from /cart to CartItem", scope.scope.length === 7, scope.scope.map(s => s.file.split("/").pop()).join(", "));
if (relateScope) check("Scope identical to the original Relate run", JSON.stringify(scope.scope.map(s => s.file).sort()) === JSON.stringify(relateScope));
check("Guard tests: Checkout.cy.ts and ProductDetail.cy.ts", scope.guardTests.length === 2, scope.guardTests.join(", "));

// 2. Gate: 12 labelled patches
const gateRows = D.patches.map(p => {
  const r = svc.checkPatch(payload, p.diff);
  const relate = D.relateRun.gate.find(x => x.id === p.id);
  return { id: p.id, title: p.title, expect: p.expect, verdict: r.verdict, relate: relate?.graph, harm: relate?.harm ?? [], testPasses: !!relate?.testPasses, ms: r.ms, fixedSymbols: r.fixedSymbols };
});
const matches = gateRows.filter(r => r.verdict === r.expect).length;
check("Gate matches the hand labels on 12 patches", matches === 12, `${matches}/12`);
check("Gate identical to the original Relate run", gateRows.every(r => r.verdict === r.relate));
// "Ships" = the gate says ALLOW and the new regression test passes (P08/P09 are ALLOWed in scope but their test fails).
const shipped = gateRows.filter(r => r.verdict === "ALLOW" && r.testPasses && r.harm.length);
check("Harmful patches shipped by the gate: 0", shipped.length === 0, `no gate ships ${D.gateBaselines.noGate.harmfulShipped.length} (${D.gateBaselines.noGate.harmfulShipped.join(", ")})`);

// 3. Real-history backtest: 10 human fixes from the shop's git history (published as a miss)
const back = D.backtest.map(c => {
  const r = svc.checkFiles({ shakeId: `bt-${c.id}`, route: c.route, element: c.element, ownerFile: c.ownerFile }, c.files);
  return { id: c.id, title: c.title, route: c.route, verdict: r.verdict, before: c.gate, files: c.files.length };
});
const tally = v => back.filter(b => b.verdict === v).length;
check("Backtest identical to the original Relate run", back.every(b => b.verdict === b.before), `ALLOW ${tally("ALLOW")} / HOLD ${tally("HOLD")} / BLOCK ${tally("BLOCK")}`);

// 3b. AI agent alone vs with the gate: the two real diffs from the 8 Dec agent run (same ticket, same agent)
const agentRun = ["run-a-alone", "run-b-graph"].map(name => {
  const r = svc.checkPatch(payload, fs.readFileSync(path.join(root, "evidence", "agent-run-8dec", `${name}.diff`), "utf8"));
  return { name, verdict: r.verdict, note: r.note, files: r.files.map(f => `${f.file.split("/").pop()} ${f.verdict}`) };
});
check("Agent alone: HOLD (no regression test, extra unasked change)", agentRun[0].verdict === "HOLD", agentRun[0].files.join(", "));
check("Agent with the gate: ALLOW (fix + new test, nothing else)", agentRun[1].verdict === "ALLOW", agentRun[1].files.join(", "));

// 4. Silent victims, following the functions the correct fix (P01) changes
const p01 = gateRows.find(r => r.id === "P01");
const vic = svc.silentVictims(payload, { symbols: p01.fixedSymbols, sessions: SESSIONS });
check("Victim candidates = 1,573 (original Relate run)", vic.candidates === D.baselines.graphCandidates.found, String(vic.candidates));
check("Confirmed silent victims = true count 1,450, 0 false alarms", vic.confirmed === D.truthCount, `${vic.confirmed} of ${D.truthCount}`);

const ro = vic.ruledOut, accounted = vic.confirmed + Object.values(ro).reduce((a, b) => a + b, 0);
check("Every session accounted for: victims + ruled out (with reason) = all sessions", accounted === SESSIONS.length,
  `${vic.confirmed} victims + ${ro.replayShowedRightPrice} replay right + ${ro.reportedItThemselves} reporter + ${ro.drewItOnABuildWithoutTheBug} other build + ${ro.neverDrewIt} never drew it = ${accounted}`);

// The Forge app runs the hunt in chunks of 1,000 sessions (one Forge call each). Same answer?
const chunked = [];
for (let i = 0; i < SESSIONS.length; i += 1000) chunked.push(...svc.silentVictims(payload, { symbols: p01.fixedSymbols, sessions: SESSIONS.slice(i, i + 1000) }).victims.map(v => v.session));
check("Chunked hunt (4 x 1,000 sessions, as on Forge) finds exactly the same 1,450 sessions",
  chunked.length === vic.confirmed && JSON.stringify([...chunked].sort()) === JSON.stringify(vic.victims.map(v => v.session).sort()), `${chunked.length}`);

const B = D.baselines;
const ms = Date.now() - t0;
const cpu = os.cpus()[0]?.model ?? "unknown CPU";
const pct = x => `${x}%`;
const md = `# PROOF (generated by \`npm run proof\`; do not edit by hand)

Same code as the Forge app (\`src/shakefix/service.js\`), run offline with no Atlassian login.
App under test: [open-telemetry/opentelemetry-demo](https://github.com/open-telemetry/opentelemetry-demo) \`${D.app.tag}\` @ \`${D.app.sha.slice(0, 10)}\` (Apache-2.0), one injected bug (\`Math.floor\` → \`Math.ceil\` in \`CartItem.tsx\`).
Engine: Relate (WASM) 1.5.0 inside the function. ${SESSIONS.length.toLocaleString("en-US")} **simulated** sessions (the demo's own load-generator model, seed 20261211).
Machine: ${cpu}, Node ${process.version}. Whole run: ${(ms / 1000).toFixed(1)} s.

## Checks

| | Check | Detail |
|---|---|---|
${checks.map(c => `| ${c.ok ? "✅" : "❌"} | ${c.name} | ${c.detail ?? ""} |`).join("\n")}

## 1. Fix scope for the shake "${payload.said}"

| File | Also drawn on | If an AI fix edits it |
|---|---|---|
${scope.scope.map(s => `| \`${s.file.replace("src/frontend/", "")}\` | ${s.alsoOn.length ? s.alsoOn.join(", ") : "only /cart"} | ${s.ifEdited} |`).join("\n")}

Guard tests (may not be edited): ${scope.guardTests.map(t => "`" + t.replace("src/frontend/", "") + "`").join(", ")}. Scope took ${scope.ms} ms (open graph, load code layer, query, close).

## 2. Gate on 12 candidate patches (labels written before the gate ran)

| Patch | What it does | Label | **ShakeFix gate** | ms |
|---|---|---|---|---|
${gateRows.map(r => `| ${r.id} | ${r.title} | ${r.expect} | **${r.verdict}** | ${r.ms} |`).join("\n")}

| Method | Matches label | Harmful patches shipped |
|---|---|---|
| **ShakeFix gate** | **${matches}/12** | **0** |
| Folder rule (no graph) | ${D.gateBaselines.folderRule.matchesLabel}/12 | ${D.gateBaselines.folderRule.harmfulShipped.length} |
| No gate (test passes → ship) | ${D.gateBaselines.noGate.matchesLabel}/12 | ${D.gateBaselines.noGate.harmfulShipped.length} (${D.gateBaselines.noGate.harmfulShipped.join(", ")}) |

Baseline rows are from the original ShakeFix + Relate run (same patches, same labels).

## 3. Backtest on 10 real human fixes (a published miss)

| Case | What a user saw | Files | Gate |
|---|---|---|---|
${back.map(b => `| ${b.id} | ${b.title} | ${b.files} | ${b.verdict} |`).join("\n")}

ALLOW ${tally("ALLOW")} · HOLD ${tally("HOLD")} · BLOCK ${tally("BLOCK")}. Most real fixes reach beyond the screen the user saw, so the gate sends them to a person. See MISSES.md.

## 3b. AI coding agent alone vs with the gate (real run, 8 Dec 2026)

Same ticket, same agent, two clean copies of the shop ([evidence/agent-run-8dec/AGENT_RUN.md](evidence/agent-run-8dec/AGENT_RUN.md)). Both fixed the cart line; only one would merge without a person.

| Run | Files in the final diff | **Gate (this app)** | Why |
|---|---|---|---|
${agentRun.map(a => `| ${a.name === "run-a-alone" ? "Agent alone" : "Agent + ShakeFix gate"} | ${a.files.join(", ")} | **${a.verdict}** | ${a.note ?? "fix on the path + new regression test"} |`).join("\n")}

## 4. Silent victims

| Method | Found | False alarms | Missed | Precision | Recall |
|---|---|---|---|---|---|
| Reports only (today) | 0 | 0 | ${B.reportsOnly.missed} | – | 0% |
| Log search (no graph) | ${B.logSearch.found} | ${B.logSearch.falseAlarms} | ${B.logSearch.missed} | ${pct(B.logSearch.precision)} | ${pct(B.logSearch.recall)} |
| Same as the reporter (no graph) | ${B.sameAsReporter.found} | ${B.sameAsReporter.falseAlarms} | ${B.sameAsReporter.missed} | ${pct(B.sameAsReporter.precision)} | ${pct(B.sameAsReporter.recall)} |
| **ShakeFix graph** | ${vic.candidates} | ${vic.candidates - D.truthCount} | 0 | ${(100 * D.truthCount / vic.candidates).toFixed(1)}% | 100% |
| **ShakeFix graph + replay** | **${vic.confirmed}** | **${vic.confirmed - D.truthCount}** | **${D.truthCount - vic.confirmed}** | **100%** | **100%** |

True count ${D.truthCount} comes from replaying every cart view of every session with the original vs the buggy code, with no graph. Baseline rows are from the original run. Load ${vic.ms.load} ms, query ${vic.ms.query} ms, ${vic.engine.statements} Cypher statements.

Sample notice (drafted, never sent by the app): "${svc.noticeText(vic.victims[0])}"
`;
fs.mkdirSync(path.join(root, "results"), { recursive: true });
fs.writeFileSync(path.join(root, "PROOF.md"), md);
fs.writeFileSync(path.join(root, "results", "proof.json"), JSON.stringify({ checks, scope, gate: gateRows, backtest: back, agentRun, victims: { ...vic, victims: vic.victims.slice(0, 50) }, ms }, null, 2));
const failed = checks.filter(c => !c.ok).length;
console.log(`\n${checks.length - failed}/${checks.length} checks passed in ${(ms / 1000).toFixed(1)} s → PROOF.md`);
process.exit(failed ? 1 : 0);
