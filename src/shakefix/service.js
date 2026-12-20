// ShakeFix service: the three questions a Jira bug can ask. Pure functions, no Forge imports, so the
// Forge handlers (src/index.js), the Rovo/MCP actions and the offline proof (scripts/proof.mjs) all call
// exactly this code. Every decision is a Cypher statement run by Relate (data/queries.js); AI never decides.
import { createCore } from "./core.js";
import { isTestFile } from "./gate.js";
import { loadCodeGraph } from "./load.js";
import { Graph, initMs } from "./graph.js";
import QUERIES from "../data/queries.js";
import DEMO from "../data/demo-data.js";
import { clock, clockView, holdOut, exposure, demoVisitors } from "./clock.js";

export { clock, clockView, holdOut, exposure, demoVisitors };

// Two demo apps ("packs"): the OpenTelemetry Astronomy Shop and the Foo Medical patient portal. Each has its own
// code graph, catalog (products or medications) and builds.
const packOf = id => DEMO.packs[id] ?? DEMO.packs.shop;
const packCores = Object.fromEntries(Object.entries(DEMO.packs).map(([id, p]) => [id, createCore({ newGraph: () => new Graph(), queriesText: QUERIES, codegraph: p.codegraph })]));
const core = packCores.shop;
const Q = core.Q;

export const demo = DEMO;
export { isTestFile };

// Fix collision: which other open fixes edit the same files (and functions) as this one. Cypher decides.
// fixes: [{ issue, edits: [{ file, fn }] }] including this issue's own fix.
export function fixCollisions(issue, fixes) {
  const g = new Graph();
  try {
    g.run(Q.load_fixes, { fixes: fixes.filter(f => f.edits.length) });
    return g.run(Q.fix_collisions, { issue }).map(r => ({ issue: r.issue, files: r.files, sameFunctions: (r.sameFunctions ?? []).filter(Boolean) }));
  } finally {
    g.close();
  }
}

// Read-back: the count and the one value a person must type back before a notice task closes.
// The value is the right one from the report itself ("My doctor prescribed 2.5 mg", "it should be $349.95").
export function readBackFacts(v) {
  if (v.own) return { count: v.confirmed, value: null, label: null };
  const said = String(v.shake?.said ?? "");
  const rx = bugOf(v.shake).rule === "roundDose";
  const m = rx ? said.match(/\d+(?:\.\d+)?\s?mg/g) : said.match(/\$\d[\d,]*(?:\.\d+)?/g);
  return { count: v.confirmed, value: m ? m[m.length - 1] : null, label: rx ? "the prescribed dose" : "the right price" };
}

// Two demo bugs on two screens. A shake names its bug in payload.demoBug; shakes without one are the cart bug.
export const bugs = () => Object.values(DEMO.bugs).map(({ id, title, payload, introducedIn, fixedIn, truthCount }) => ({ id, title, route: payload.route, said: payload.said, introducedIn, fixedIn, truthCount }));
export const bugOf = payload => DEMO.bugs[payload?.demoBug] ?? DEMO.bugs.cart;
export const samplePatches = payload => {
  const ids = new Set(bugOf(payload).patchIds);
  return DEMO.patches.filter(p => ids.has(p.id)).map(({ id, title, expect }) => ({ id, title, expect }));
};
export const samplePatch = id => DEMO.patches.find(p => p.id === id) ?? null;

// A shake payload attached to an issue. issueKey becomes the shake id so every graph is per issue.
export function demoShake(issueKey, bugId = "cart") {
  const bug = DEMO.bugs[bugId];
  if (!bug) throw new Error(`No demo bug "${bugId}". Pick one of: ${Object.keys(DEMO.bugs).join(", ")}.`);
  return { ...bug.payload, shakeId: issueKey ?? bug.payload.shakeId };
}

// Replay rules: what the screen showed with the bug vs with the fix, for one line (price x quantity).
// Plain thousands separators (the Forge runtime's locale data may be minimal): 3500.5 -> "3,500.50".
const money = (u, n) => (u + n / 1e9).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const RULES = {
  // bug 1: CartItem rounds the carried nanos UP (Math.ceil) instead of down
  ceil: l => { const tn = l.nanos * l.quantity; return { bad: money(l.units * l.quantity + Math.ceil(tn / 1e9), tn % 1e9), good: money(l.units * l.quantity + Math.floor(tn / 1e9), tn % 1e9) }; },
  // bug 2: CheckoutItem passes the line cost with nanos forced to 0
  dropCents: l => { const tn = l.nanos * l.quantity, units = l.units * l.quantity + Math.floor(tn / 1e9); return { bad: money(units, 0), good: money(units, tn % 1e9) }; },
  // bug 3: DoseText rounds the dose (Math.round): 2.5 mg shows "3 mg", 0.125 mg shows "0 mg"
  roundDose: l => { const v = l.units + l.nanos / 1e9; return { bad: `${Math.round(v)} mg`, good: `${Number(v.toFixed(4))} mg` }; },
};

// A team's own code map (uploaded from CI) gets its own core; the demo shop uses the built-in one.
const coreFor = (codegraph, payload) => (codegraph ? createCore({ newGraph: () => new Graph(), queriesText: QUERIES, codegraph }) : packCores[bugOf(payload).pack] ?? core);

function withShake(payload, fn, codegraph = null) {
  const t = Date.now();
  const c = coreFor(codegraph, payload);
  const shake = c.openShake(payload);
  try {
    return { ...fn(shake, c), ms: Date.now() - t, engine: { name: "Relate (WASM) 1.5.0", initMs } };
  } finally {
    c.closeShake(shake);
  }
}

// 1. Which files may an AI fix touch, and which tests guard the screen?
export function fixScope(payload, codegraph = null) {
  return withShake(payload, shake => ({
    shakeId: shake.shakeId,
    route: payload.route,
    element: payload.element,
    ownerFile: shake.ownerFile,
    scope: shake.scope.map(s => ({ file: s.file, kind: s.kind, alsoOn: s.alsoOn, ifEdited: s.alsoOn.length ? "HOLD" : "ALLOW" })),
    guardTests: shake.guardTests,
  }), codegraph);
}

// 2. Gate a patch (unified diff): ALLOW / HOLD / BLOCK, one row per touched file or function.
// Screens that draw any of these files on the team's own code map (Relate, blast_radius query).
export function screensDrawing(codegraph, files) {
  const rows = createCore({ newGraph: () => new Graph(), queriesText: QUERIES, codegraph }).screensDrawing(files);
  return [...new Set(rows.flatMap(r => r.screens))];
}

export function checkPatch(payload, diff, codegraph = null) {
  if (typeof diff !== "string" || !diff.includes("+++ ")) throw new Error("check_patch needs a unified diff (the output of git diff).");
  return withShake(payload, (shake, c) => {
    const r = c.checkPatch(shake, diff);
    const fixedSymbols = [...new Set(r.touches.filter(t => t.symbol && !t.newFile).map(t => t.symbol))];
    return {
      shakeId: shake.shakeId,
      verdict: r.verdict,
      note: r.note,
      files: r.files.map(f => ({ file: f.file, fn: f.fn, verdict: f.verdict, why: f.why, via: f.via ?? [] })),
      fixedSymbols, // the functions this patch changes: what the silent-victim hunt follows
    };
  }, codegraph);
}

// Gate a change described only by its file list (used by the real-history backtest).
export function checkFiles(payload, files) {
  return withShake(payload, shake => {
    const r = core.checkFiles(shake, files);
    return { verdict: r.verdict, files: r.files.map(f => ({ file: f.file, verdict: f.verdict, why: f.why })) };
  });
}

// Runtime layer for the victim hunt, sized to fit one Forge call (25 s). Same node and relationship types as
// load.js#loadSessions, minus what the silent_victims / victim_lines statements never read: steps that showed
// no product (silent_victims requires a SHOWED product) and the NEXT chain between steps.
// The proof checks that the answers are identical (1,573 candidates, 1,450 confirmed).
function loadRuntimeLean(g, sessions, pack) {
  for (const [label, prop] of [["Session", "id"], ["Step", "id"], ["Product", "id"], ["Build", "id"]]) {
    g.run(`CREATE INDEX ${label.toLowerCase()}_${prop} IF NOT EXISTS FOR (n:${label}) ON (n.${prop})`);
  }
  g.run("UNWIND $rows AS x CREATE (:Product {id: x.id, name: x.name, units: x.units, nanos: x.nanos})", { rows: pack.catalog });
  g.run("UNWIND $rows AS x CREATE (:Build {id: x.id, label: x.label, deployedAt: x.deployedAt})", { rows: pack.builds });
  const chunk = 1000;
  for (let i = 0; i < sessions.length; i += chunk) {
    const part = sessions.slice(i, i + chunk).map(s => ({ ...s, steps: s.steps.filter(st => st.productId || st.lines?.length) }));
    g.run(`UNWIND $rows AS x MATCH (b:Build {id: x.build}) CREATE (:Session {id: x.id, user: x.user})-[:RAN]->(b)`,
      { rows: part.map(s => ({ id: s.id, user: s.user, build: s.build })) });
    g.run(`UNWIND $rows AS x MATCH (s:Session {id: x.sid}), (sc:Screen {route: x.route})
           CREATE (s)-[:STEP]->(:Step {id: x.id, i: x.i, t: x.t})-[:ON]->(sc)`,
      { rows: part.flatMap(s => s.steps.map(st => ({ sid: s.id, id: `${s.id}:${st.i}`, i: st.i, route: st.route, t: st.t }))) });
    g.run(`UNWIND $rows AS x MATCH (st:Step {id: x.step}), (p:Product {id: x.pid}) CREATE (st)-[:SHOWED {quantity: x.q}]->(p)`,
      { rows: part.flatMap(s => s.steps.flatMap(st => [
        ...(st.lines ?? []).map(([pid, q]) => ({ step: `${s.id}:${st.i}`, pid, q })),
        ...(st.productId ? [{ step: `${s.id}:${st.i}`, pid: st.productId, q: 1 }] : []),
      ])) });
  }
}

// 3. Silent victims: every other session that rendered the faulty function while the bad build was live.
// symbols: the functions the fix changes (from checkPatch.fixedSymbols). replay: confirm each candidate
// by re-running the price expression before/after the fix on exactly what that session saw.
export function silentVictims(payload, { symbols, sessions, replay = true }) {
  if (!symbols?.length) throw new Error("No fixed function known yet: gate a patch that changes code first.");
  const bug = bugOf(payload);
  const t0 = Date.now();
  const g = new Graph();
  try {
    const pack = packOf(bug.pack);
    loadCodeGraph(g, pack.codegraph);
    loadRuntimeLean(g, sessions, pack);
    g.run("UNWIND $ids AS id MATCH (b:Build {id: $b}), (s:Symbol {id: id}) CREATE (b)-[:CHANGED {change: 'introduced'}]->(s)", { ids: symbols, b: bug.introducedIn });
    if (bug.fixedIn) g.run("UNWIND $ids AS id MATCH (b:Build {id: $b}), (s:Symbol {id: id}) CREATE (b)-[:CHANGED {change: 'fixed'}]->(s)", { ids: symbols, b: bug.fixedIn });
    const loadMs = Date.now() - t0;
    const t1 = Date.now();
    const cand = [];
    for (const symbol of symbols) cand.push(...core.findSilentVictims(g, { symbol, shaker: payload.session }).candidates);
    const queryMs = Date.now() - t1;
    let confirmed = cand;
    if (replay) {
      const lines = g.run(Q.victim_lines, { sessions: cand.map(c => c.session), route: payload.route });
      const rule = RULES[bug.rule];
      const wrong = new Map();
      for (const l of lines) {
        const { good, bad } = rule(l);
        if (good !== bad && !wrong.has(l.session)) wrong.set(l.session, { product: l.product, quantity: l.quantity, shown: bad, right: good });
      }
      confirmed = cand.filter(c => wrong.has(c.session)).map(c => ({ ...c, ...wrong.get(c.session) }));
    }
    const names = Object.fromEntries(pack.catalog.map(p => [p.id, p.name]));
    // Ruled out, and why: every searched session lands in exactly one bucket.
    const exp = g.run(Q.exposure_by_window, { symbol: symbols[0] });
    const drewIn = exp.find(r => r.inWindow === true)?.sessions ?? 0, drewOut = exp.find(r => r.inWindow === false)?.sessions ?? 0;
    const reporter = sessions.some(s => s.id === payload.session) && drewIn > cand.length ? 1 : 0;
    const ruledOut = {
      replayShowedRightPrice: cand.length - confirmed.length,
      reportedItThemselves: reporter,
      drewItOnABuildWithoutTheBug: drewOut,
      neverDrewIt: sessions.length - drewIn - drewOut,
    };
    // Before -> after: sessions on the fix build or later that drew the same function. Replaying the OLD code on
    // exactly what they saw says how many would have been hurt without the fix (protected); the fixed build showed
    // them the right value (the fix's own replay rule, not a re-observed screen).
    let afterFix = null;
    if (bug.fixedIn && replay) {
      const after = g.run(Q.after_fix, { symbol: symbols[0] }).filter(a => a.session !== payload.session);
      const rule = RULES[bug.rule];
      const trig = new Set();
      if (after.length) for (const l of g.run(Q.victim_lines, { sessions: after.map(a => a.session), route: payload.route })) { const { good, bad } = rule(l); if (good !== bad) trig.add(l.session); }
      afterFix = { build: bug.fixedIn, drew: after.length, protected: trig.size };
    }
    return {
      shakeId: payload.shakeId,
      symbols,
      afterFix,
      candidates: cand.length,
      confirmed: confirmed.length,
      droppedByReplay: cand.length - confirmed.length,
      ruledOut,
      victims: confirmed.map(v => ({ ...v, productName: names[v.product] ?? v.product })),
      sessionsSearched: sessions.length,
      ms: { load: loadMs, query: queryMs, total: Date.now() - t0 },
      engine: { name: "Relate (WASM) 1.5.0", statements: g.statements },
      note: bug.pack === "pharmacy" ? "Patients and sessions are simulated (seed 20261213); medications are real drugs at real strengths." : "Sessions are simulated from the demo's own load-generator model (seed 20261211).",
    };
  } finally {
    g.close();
  }
}

// The bad-build window in plain words: first build that carried the bug -> the build that fixed it (or "now").
export function impactWindow(payload) {
  const bug = bugOf(payload);
  const b = Object.fromEntries(packOf(bug.pack).builds.map(x => [x.id, x]));
  const at = h => `day ${Math.floor(h / 24) + 1} ${String(Math.floor(h % 24)).padStart(2, "0")}:${String(Math.round((h % 1) * 60)).padStart(2, "0")}`;
  const intro = b[bug.introducedIn], fix = bug.fixedIn ? b[bug.fixedIn] : null;
  return { from: { build: intro.id, label: intro.label, at: at(intro.deployedAt) }, to: fix ? { build: fix.id, label: fix.label, at: at(fix.deployedAt) } : null };
}

// The bad-build window in hours on the data's clock, plus the latest moment the sessions cover ("now").
export function windowHours(payload, sessions) {
  const bug = bugOf(payload);
  const b = Object.fromEntries(packOf(bug.pack).builds.map(x => [x.id, x]));
  const fix = bug.fixedIn ? b[bug.fixedIn] : null;
  return { fromH: b[bug.introducedIn].deployedAt, toH: fix ? fix.deployedAt : null, nowH: demoVisitors(sessions).nowH };
}

// THE CLOCK for a demo bug: people per hour while the bad build was live, from the victims the hunt found
// (firstSeen is in seconds on the data's clock) and the impact window.
export function bugClock(payload, victims, sessions) {
  return clock(victims.map(v => v.firstSeen / 3600), windowHours(payload, sessions));
}

// EXPOSURE for a patch: the screens that draw each changed file (blast_radius Cypher on the code graph), then how
// many distinct users a day opened any of them, next to the one screen the report came from.
// files: the gate's rows [{ file, verdict, fn }]; tests and new files carry no screen.
// traffic: { visitors, spanDays } (demoVisitors(sessions) for a demo app; a team's uploaded sessions for its own).
export function patchExposure(payload, files, traffic, codegraph = null) {
  const c = coreFor(codegraph, payload);
  const changed = [...new Set(files.filter(f => !isTestFile(f.file) && f.fn !== "(new file)").map(f => f.file))];
  const drawn = changed.length ? c.screensDrawing(changed) : [];
  const { visitors, spanDays } = Array.isArray(traffic) ? demoVisitors(traffic) : traffic;
  const perFile = drawn.map(r => ({ file: r.file, screens: r.screens ?? [] }));
  const screens = [...new Set(perFile.flatMap(f => f.screens))];
  const all = exposure(visitors, screens, spanDays);
  const asked = exposure(visitors, [payload.route], spanDays);
  const byRoute = Object.fromEntries(all.screens.map(s => [s.route, s.usersPerDay]));
  return {
    screens: all.screens,                               // every screen the patch can change, with users/day
    usersPerDay: all.usersPerDay,                       // distinct users/day who see any of them
    asked: { route: payload.route, usersPerDay: asked.usersPerDay },
    perFile: perFile.map(f => ({ file: f.file, screens: f.screens, usersPerDay: f.screens.length ? exposure(visitors, f.screens, spanDays).usersPerDay : 0 })).sort((a, b) => b.usersPerDay - a.usersPerDay),
    unasked: all.screens.filter(s => s.route !== payload.route).map(s => ({ route: s.route, usersPerDay: byRoute[s.route] })),
    days: all.days,
  };
}

// A notice a support team could send, in plain words (drafted, never sent by the app).
export function noticeText(v, payload) {
  const where = bugOf(payload).screenWords;
  if (bugOf(payload).rule === "roundDose") {
    const day = Math.floor(v.firstSeen / 86400) + 1, hh = String(Math.floor((v.firstSeen % 86400) / 3600)).padStart(2, "0");
    return `On day ${day} around ${hh}:00 the medication list in your patient portal showed ${v.productName} as ${v.shown}. Your prescribed dose is ${v.right}, and your prescription itself was never changed. Please keep taking ${v.right} as prescribed, and call your pharmacy or care team if you changed what you took. We have fixed the display.`;
  }
  const day = Math.floor(v.firstSeen / 86400) + 1, hh = String(Math.floor((v.firstSeen % 86400) / 3600)).padStart(2, "0"), mm = String(Math.floor((v.firstSeen % 3600) / 60)).padStart(2, "0");
  return `On day ${day} ${hh}:${mm} your ${where} showed ${v.productName} x${v.quantity} at $${v.shown}. The right price is $${v.right}, and you were always charged the right amount. ${bugOf(payload).fixedIn ? "We've fixed the display." : "We're fixing the display now."}`;
}
