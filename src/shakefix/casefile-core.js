// CASE FILE core: one shared record per bug for everyone working it. Pure logic over a plain JSON document; the host
// supplies the graph engine (Relate) and the Cypher text, so the Forge app and the offline agent copy (cli/case.mjs)
// run exactly the same code.
//
// What it answers, each as one named Cypher statement (data-src/shakefix.cypher, case_*):
//   what do we believe now · what did we believe then (as of any moment) · where do we disagree · which questions are
//   open · does each decision still stand (SUPPORTS followed back, tested against REPLACES and CONTRADICTS) · search ·
//   what has been said about one file.
// What ShakeFix adds: its own facts (fix scope, gate verdicts, victim count) and checks of agents' claims against them.
//
// Tamper evidence: every entry and link is a numbered change in one hash chain (sha-256 over the previous hash and the
// change), signed with Ed25519 by whoever applied it (the ShakeFix app; an offline agent signs its own entries too).
// Change one character anywhere and verifyChain() names the first broken change.
import { createHash, sign as edSign, verify as edVerify, createPublicKey } from "node:crypto";

export const TYPES = ["claim", "question", "decision", "fact", "reply"];
export const LINKS = ["SUPPORTS", "CONTRADICTS", "REPLACES", "ANSWERS", "REPLIES_TO"];
export const MAX_ENTRIES = 120;
export const MAX_LINKS = 240;
const MAX_TEXT = 400;
const ZERO = "0".repeat(64);

export const newCase = () => ({ v: 2, entries: [], links: [], facts: {}, readers: {}, seq: 0, n: 0, head: ZERO });

// ---------- hash chain ----------
export const canon = x => (Array.isArray(x) ? `[${x.map(canon).join(",")}]`
  : x && typeof x === "object" ? `{${Object.keys(x).filter(k => x[k] !== undefined).sort().map(k => `${JSON.stringify(k)}:${canon(x[k])}`).join(",")}}`
    : JSON.stringify(x ?? null));
const body = item => { const { h, s, k, ...rest } = item; return rest; };
export const sha = s => createHash("sha256").update(s).digest("hex");
export const keyId = publicKeyPem => sha(publicKeyPem.trim()).slice(0, 16);

// signer: { keyId, privateKey (KeyObject or PEM) } — set once per process by the host. Without one, changes are
// chained (tamper-evident) but unsigned.
let signer = null;
export function setSigner(s) { signer = s; }

function chain(doc, item) {
  item.c = ++doc.n;
  item.h = sha(`${doc.head}\n${canon(body(item))}`);
  if (signer) { item.k = signer.keyId; item.s = edSign(null, Buffer.from(item.h, "hex"), signer.privateKey).toString("base64"); }
  doc.head = item.h;
  return item;
}

// Older case files (before the chain): number and chain what is there, in the order it was recorded.
export function migrate(doc) {
  doc.readers ??= {};
  if (doc.v === 2) return doc;
  doc.n = 0; doc.head = ZERO;
  const all = [...doc.entries.map(x => ({ x, at: x.at, o: 0 })), ...doc.links.map(x => ({ x, at: x.at, o: 1 }))].sort((a, b) => a.at - b.at || a.o - b.o);
  for (const { x } of all) { delete x.c; delete x.h; delete x.s; delete x.k; chain(doc, x); }
  doc.v = 2; doc.chainedAt = Date.now();
  return doc;
}

// publicKeys: { [keyId]: PEM }. Returns { ok, changes, signed, head, broken: { c, id, why } | null }.
export function verifyChain(doc, publicKeys = {}) {
  const items = [...doc.entries, ...doc.links].sort((a, b) => a.c - b.c);
  let head = ZERO, signed = 0;
  for (const [i, it] of items.entries()) {
    const where = { c: it.c, id: it.id ?? `${it.type} ${it.from}→${it.to}` };
    if (it.c !== i + 1) return { ok: false, changes: items.length, signed, head, broken: { ...where, why: `change ${i + 1} is missing` } };
    const h = sha(`${head}\n${canon(body(it))}`);
    if (h !== it.h) return { ok: false, changes: items.length, signed, head, broken: { ...where, why: "its content does not match its hash: it was changed after it was recorded" } };
    if (it.s) {
      const pem = publicKeys[it.k];
      if (!pem) return { ok: false, changes: items.length, signed, head, broken: { ...where, why: `signed by an unknown key ${it.k}` } };
      if (!edVerify(null, Buffer.from(h, "hex"), createPublicKey(pem), Buffer.from(it.s, "base64"))) return { ok: false, changes: items.length, signed, head, broken: { ...where, why: "its signature does not verify" } };
      signed++;
    }
    if (it.as) { // an offline agent's own signature over what it wrote
      const pem = publicKeys[it.ak];
      if (!pem || !edVerify(null, Buffer.from(sha(canon(authored(it))), "hex"), createPublicKey(pem), Buffer.from(it.as, "base64"))) {
        return { ok: false, changes: items.length, signed, head, broken: { ...where, why: "the agent's own signature does not verify" } };
      }
    }
    head = h;
  }
  if (head !== doc.head) return { ok: false, changes: items.length, signed, head, broken: { c: items.length, id: "-", why: "the chain head does not match: a change was removed" } };
  return { ok: true, changes: items.length, signed, head, broken: null };
}

// What an offline agent signs for one entry it wrote (so ShakeFix can prove the agent, not the server, wrote it).
export const authored = e => ({ type: e.type, text: e.text, by: e.by, writtenAt: e.writtenAt ?? e.at, asserts: e.asserts ?? null });
export const normText = t => String(t ?? "").trim().slice(0, MAX_TEXT);

// The checkable parts of a claim, from tool or form input. Shared by the app and the offline copy, so both sign and
// check exactly the same object.
export function assertsFrom(input) {
  const a = {};
  if (input.affected != null && input.affected !== "") {
    const k = Number(String(input.affected).replace(/,/g, ""));
    if (!Number.isFinite(k) || k < 0) throw new Error("affected must be a number of people");
    a.affected = k;
  }
  const files = [].concat(input.onlyFiles ?? []).flatMap(x => String(x).split(",")).map(x => x.trim()).filter(Boolean);
  if (files.length) a.onlyFiles = files.slice(0, 20);
  if (input.rootCauseFile) a.rootCauseFile = String(input.rootCauseFile).trim().slice(0, 200);
  if (input.safeToMerge === true || input.safeToMerge === "true") a.safeToMerge = true;
  return Object.keys(a).length ? a : null;
}
// An offline agent signs each entry it writes with its own Ed25519 key; ShakeFix checks it before applying.
export function signAuthored(input, by, privateKey) {
  const payload = authored({ type: input.type, text: normText(input.text), by: String(by).slice(0, 80), writtenAt: input.writtenAt, asserts: assertsFrom(input) });
  return edSign(null, Buffer.from(sha(canon(payload)), "hex"), privateKey).toString("base64");
}
export function checkAuthored(input, by, publicKeyPem, sig) {
  const payload = authored({ type: input.type, text: normText(input.text), by: String(by).slice(0, 80), writtenAt: input.writtenAt, asserts: assertsFrom(input) });
  try { return edVerify(null, Buffer.from(sha(canon(payload)), "hex"), createPublicKey(publicKeyPem), Buffer.from(String(sig), "base64")); } catch { return false; }
}

// ---------- writing ----------
// entry: { type, text, by, byKind: "agent"|"person"|"shakefix", authorId?, accountId?, kind?, asserts?, about?: [topic],
//          supports?, contradicts?, replaces?, answers?, replyTo?, restsOn?: [id], why?, writtenAt?, as?, ak? }
export function addEntry(doc, e, at = Date.now()) {
  migrate(doc);
  if (!TYPES.includes(e.type)) throw new Error(`type must be one of ${TYPES.join(", ")}`);
  const text = String(e.text ?? "").trim().slice(0, MAX_TEXT);
  if (!text) throw new Error("an entry needs text");
  if (doc.entries.length >= MAX_ENTRIES) throw new Error(`this case file is full (${MAX_ENTRIES} entries): replace old entries instead of adding new ones`);
  const known = new Map(doc.entries.map(x => [x.id, x]));
  const ids = k => [].concat(e[k] ?? []).map(String).filter(Boolean);
  for (const k of ["supports", "contradicts", "replaces", "answers", "replyTo", "restsOn"]) {
    for (const id of ids(k)) if (!known.has(id)) throw new Error(`${k}: no entry ${id} in this case file`);
  }
  for (const id of ids("answers")) if (known.get(id).type !== "question") throw new Error(`${id} is not a question: use replyTo`);
  const id = `E${++doc.seq}`;
  const entry = {
    id, at, type: e.type, text, by: String(e.by ?? "someone").slice(0, 80), byKind: e.byKind ?? "person",
    authorId: e.authorId ?? (e.byKind === "shakefix" ? "shakefix" : e.byKind === "agent" ? `agent:${String(e.by ?? "").toLowerCase()}` : e.accountId ? `acct:${e.accountId}` : null),
    kind: e.kind ?? null, accountId: e.accountId ?? null, asserts: e.asserts ?? null,
    about: [...new Set([].concat(e.about ?? []).map(String).filter(Boolean))].slice(0, 8),
    ...(e.writtenAt ? { writtenAt: e.writtenAt } : {}), ...(e.as ? { as: e.as, ak: e.ak } : {}),
  };
  doc.entries.push(chain(doc, entry));
  for (const to of ids("supports")) link(doc, "SUPPORTS", id, to, at);
  for (const from of ids("restsOn")) link(doc, "SUPPORTS", from, id, at);
  for (const to of ids("contradicts")) link(doc, "CONTRADICTS", id, to, at, e.why ?? null);
  for (const to of ids("replaces")) link(doc, "REPLACES", id, to, at);
  for (const to of ids("answers")) link(doc, "ANSWERS", id, to, at);
  for (const to of ids("replyTo")) link(doc, "REPLIES_TO", id, to, at);
  return entry;
}

export function link(doc, type, from, to, at = Date.now(), why = null) {
  if (!LINKS.includes(type)) throw new Error(`link must be one of ${LINKS.join(", ")}`);
  if (from === to) return null;
  if (doc.links.some(l => l.type === type && l.from === from && l.to === to)) return null;
  if (doc.links.length >= MAX_LINKS) throw new Error(`this case file has ${MAX_LINKS} links: replace old entries instead of adding new ones`);
  const l = { type, from, to, at, why };
  doc.links.push(chain(doc, l));
  return l;
}

// ShakeFix's own facts. A new fact of the same kind REPLACES the last one; then every claim is checked again.
export function recordFact(doc, kind, text, data, at = Date.now()) {
  migrate(doc);
  const prev = doc.facts[kind];
  const about = kind === "gate" ? (data.files ?? []).map(base) : kind === "scope" ? [data.route] : [];
  const e = addEntry(doc, { type: "fact", kind, text, by: "ShakeFix (code graph)", byKind: "shakefix", about, replaces: prev ? [prev.id] : [] }, at);
  doc.facts[kind] = { id: e.id, ...data };
  checkClaims(doc, at);
  return e;
}

const base = p => String(p).split("/").pop();

// What a claim may assert, so it can be checked (agents fill these over MCP; people in the panel):
//   affected: number · onlyFiles: [file] · rootCauseFile: file · safeToMerge: true
// Returns the contradictions it added: { from: fact id, to: claim id, why }.
export function checkClaims(doc, at = Date.now()) {
  const gone = new Set(doc.links.filter(l => l.type === "REPLACES").map(l => l.to));
  const f = doc.facts;
  const added = [];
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

// A person settles a disagreement: keep one entry, replace the other. A ShakeFix fact can't be replaced by a person.
export function settle(doc, { keep, drop, why = "", author }, at = Date.now()) {
  const byId = Object.fromEntries(doc.entries.map(e => [e.id, e]));
  if (!byId[keep] || !byId[drop]) throw new Error("settle: pick two entries of this case file");
  if (byId[drop].type === "fact") throw new Error(`${drop} is a fact from the code graph: it can't be overruled by hand. Keep it, or change the code and gate again.`);
  if (!doc.links.some(l => l.type === "CONTRADICTS" && ((l.from === keep && l.to === drop) || (l.from === drop && l.to === keep)))) throw new Error(`${keep} and ${drop} do not disagree`);
  const text = `Settled: keep ${keep} ("${byId[keep].text.slice(0, 80)}") over ${drop}.${why ? ` ${String(why).slice(0, 160)}` : ""}`;
  return addEntry(doc, { type: "decision", text, ...author, restsOn: [keep], replaces: [drop] }, at);
}

// The author withdraws their own entry (it stays in the history, replaced by the withdrawal).
export function withdraw(doc, { id, author, why = "" }, at = Date.now()) {
  const e = doc.entries.find(x => x.id === id);
  if (!e) throw new Error(`no entry ${id}`);
  if (e.type === "fact") throw new Error("facts are withdrawn by ShakeFix when the code changes");
  if (!author.authorId || e.authorId !== author.authorId) throw new Error(`only the person or agent who wrote ${id} can withdraw it`);
  return addEntry(doc, { type: "claim", text: `Withdrawn: ${id} ("${e.text.slice(0, 80)}").${why ? ` ${String(why).slice(0, 160)}` : ""}`, ...author, replaces: [id] }, at);
}

// ---------- reading ----------
export function createReader({ Graph, Q }) {
  function load(doc) {
    const g = new Graph();
    g.run("CREATE INDEX entry_id IF NOT EXISTS FOR (n:Entry) ON (n.id)");
    if (doc.entries.length) {
      g.run("UNWIND $rows AS x CREATE (:Entry {id: x.id, at: x.at, type: x.type, kind: x.kind, text: x.text, by: x.by, byKind: x.byKind})",
        { rows: doc.entries.map(e => ({ id: e.id, at: e.at, type: e.type, kind: e.kind ?? "", text: e.text, by: e.by, byKind: e.byKind })) });
      const about = doc.entries.flatMap(e => (e.about ?? []).map(t => ({ id: e.id, topic: t })));
      if (about.length) g.run("UNWIND $rows AS x MATCH (e:Entry {id: x.id}) MERGE (t:Topic {name: x.topic}) CREATE (e)-[:ABOUT]->(t)", { rows: about });
    }
    for (const type of LINKS) {
      const rows = doc.links.filter(l => l.type === type).map(l => ({ from: l.from, to: l.to, at: l.at, why: l.why ?? "" }));
      if (rows.length) g.run(`UNWIND $rows AS x MATCH (a:Entry {id: x.from}), (b:Entry {id: x.to}) CREATE (a)-[:${type} {at: x.at, why: x.why}]->(b)`, { rows });
    }
    return g;
  }

  // Read the case file as of a moment. search: words; about: one file or screen.
  function readCase(doc, asOf = Date.now(), { search = null, about = null } = {}) {
    migrate(doc);
    const g = load(doc);
    try {
      const replaced = g.run(Q.case_replaced, { asOf });
      const gone = replaced.map(r => r.id);
      const current = g.run(Q.case_current, { asOf, gone });
      const disagreements = g.run(Q.case_disagreements, { asOf, gone });
      const open = g.run(Q.case_open_questions, { asOf, gone });
      const rests = g.run(Q.case_rests_on, { asOf, gone });
      const topics = g.run(Q.case_topics, { asOf, gone });
      const words = String(search ?? "").toLowerCase().split(/\s+/).filter(w => w.length > 1).slice(0, 6);
      const found = words.length ? g.run(Q.case_search, { asOf, gone, words }) : null;
      const aboutRows = about ? g.run(Q.case_about, { asOf, gone, topic: String(about) }) : null;
      const byId = Object.fromEntries(doc.entries.map(e => [e.id, e]));
      const replacedBy = Object.fromEntries(replaced.map(r => [r.id, r.replacedBy]));
      const text = id => byId[id]?.text ?? id;
      const decisions = new Map();
      for (const r of rests) {
        const d = decisions.get(r.decision) ?? { id: r.decision, text: text(r.decision), by: byId[r.decision]?.by, authorId: byId[r.decision]?.authorId, accountId: byId[r.decision]?.accountId, restsOn: new Set(), broken: [] };
        if (r.support) d.restsOn.add(r.support);
        if (r.problem && !d.broken.some(b => b.id === r.support)) {
          const why = r.problem === "replaced"
            ? `"${text(r.support)}" was replaced by "${text(replacedBy[r.support])}"`
            : `"${text(r.support)}" is contradicted: ${disagreements.filter(x => x.from === r.support || x.to === r.support).map(x => x.why || text(x.from === r.support ? x.to : x.from)).join("; ")}`;
          d.broken.push({ id: r.support, problem: r.problem, chain: r.chain, why });
        }
        decisions.set(r.decision, d);
      }
      const threads = {};
      for (const l of doc.links) if (l.type === "REPLIES_TO" && l.at <= asOf) (threads[l.to] ??= []).push(l.from);
      const out = {
        asOf,
        current: current.map(e => ({ ...e, accountId: byId[e.id]?.accountId ?? null, authorId: byId[e.id]?.authorId ?? null, asserts: byId[e.id]?.asserts ?? null, about: byId[e.id]?.about ?? [], replies: threads[e.id] ?? [], signedByAgent: !!byId[e.id]?.as, writtenAt: byId[e.id]?.writtenAt ?? null })),
        replaced: replaced.map(r => ({ id: r.id, text: text(r.id), replacedBy: r.replacedBy })),
        disagreements: disagreements.map(d => ({ ...d, fromText: text(d.from), toText: text(d.to), fromBy: byId[d.from]?.by, toBy: byId[d.to]?.by, fromType: byId[d.from]?.type, toType: byId[d.to]?.type })),
        openQuestions: open,
        decisions: [...decisions.values()].map(d => ({ id: d.id, text: d.text, by: d.by, authorId: d.authorId, accountId: d.accountId, restsOn: [...d.restsOn], stands: d.broken.length === 0, broken: d.broken })),
        topics,
        search: found ? { words, results: found } : null,
        about: aboutRows ? { topic: about, entries: aboutRows } : null,
        moments: doc.entries.map(e => ({ at: e.at, id: e.id, label: `${e.id} · ${e.byKind === "shakefix" ? "ShakeFix" : e.by}: ${e.text.slice(0, 60)}` })),
        cypher: Object.fromEntries(Object.entries({ "What do we believe": Q.case_current, "What was replaced": Q.case_replaced, "Where do we disagree": Q.case_disagreements, "Open questions": Q.case_open_questions, "Does each decision still stand": Q.case_rests_on, ...(found ? { Search: Q.case_search } : {}), ...(aboutRows ? { "About one file": Q.case_about } : {}) }).map(([k, q]) => [k, showCypher(q)])),
        chain: { changes: doc.n, head: doc.head },
        engine: { name: "Relate (WASM) 1.5.0", statements: g.statements },
      };
      out.summary = summaryOf(out);
      return out;
    } finally {
      g.close?.();
    }
  }

  // What changed for one reader since they last read the case file: their entries replaced, contradicted or answered,
  // replies to them, decisions they made that no longer stand, and how many entries others added.
  function whatChanged(doc, readerId, now = Date.now()) {
    migrate(doc);
    const last = doc.readers[readerId];
    if (!last) return { first: true, since: null, items: [], newEntries: doc.entries.length };
    const mine = new Set(doc.entries.filter(e => e.authorId === readerId).map(e => e.id));
    const byId = Object.fromEntries(doc.entries.map(e => [e.id, e]));
    const t = id => `"${(byId[id]?.text ?? id).slice(0, 70)}"`;
    const items = [];
    for (const l of doc.links.filter(x => x.c > last.c && mine.has(x.to))) {
      const who = byId[l.from]?.byKind === "shakefix" ? "ShakeFix" : byId[l.from]?.by ?? "someone";
      if (l.type === "REPLACES") items.push({ kind: "replaced", id: l.to, text: `Your ${byId[l.to]?.type ?? "entry"} ${l.to} ${t(l.to)} was replaced by ${l.from} ${t(l.from)}.` });
      if (l.type === "ANSWERS") items.push({ kind: "answered", id: l.to, text: `Your question ${l.to} was answered by ${who}: ${t(l.from)}.` });
      if (l.type === "CONTRADICTS") items.push({ kind: "contradicted", id: l.to, text: `${who} contradicts your ${l.to}: ${l.why || t(l.from)}.` });
      if (l.type === "REPLIES_TO") items.push({ kind: "reply", id: l.to, text: `${who} replied to your ${l.to}: ${t(l.from)}.` });
    }
    const then = readCase(doc, last.at), nowV = readCase(doc, now);
    const stoodThen = new Set(then.decisions.filter(d => d.stands).map(d => d.id));
    for (const d of nowV.decisions) {
      if (!d.stands && stoodThen.has(d.id)) items.push({ kind: "fell", id: d.id, text: `${mine.has(d.id) ? "Your decision" : "The decision"} ${d.id} "${d.text.slice(0, 60)}" no longer stands: ${d.broken[0].why}.` });
    }
    const newConflicts = nowV.disagreements.filter(x => !then.disagreements.some(y => y.from === x.from && y.to === x.to) && !mine.has(x.to));
    for (const x of newConflicts) items.push({ kind: "conflict", id: x.to, text: `New disagreement: ${x.why || `${x.from} vs ${x.to}`}.` });
    const newEntries = doc.entries.filter(e => e.c > last.c && e.authorId !== readerId).length;
    return { first: false, since: last.at, items, newEntries };
  }

  return { readCase, whatChanged };
}

// For display in a narrow panel: drop comment lines, wrap long lines at spaces (the query itself is unchanged).
export function showCypher(q, width = 64) {
  const out = [];
  for (const line of String(q).split(/\r?\n/)) {
    if (/^\s*\/\//.test(line) || !line.trim()) continue;
    const indent = line.match(/^\s*/)[0];
    let cur = line;
    while (cur.length > width) {
      let cut = cur.lastIndexOf(" ", width);
      if (cut <= indent.length) cut = cur.indexOf(" ", width);
      if (cut < 0) break;
      out.push(cur.slice(0, cut));
      cur = `${indent}    ${cur.slice(cut + 1)}`;
    }
    out.push(cur);
  }
  return out.join("\n");
}

export function markRead(doc, readerId, at = Date.now()) {
  migrate(doc);
  if (readerId) doc.readers[readerId] = { c: doc.n, at };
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
