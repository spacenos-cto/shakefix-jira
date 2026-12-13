// Real-world backtest: ShakeFix's file-level patch gate on merged pull requests written by AI coding agents
// (GitHub Copilot coding agent, Cursor background agent) in a public Next.js app (Official-MoonDao/MoonDAO, ui/).
//   node scripts/agent-backtest.mjs           prints the table and the comparison with what really happened
//   node scripts/agent-backtest.mjs --write   also stores verdict + per-file rows in data-src/agent-prs.json
// Inputs: data-src/agent-prs.json (hand labels written before the gate ran, file lists, real outcomes) and
// data-src/agent-graphs/<repo>.json (code graph at each PR's base commit, built with cli/scan.mjs).
// Same engine as the app: createCore + Relate (WASM) + the Cypher in src/data/queries.js. No network.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createCore } from "../src/shakefix/core.js";
import { Graph } from "../src/shakefix/graph.js";
import QUERIES from "../src/data/queries.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const casesPath = path.join(root, "data-src", "agent-prs.json");
const data = JSON.parse(fs.readFileSync(casesPath, "utf8"));

// Rebuild each base-commit graph from the delta chain.
const graphs = new Map(); // `${repo}@${pr}` -> codegraph
for (const f of fs.readdirSync(path.join(root, "data-src", "agent-graphs"))) {
  const g = JSON.parse(fs.readFileSync(path.join(root, "data-src", "agent-graphs", f), "utf8"));
  const cur = new Set();
  for (const s of g.steps) {
    for (const k of s.del) cur.delete(k);
    for (const k of s.add) cur.add(k);
    const nodes = { File: [], Symbol: [], Screen: [], Element: [], Test: [], ApiRoute: [], Service: [] };
    const rels = { ENTRY: [], RENDERS: [], USES: [], IN: [], EMITS: [], CHECKS: [], VISITS: [], CALLS_API: [], HANDLED_BY: [], CALLS_RPC: [], OWNS: [], WRAPS: [] };
    for (const k of cur) {
      const [head, a, b] = k.split("\t");
      if (head[0] === "N") nodes[head.slice(1)].push(JSON.parse(a));
      else rels[head.slice(1)].push({ from: a, to: b });
    }
    graphs.set(`${g.repo}@${s.pr}`, { nodes, rels });
  }
}

const rows = [];
for (const c of data.cases) {
  const prNum = Number(c.pr.split("/").pop());
  const codegraph = graphs.get(`${c.repo}@${prNum}`);
  if (!codegraph) throw new Error(`no graph for ${c.id}`);
  const core = createCore({ newGraph: () => new Graph(), queriesText: QUERIES, codegraph });
  const routeOk = codegraph.nodes.Screen.some(s => s.route === c.route);
  const ownerOk = codegraph.nodes.File.some(f => f.path === c.ownerFile);
  // A route that is not a Screen in the graph makes checkFiles return ALLOW with zero rows: refuse that case.
  if (!routeOk || !ownerOk) throw new Error(`${c.id}: route ${c.route} or ownerFile ${c.ownerFile} is not in the base-commit graph`);
  const shake = core.openShake({ shakeId: c.id, route: c.route, ownerFile: c.ownerFile, element: c.element ?? undefined });
  const r = core.checkFiles(shake, c.files);
  if (r.files.length !== c.files.length) throw new Error(`${c.id}: gate returned ${r.files.length} rows for ${c.files.length} files`);
  // Second run: everything the agent touched in any of its commits (catches changes it later undid).
  const draft = c.agentDraftExtraFiles?.length ? core.checkFiles(shake, [...c.files, ...c.agentDraftExtraFiles.map(file => ({ file, newFile: false }))]) : null;
  core.closeShake(shake);
  c.verdict = r.verdict;
  c.rows = r.files.map(f => ({ file: f.file, verdict: f.verdict, why: f.why, ...(f.via?.length ? { via: f.via } : {}) }));
  c.scopeSize = shake.scope?.length ?? null;
  if (draft) c.draftVerdict = draft.verdict;
  rows.push({ c, routeOk, ownerOk, scope: r, draft });
}

// Table
const short = f => f.replace(/^ui\//, "");
console.log("\nShakeFix gate vs merged AI-agent PRs (file level)\n");
for (const { c, routeOk, ownerOk } of rows) {
  const n = c.pr.split("/").pop();
  const out = c.outcome.needsCorrection ? (c.outcome.followUpWithin30d ? "FOLLOW-UP" : "REVIEW-UNDO") : "clean";
  console.log(`#${n.padEnd(5)} ${c.verdict.padEnd(5)} ${out.padEnd(11)} ${c.agent.startsWith("GitHub") ? "Copilot" : "Cursor "}  ${c.route}  owner=${short(c.ownerFile)}${routeOk && ownerOk ? "" : "  [label not in graph]"}`);
  for (const r of c.rows) console.log(`        ${r.verdict.padEnd(5)} ${short(r.file)}  (${r.why})`);
  if (c.draftVerdict) console.log(`        draft (incl. ${c.agentDraftExtraFiles.map(short).join(", ")} the agent later undid): ${c.draftVerdict}`);
}

// Summary
const n = rows.length, tally = v => rows.filter(r => r.c.verdict === v).length;
const bad = rows.filter(r => r.c.outcome.needsCorrection), ok = rows.filter(r => !r.c.outcome.needsCorrection);
const flagged = rs => rs.filter(r => r.c.verdict !== "ALLOW").length;
const fileTally = v => rows.flatMap(r => r.c.rows).filter(x => x.verdict === v).length;
const reasons = {};
for (const x of rows.flatMap(r => r.c.rows)) reasons[x.why.replace(/drawn on .*/, "drawn on other screens")] = (reasons[x.why.replace(/drawn on .*/, "drawn on other screens")] ?? 0) + 1;
console.log(`\n${n} PRs: ALLOW ${tally("ALLOW")} / HOLD ${tally("HOLD")} / BLOCK ${tally("BLOCK")}`);
console.log(`Files: ${rows.flatMap(r => r.c.rows).length} (ALLOW ${fileTally("ALLOW")} / HOLD ${fileTally("HOLD")} / BLOCK ${fileTally("BLOCK")})`);
console.log("Per-file reasons:", reasons);
console.log(`Needed a correction (follow-up fix/revert within 30 days, or reviewer asked to undo an unrelated change): ${bad.length} -> gate HOLD/BLOCK ${flagged(bad)} of ${bad.length}`);
console.log(`Clean afterwards: ${ok.length} -> gate HOLD/BLOCK ${flagged(ok)} of ${ok.length} (false alarms at PR level)`);
const allowed = rows.filter(r => r.c.verdict === "ALLOW");
console.log(`Gate ALLOWED ${allowed.length}; of those needed a correction: ${allowed.filter(r => r.c.outcome.needsCorrection).length}`);
const drafts = rows.filter(r => r.c.draftVerdict);
if (drafts.length) console.log(`Agent drafts with files it later undid: ${drafts.length}; draft verdicts: ${drafts.map(r => `#${r.c.pr.split("/").pop()} ${r.c.draftVerdict}`).join(", ")}`);
const unlabelled = rows.filter(r => !r.routeOk || !r.ownerOk);
if (unlabelled.length) console.log(`Labels not found in the graph: ${unlabelled.map(r => r.c.id).join(", ")}`);

if (process.argv.includes("--write")) {
  fs.writeFileSync(casesPath, JSON.stringify(data, null, 1));
  console.log(`\nwrote verdicts to ${path.relative(root, casesPath)}`);
}
