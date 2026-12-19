// CASE FILE: one shared record per bug for everyone working it — coding agents over MCP, the Rovo agent, people in
// the panel, and ShakeFix itself. Inspired by "one shared context graph for a team's agents": each actor writes
// claims, questions and decisions; nothing is deleted (an entry is REPLACED); every link is timestamped, so the
// case file can be read as of any moment. Relate + Cypher answer the four questions (data-src/shakefix.cypher):
//   what do we believe now · what did we believe then · where do we disagree · does this decision still stand.
// The twist for ShakeFix: agents' claims are checked against the code graph and the victim count. When an agent
// says "only CartItem.tsx changed" or "nobody else was affected", ShakeFix records the fact that contradicts it.
// Pure functions over a plain JSON document; no Forge imports (the panel, the tools and the tests share them).
import { Graph } from "./graph.js";
import { parseQueries } from "./core.js";
import QUERIES from "../data/queries.js";

const Q = parseQueries(QUERIES);
export const TYPES = ["claim", "question", "decision", "fact"];
export const LINKS = ["SUPPORTS", "CONTRADICTS", "REPLACES", "ANSWERS"];
export const MAX_ENTRIES = 150;
const MAX_TEXT = 500;

export const newCase = () => ({ entries: [], links: [], facts: {}, seq: 0 });

// entry: { type, text, by, byKind: "agent"|"person"|"shakefix", accountId?, kind?, asserts?,
//          supports?: [id], contradicts?: [id], replaces?: [id], answers?: [id], restsOn?: [id] }
// restsOn (for a decision) is the evidence it rests on: each becomes (evidence)-[:SUPPORTS]->(decision).
export function addEntry(doc, e, at = Date.now()) {
  if (!TYPES.includes(e.type)) throw new Error(`type must be one of ${TYPES.join(", ")}`);
  const text = String(e.text ?? "").trim().slice(0, MAX_TEXT);
  if (!text) throw new Error("an entry needs text");
  if (doc.entries.length >= MAX_ENTRIES) throw new Error(`this case file is full (${MAX_ENTRIES} entries): replace old entries instead of adding new ones`);
  const known = new Set(doc.entries.map(x => x.id));
  const ids = k => [].concat(e[k] ?? []).map(String).filter(Boolean);
  for (const k of ["supports", "contradicts", "replaces", "answers", "restsOn"]) {
    for (const id of ids(k)) if (!known.has(id)) throw new Error(`${k}: no entry ${id} in this case file`);
  }
  if (e.type !== "question" && ids("answers").length && e.type === "fact") throw new Error("facts do not answer questions");
  const id = `E${++doc.seq}`;
  const entry = { id, at, type: e.type, text, by: String(e.by ?? "someone").slice(0, 80), byKind: e.byKind ?? "person", kind: e.kind ?? null,
    accountId: e.accountId ?? null, asserts: e.asserts ?? null };
  doc.entries.push(entry);
  for (const to of ids("supports")) link(doc, "SUPPORTS", id, to, at);
  for (const from of ids("restsOn")) link(doc, "SUPPORTS", from, id, at);
  for (const to of ids("contradicts")) link(doc, "CONTRADICTS", id, to, at, e.why ?? null);
  for (const to of ids("replaces")) link(doc, "REPLACES", id, to, at);
  for (const to of ids("answers")) link(doc, "ANSWERS", id, to, at);
  return entry;
}

export function link(doc, type, from, to, at = Date.now(), why = null) {
  if (!LINKS.includes(type)) throw new Error(`link must be one of ${LINKS.join(", ")}`);
  if (from === to) return;
  if (doc.links.some(l => l.type === type && l.from === from && l.to === to)) return;
  doc.links.push({ type, from, to, at, why });
}

// ShakeFix's own facts (gate verdict, victim count, fix scope). A new fact of the same kind REPLACES the last one,
// then every current claim is checked against the facts again.
export function recordFact(doc, kind, text, data, at = Date.now()) {
  const prev = doc.facts[kind];
  const e = addEntry(doc, { type: "fact", kind, text, by: "ShakeFix (code graph)", byKind: "shakefix", replaces: prev ? [prev.id] : [] }, at);
  doc.facts[kind] = { id: e.id, ...data };
  checkClaims(doc, at);
  return e;
}

// What a claim may assert, so it can be checked (agents fill these over MCP; people in the panel):
//   affected: number          "N people were affected"            vs the victim count
//   onlyFiles: [file]         "the fix changes only these files"  vs the gate's rows
//   rootCauseFile: file       "the bug is in this file"           vs the fix scope (render path)
//   safeToMerge: true         "this fix is safe to merge"         vs the gate verdict
// Returns the contradictions it added: { from: fact id, to: claim id, why }.
export function checkClaims(doc, at = Date.now()) {
  const gone = new Set(doc.links.filter(l => l.type === "REPLACES").map(l => l.to));
  const f = doc.facts;
  const added = [];
  const base = p => String(p).split("/").pop();
  for (const c of doc.entries) {
    if (c.type === "fact" || gone.has(c.id) || !c.asserts) continue;
    const a = c.asserts;
    const hit = (fact, why) => {
      if (!fact || gone.has(fact.id) || doc.links.some(l => l.type === "CONTRADICTS" && l.from === fact.id && l.to === c.id)) return;
      link(doc, "CONTRADICTS", fact.id, c.id, at, why);
      added.push({ from: fact.id, to: c.id, why });
    };
    if (a.affected != null && f.victims && Number(a.affected) !== f.victims.count) {
      hit(f.victims, `the claim says ${a.affected} affected; the graph and the replay found ${Number(f.victims.count).toLocaleString("en-US")}`);
    }
    if (Array.isArray(a.onlyFiles) && f.gate) {
      const said = new Set(a.onlyFiles.map(base));
      const extra = f.gate.files.filter(x => !said.has(base(x)));
      if (extra.length) hit(f.gate, `the claim says only ${[...said].join(", ")}; the patch the gate checked also changes ${extra.map(base).join(", ")}`);
    }
    if (a.rootCauseFile && f.scope && !f.scope.files.some(x => base(x) === base(a.rootCauseFile))) {
      hit(f.scope, `${base(a.rootCauseFile)} is not on the path from ${f.scope.route} to what the user pointed at (${f.scope.element})`);
    }
    if (a.safeToMerge === true && f.gate && f.gate.verdict !== "ALLOW") {
      hit(f.gate, `the claim says safe to merge; the gate says ${f.gate.verdict}${f.gate.note ? ` (${f.gate.note})` : ""}`);
    }
  }
  return added;
}

// Read the case file as of a moment: Relate loads the entries and links, the named Cypher statements answer.
export function readCase(doc, asOf = Date.now()) {
  const g = new Graph();
  try {
    g.run("CREATE INDEX entry_id IF NOT EXISTS FOR (n:Entry) ON (n.id)");
    if (doc.entries.length) {
      g.run("UNWIND $rows AS x CREATE (:Entry {id: x.id, at: x.at, type: x.type, kind: x.kind, text: x.text, by: x.by, byKind: x.byKind})",
        { rows: doc.entries.map(e => ({ id: e.id, at: e.at, type: e.type, kind: e.kind ?? "", text: e.text, by: e.by, byKind: e.byKind })) });
    }
    for (const type of LINKS) {
      const rows = doc.links.filter(l => l.type === type).map(l => ({ from: l.from, to: l.to, at: l.at, why: l.why ?? "" }));
      if (rows.length) g.run(`UNWIND $rows AS x MATCH (a:Entry {id: x.from}), (b:Entry {id: x.to}) CREATE (a)-[:${type} {at: x.at, why: x.why}]->(b)`, { rows });
    }
    const replaced = g.run(Q.case_replaced, { asOf });
    const gone = replaced.map(r => r.id);
    const current = g.run(Q.case_current, { asOf, gone });
    const disagreements = g.run(Q.case_disagreements, { asOf, gone });
    const open = g.run(Q.case_open_questions, { asOf, gone });
    const rests = g.run(Q.case_rests_on, { asOf, gone });
    const byId = Object.fromEntries(doc.entries.map(e => [e.id, e]));
    const replacedBy = Object.fromEntries(replaced.map(r => [r.id, r.replacedBy]));
    const words = id => byId[id]?.text ?? id;
    const decisions = new Map();
    for (const r of rests) {
      const d = decisions.get(r.decision) ?? { id: r.decision, text: words(r.decision), by: byId[r.decision]?.by, restsOn: new Set(), broken: [] };
      if (r.support) d.restsOn.add(r.support);
      if (r.problem && !d.broken.some(b => b.id === r.support)) {
        const why = r.problem === "replaced"
          ? `"${words(r.support)}" was replaced by "${words(replacedBy[r.support])}"`
          : `"${words(r.support)}" is contradicted: ${disagreements.filter(x => x.from === r.support || x.to === r.support).map(x => x.why || words(x.from === r.support ? x.to : x.from)).join("; ")}`;
        d.broken.push({ id: r.support, problem: r.problem, chain: r.chain, why });
      }
      decisions.set(r.decision, d);
    }
    const out = {
      asOf,
      current: current.map(e => ({ ...e, accountId: byId[e.id]?.accountId ?? null, asserts: byId[e.id]?.asserts ?? null })),
      replaced: replaced.map(r => ({ id: r.id, text: words(r.id), replacedBy: r.replacedBy })),
      disagreements: disagreements.map(d => ({ ...d, fromText: words(d.from), toText: words(d.to), fromBy: byId[d.from]?.by, toBy: byId[d.to]?.by })),
      openQuestions: open,
      decisions: [...decisions.values()].map(d => ({ id: d.id, text: d.text, by: d.by, restsOn: [...d.restsOn], stands: d.broken.length === 0, broken: d.broken })),
      moments: doc.entries.map(e => ({ at: e.at, id: e.id, label: `${e.id} · ${e.byKind === "shakefix" ? "ShakeFix" : e.by}: ${e.text.slice(0, 60)}` })),
      engine: { name: "Relate (WASM) 1.5.0", statements: g.statements },
    };
    out.summary = summaryOf(out);
    return out;
  } finally {
    g.close();
  }
}

export function summaryOf(v) {
  const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;
  const falls = v.decisions.filter(d => !d.stands);
  const parts = [
    n(v.current.filter(e => e.type !== "question").length, "current entry", "current entries"),
    n(v.disagreements.length, "disagreement", "disagreements"),
    n(v.openQuestions.length, "open question", "open questions"),
  ];
  if (v.decisions.length) parts.push(falls.length ? `${n(falls.length, "decision", "decisions")} no longer ${falls.length === 1 ? "stands" : "stand"}` : `${n(v.decisions.length, "decision", "decisions")}, all standing`);
  const lead = falls[0] ? ` First: "${falls[0].text}" no longer stands, because ${falls[0].broken[0].why}.` : v.disagreements[0] ? ` First disagreement: ${v.disagreements[0].why || `"${v.disagreements[0].fromText}" vs "${v.disagreements[0].toText}"`}.` : "";
  return parts.join(" · ") + "." + lead;
}
