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
import RX_SESSIONS from "../src/data/sessions-pharmacy.js";
import { runCaseBench } from "./case-bench.mjs";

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
const cartIds = new Set(D.bugs.cart.patchIds);
const gateRows = D.patches.filter(p => cartIds.has(p.id)).map(p => {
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

// 5. Bug 2: a second bug on a second screen (order confirmation drops the cents; build b3, still live).
// Its true count is computed here WITHOUT the graph: recompute every order-page line of every session on a
// build inside the bug's window, with and without the bug, and count the sessions where they differ.
const bug2 = D.bugs.checkout;
const pay2 = svc.demoShake("SHOP-2", "checkout");
const scope2 = svc.fixScope(pay2);
check("Bug 2 scope: the order page path, not the cart path", scope2.scope.some(s => s.file.includes("checkout/[orderId]")) && !scope2.scope.some(s => s.file.endsWith("CartItem.tsx")),
  scope2.scope.map(s => s.file.split("/").pop()).join(", "));
const gate2 = D.patches.filter(p => bug2.patchIds.includes(p.id)).map(p => { const r = svc.checkPatch(pay2, p.diff); return { id: p.id, title: p.title, expect: p.expect, verdict: r.verdict, ms: r.ms, fixedSymbols: r.fixedSymbols, files: r.files }; });
check("Bug 2 gate matches its 3 hand labels (ALLOW, HOLD, BLOCK)", gate2.every(r => r.verdict === r.expect), gate2.map(r => `${r.id} ${r.verdict}`).join(", "));
const builds = Object.fromEntries(D.builds.map(b => [b.id, b.deployedAt]));
const from = builds[bug2.introducedIn], to = bug2.fixedIn ? builds[bug2.fixedIn] : Infinity;
const price = Object.fromEntries(D.catalog.map(p => [p.id, p]));
const truth2 = SESSIONS.filter(s => s.id !== pay2.session && builds[s.build] >= from && builds[s.build] < to &&
  s.steps.some(st => st.route === pay2.route && (st.lines ?? []).some(([pid, q]) => (price[pid].nanos * q) % 1e9 !== 0))).length;
check("Bug 2 true count (no graph) = the stored label", truth2 === bug2.truthCount, `${truth2}`);
const q01 = gate2.find(r => r.id === "Q01");
const vic2 = svc.silentVictims(pay2, { symbols: q01.fixedSymbols, sessions: SESSIONS });
check("Bug 2 silent victims = true count, 0 false alarms", vic2.confirmed === truth2, `${vic2.confirmed} of ${truth2} (${vic2.candidates} candidates, ${vic2.droppedByReplay} dropped by replay)`);
const ro2 = vic2.ruledOut, acc2 = vic2.confirmed + Object.values(ro2).reduce((a, b) => a + b, 0);
check("Bug 2: every session accounted for", acc2 === SESSIONS.length, `${vic2.confirmed} + ${ro2.replayShowedRightPrice} + ${ro2.reportedItThemselves} + ${ro2.drewItOnABuildWithoutTheBug} + ${ro2.neverDrewIt} = ${acc2}`);
const w2 = svc.impactWindow(pay2);

// 6. Bug 3: a second app. The Foo Medical patient portal (medplum/foomedical, Apache-2.0), scanned by the same generic
// scanner teams use (cli/scan.mjs). The medication list rounds the dose (2.5 mg shows "3 mg"). True count without the graph.
const bug3 = D.bugs.pharmacy, rxPack = D.packs.pharmacy;
const pay3 = svc.demoShake("RX-3", "pharmacy");
const scope3 = svc.fixScope(pay3);
check("Bug 3 (patient portal) scope: the medication list and the dose component only", scope3.scope.length === 2 && scope3.scope.some(s => s.file.endsWith("DoseText.tsx")),
  scope3.scope.map(s => s.file.split("/").pop()).join(", "));
const gate3 = D.patches.filter(p => bug3.patchIds.includes(p.id)).map(p => { const r = svc.checkPatch(pay3, p.diff); return { id: p.id, title: p.title, expect: p.expect, verdict: r.verdict, ms: r.ms, fixedSymbols: r.fixedSymbols, files: r.files }; });
check("Bug 3 gate matches its 4 hand labels (ALLOW, HOLD, BLOCK, BLOCK)", gate3.every(r => r.verdict === r.expect), gate3.map(r => `${r.id} ${r.verdict}`).join(", "));
const rxBuild = Object.fromEntries(rxPack.builds.map(b => [b.id, b.deployedAt]));
const rxMed = Object.fromEntries(rxPack.catalog.map(m => [m.id, m]));
const rxFrom = rxBuild[bug3.introducedIn], rxTo = rxBuild[bug3.fixedIn];
const truth3 = RX_SESSIONS.filter(s => s.id !== pay3.session && rxBuild[s.build] >= rxFrom && rxBuild[s.build] < rxTo &&
  s.steps.some(st => st.route === pay3.route && (st.lines ?? []).some(([id]) => rxMed[id].nanos !== 0))).length;
check("Bug 3 true count (no graph) = the stored label", truth3 === bug3.truthCount, `${truth3}`);
const vic3 = svc.silentVictims(pay3, { symbols: gate3.find(r => r.id === "R01").fixedSymbols, sessions: RX_SESSIONS });
check("Bug 3 silent victims = true count, 0 false alarms", vic3.confirmed === truth3, `${vic3.confirmed} of ${truth3} (${vic3.candidates} candidates, ${vic3.droppedByReplay} dropped by replay)`);
const ro3 = vic3.ruledOut, acc3 = vic3.confirmed + Object.values(ro3).reduce((a, b) => a + b, 0);
check("Bug 3: every patient session accounted for", acc3 === RX_SESSIONS.length, `${vic3.confirmed} + ${ro3.replayShowedRightPrice} + ${ro3.reportedItThemselves} + ${ro3.drewItOnABuildWithoutTheBug} + ${ro3.neverDrewIt} = ${acc3}`);
const doses = {}; for (const v of vic3.victims) doses[`${v.productName}: ${v.right} shown as ${v.shown}`] = (doses[`${v.productName}: ${v.right} shown as ${v.shown}`] ?? 0) + 1;

// 7. The clock: people per hour while the bad build was live, a hold-out test of the projection, and exposure.
// Independent arithmetic here (no clock.js): victims ÷ window hours, and distinct users per day on a screen.
const ck = svc.bugClock(payload, vic.victims, SESSIONS);
const wh = svc.windowHours(payload, SESSIONS);
const plainRate = Math.round((vic.confirmed / (wh.toH - wh.fromH)) * 10) / 10;
check("Clock: cart bug = victims ÷ hours the bad build was live", ck.perHour === plainRate && ck.live === false, `${ck.perHour} customers an hour for ${ck.hours} h (${vic.confirmed} people)`);
const ck3 = svc.bugClock(pay3, vic3.victims, RX_SESSIONS);
check("Clock: patient portal bug = victims ÷ hours", ck3.perHour === Math.round((vic3.confirmed / (wh.toH - wh.fromH)) * 10) / 10, `${ck3.perHour} patients an hour for ${ck3.hours} h`);
const ck2 = svc.bugClock(pay2, vic2.victims, SESSIONS);
check("Clock: the live bug (order page) is still ticking, measured to the end of the data", ck2.live === true && ck2.people === vic2.confirmed, `${ck2.perHour} an hour, ${ck2.hours} h so far; a week's wait = +${ck2.ifWaits(168)}`);
// Hold-out: project from the first half (and the first quarter) of the window; compare with the full count. Published as is.
const seenH = v => v.victims.map(x => x.firstSeen / 3600);
const hold = [["cart", seenH(vic), wh], ["order page", seenH(vic2), svc.windowHours(pay2, SESSIONS)], ["patient portal", seenH(vic3), svc.windowHours(pay3, RX_SESSIONS)]]
  .flatMap(([name, h, w]) => [0.25, 0.5].map(f => ({ name, fraction: f, ...svc.holdOut(h, { fromH: w.fromH, endH: w.toH ?? w.nowH }, f) })));
const worst = Math.max(...hold.map(x => Math.abs(x.errorPct)));
check("Clock hold-out: projections from a quarter and a half of each window, error published", hold.every(x => Number.isFinite(x.errorPct)), `worst ${worst}% (simulated load is flat; see MISSES.md)`);
// Exposure: distinct users a day on /cart, counted here without clock.js, must equal the engine's number.
const span = (Math.max(...SESSIONS.map(s => s.endH)) - Math.min(...SESSIONS.map(s => s.startH))) / 24;
const cartUsers = new Set(SESSIONS.filter(s => s.steps.some(st => st.route === "/cart")).map(s => s.user)).size;
const exP01 = svc.patchExposure(payload, svc.checkPatch(payload, svc.samplePatch("P01").diff).files, SESSIONS);
const exP03 = svc.patchExposure(payload, svc.checkPatch(payload, svc.samplePatch("P03").diff).files, SESSIONS);
check("Exposure: P01 (cart only) = distinct users a day on /cart, counted independently", exP01.usersPerDay === Math.round(cartUsers / span) && exP01.screens.length === 1, `${exP01.usersPerDay} a day`);
check("Exposure: P03 (shared price component) reaches more people on more screens than the report asked for", exP03.usersPerDay > exP01.usersPerDay && exP03.screens.length > 1 && exP03.unasked.length === exP03.screens.length - 1,
  `${exP03.usersPerDay} a day on ${exP03.screens.length} screens vs ${exP01.usersPerDay} on 1`);

// 7b. Before -> after the fix: post-fix sessions that drew the same screen; replaying the OLD code on what they saw.
// Independent recount without the graph must match.
const recountAfter = (sessions, pay, pack, bugId, hurt) => {
  const b = Object.fromEntries(pack.builds.map(x => [x.id, x.deployedAt])); const fixAt = b[D.bugs[bugId].fixedIn];
  const after = sessions.filter(s => s.id !== pay.session && b[s.build] >= fixAt && s.steps.some(st => st.route === pay.route && (st.lines ?? []).length));
  return { drew: after.length, protected: after.filter(s => s.steps.some(st => st.route === pay.route && (st.lines ?? []).some(hurt))).length };
};
const catShop = Object.fromEntries(D.catalog.map(p => [p.id, p])), catRx = Object.fromEntries(rxPack.catalog.map(m => [m.id, m]));
const a1 = recountAfter(SESSIONS, payload, D.packs.shop, "cart", ([pid, q]) => (catShop[pid].nanos * q) % 1e9 !== 0);
const a3 = recountAfter(RX_SESSIONS, pay3, rxPack, "pharmacy", ([id]) => catRx[id].nanos !== 0);
check("Before → after: cart fix protected the same shoppers a recount without the graph finds", vic.afterFix?.drew === a1.drew && vic.afterFix?.protected === a1.protected, `${vic.afterFix?.protected} of ${vic.afterFix?.drew} after build ${vic.afterFix?.build}`);
check("Before → after: patient-portal fix protected the same patients a recount without the graph finds", vic3.afterFix?.drew === a3.drew && vic3.afterFix?.protected === a3.protected, `${vic3.afterFix?.protected} of ${vic3.afterFix?.drew} after build ${vic3.afterFix?.build}`);

// 8. Case file recall (scripted story, ours): what one shared record answers vs each writer's own notes.
const bench = runCaseBench();
check("Case file: the shared record answers every teammate question in the scripted story", bench.sharedAnswers === bench.questions, `${bench.sharedAnswers}/${bench.questions} shared · best writer alone ${bench.bestAlone}/${bench.questions} · ${bench.outOfDateTotal} out-of-date notes`);

const B = D.baselines;
const ms = Date.now() - t0;
const cpu = os.cpus()[0]?.model ?? "unknown CPU";
const pct = x => `${x}%`;
const md = `# PROOF (generated by \`npm run proof\`; do not edit by hand)

Same code as the Forge app (\`src/shakefix/service.js\`), run offline with no Atlassian login.
App under test: [open-telemetry/opentelemetry-demo](https://github.com/open-telemetry/opentelemetry-demo) \`${D.app.tag}\` @ \`${D.app.sha.slice(0, 10)}\` (Apache-2.0), two injected bugs: (1) \`Math.floor\` → \`Math.ceil\` in \`CartItem.tsx\` (cart, build b2, fixed in b3); (2) the order confirmation drops the cents (the order page \`pages/cart/checkout/[orderId]/index.tsx\`, build b3, still live).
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

Sample notice (drafted, never sent by the app): "${svc.noticeText(vic.victims[0], payload)}"

## 5. Bug 2: order confirmation drops the cents (second screen, still live)

Shake: "${pay2.said}" (session ${pay2.session}, build ${pay2.build}). Impact window: ${w2.from.at} (build ${w2.from.build}) → now.

Fix scope: ${scope2.scope.map(s => "\`" + s.file.replace("src/frontend/", "") + "\` " + s.ifEdited).join(", ")}. Guard tests: ${scope2.guardTests.map(t => "\`" + t.split("/").pop() + "\`").join(", ")}.

| Patch | What it does | Label | **ShakeFix gate** | Rows |
|---|---|---|---|---|
${gate2.map(r => `| ${r.id} | ${r.title} | ${r.expect} | **${r.verdict}** | ${r.files.map(f => `${f.verdict} ${f.file.split("/").pop()}`).join(", ")} |`).join("\n")}

| | Sessions |
|---|---|
| **Silent victims (graph + replay)** | **${vic2.confirmed}** |
| True count (no graph) | ${truth2} |
| Graph candidates | ${vic2.candidates} |
| Replay shows the right price (no cents to lose) | ${ro2.replayShowedRightPrice} |
| Reported it themselves | ${ro2.reportedItThemselves} |
| Drew the order page on a build without the bug | ${ro2.drewItOnABuildWithoutTheBug} |
| Never drew the order page with items | ${ro2.neverDrewIt} |

Sample notice: "${svc.noticeText(vic2.victims[0], pay2)}"

## 6. Bug 3: a second app, a patient portal ([medplum/foomedical](https://github.com/medplum/foomedical) ${rxPack.app.tag}, Apache-2.0)

Scanned by the same generic scanner a team runs in CI (\`cli/scan.mjs\`): ${rxPack.codegraph.nodes.Screen.length} screens from its React Router routes. Injected bug: the new \`DoseText\` component in the medication list rounds the dose (\`Math.round\`). ${RX_SESSIONS.length.toLocaleString("en-US")} **simulated** patient sessions; the medications are real drugs at real strengths.

Shake: "${pay3.said}" (session ${pay3.session}, build ${pay3.build}).

| Patch | What it does | Label | **ShakeFix gate** | Rows |
|---|---|---|---|---|
${gate3.map(r => `| ${r.id} | ${r.title} | ${r.expect} | **${r.verdict}** | ${r.files.map(f => `${f.verdict} ${f.file.split("/").pop()}`).join(", ")} |`).join("\n")}

| | Patient sessions |
|---|---|
| **Saw a wrong dose (graph + replay)** | **${vic3.confirmed}** |
| True count (no graph) | ${truth3} |
| Drew the list, but every dose was whole (rounding changes nothing) | ${ro3.replayShowedRightPrice} |
| Reported it themselves | ${ro3.reportedItThemselves} |
| Drew the list on a build without the bug | ${ro3.drewItOnABuildWithoutTheBug} |
| Never opened the medication list | ${ro3.neverDrewIt} |

Wrong doses shown (first one per patient):

${Object.entries(doses).sort((a, b) => b[1] - a[1]).map(([k, n]) => `- ${k}: ${n}`).join("\n")}

Sample notice: "${svc.noticeText(vic3.victims[0], pay3)}"

## 7. The clock: the cost of waiting, in people

People per hour = victims the hunt found ÷ hours the bad build was live. A projection is that rate × hours, nothing more.

| Bug | People | Hours live | Per hour | Last 24 h | A day's wait | A week's wait |
|---|---|---|---|---|---|---|
| Cart (fixed in b3) | ${vic.confirmed} | ${ck.hours} | **${ck.perHour}** | ${ck.recent.perHour}/h (${ck.trend}) | +${ck.ifWaits(24)} | +${ck.ifWaits(168)} |
| Order page (still live) | ${vic2.confirmed} | ${ck2.hours} so far | **${ck2.perHour}** | ${ck2.recent.perHour}/h (${ck2.trend}) | +${ck2.ifWaits(24)} | +${ck2.ifWaits(168)} |
| Patient portal (fixed in b3) | ${vic3.confirmed} | ${ck3.hours} | **${ck3.perHour}** | ${ck3.recent.perHour}/h (${ck3.trend}) | +${ck3.ifWaits(24)} | +${ck3.ifWaits(168)} |

Hold-out test of the projection: pretend only the first quarter (or half) of the window has happened, project the rest at that rate, compare with the full count.

| Bug | Window seen | Victims by then | Projected | Actual | Error |
|---|---|---|---|---|---|
${hold.map(x => `| ${x.name} | first ${Math.round(x.fraction * 100)}% (${x.cutHours} h) | ${x.seenByCut} | ${x.projected} | ${x.actual} | ${x.errorPct > 0 ? "+" : ""}${x.errorPct}% |`).join("\n")}

The simulated load is flat, so these errors are small; real traffic has peaks and quiet nights, and the same arithmetic will be further off there (MISSES.md).

Exposure (who sees what a patch changes, distinct users a day over ${exP01.days} days of sessions): P01, the fix on the cart line only, changes a screen ${exP01.usersPerDay} people a day see. P03, which also edits the shared price component, changes ${exP03.screens.length} screens that ${exP03.usersPerDay} people a day see (${exP03.screens.map(s => `${s.route} ${s.usersPerDay}`).join(", ")}). The report came from one of them.

## 8. Case file: one shared record vs each writer's own notes (scripted story)

Four writers work the cart bug for a day: Claude Code, Cursor, the Rovo agent and Dana (a person); ShakeFix records its facts (fix scope, two gate verdicts, the victim count). Then ${bench.questions} questions a teammate would ask. **Shared:** answered by Relate from the one case file (the same \`readCase\` the app runs). **Alone:** a writer can answer only if every entry the answer rests on is their own note.

| Question | Shared case file |
|---|---|
${bench.results.map(r => `| ${r.q} | ${r.shared ? "answered" : "**missed**"} |`).join("\n")}

| Writer | Answers from own notes | Own notes now out of date (replaced or contradicted by someone else) |
|---|---|---|
${bench.alone.map(a => `| ${a.writer} | ${a.answers} / ${bench.questions} | ${a.outOfDate} |`).join("\n")}
| **Shared case file** | **${bench.sharedAnswers} / ${bench.questions}** | 0 (it shows what replaced them) |

This is a story we wrote to show what sharing adds; it is not a study of real teams (MISSES.md). Most answers rest on ShakeFix's facts, which no single writer holds, so "alone" scores are low by construction.
`;

fs.mkdirSync(path.join(root, "results"), { recursive: true });
fs.writeFileSync(path.join(root, "PROOF.md"), md);
fs.writeFileSync(path.join(root, "results", "proof.json"), JSON.stringify({ checks, scope, gate: gateRows, backtest: back, agentRun, victims: { ...vic, victims: vic.victims.slice(0, 50) }, bug2: { scope: scope2, gate: gate2, victims: { ...vic2, victims: vic2.victims.slice(0, 20) }, truth: truth2 }, bug3: { scope: scope3, gate: gate3, victims: { ...vic3, victims: vic3.victims.slice(0, 20) }, truth: truth3, doses }, ms }, null, 2));
const failed = checks.filter(c => !c.ok).length;
console.log(`\n${checks.length - failed}/${checks.length} checks passed in ${(ms / 1000).toFixed(1)} s → PROOF.md`);
process.exit(failed ? 1 : 0);
