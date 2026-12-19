// ShakeFix case file, offline copy for a coding agent's machine. Keeps a local copy of each bug's case file (pulled from
// Jira, chain verified), answers reads locally with the same Relate + Cypher as the Jira app (works offline), and
// queues entries written offline, each signed with this agent's own Ed25519 key, until the next sync.
// The host passes: home (a folder), post(body) -> response JSON (the ShakeFix web trigger), Graph (a Relate wrapper)
// and the Cypher text. cli/case.mjs wires them up for the command line and for an MCP server.
import fs from "node:fs";
import path from "node:path";
import { generateKeyPairSync, createPrivateKey } from "node:crypto";
import * as core from "../src/shakefix/casefile-core.js";
import { parseQueries } from "../src/shakefix/core.js";

export function createClient({ home, post, Graph, cypherText, name }) {
  const reader = core.createReader({ Graph, Q: parseQueries(cypherText) });
  fs.mkdirSync(path.join(home, "case"), { recursive: true });
  const keyFile = path.join(home, "agent-key.json");
  if (!fs.existsSync(keyFile)) {
    const k = generateKeyPairSync("ed25519");
    fs.writeFileSync(keyFile, JSON.stringify({ privatePem: k.privateKey.export({ type: "pkcs8", format: "pem" }), publicPem: k.publicKey.export({ type: "spki", format: "pem" }) }), { mode: 0o600 });
  }
  const key = JSON.parse(fs.readFileSync(keyFile, "utf8"));
  const file = issueKey => path.join(home, "case", `${issueKey}.json`);
  const load = issueKey => (fs.existsSync(file(issueKey)) ? JSON.parse(fs.readFileSync(file(issueKey), "utf8")) : { doc: null, keys: {}, pending: [], syncedAt: null, verified: null });
  const save = (issueKey, s) => fs.writeFileSync(file(issueKey), JSON.stringify(s));
  const checkKey = k => { if (!/^[A-Z][A-Z0-9_]+-\d+$/.test(String(k))) throw new Error(`"${k}" is not a Jira issue key (like SHOP-1)`); return String(k); };

  // Push what was written offline, then pull the current case file. Offline: keeps everything queued.
  async function sync(issueKey) {
    issueKey = checkKey(issueKey);
    const s = load(issueKey);
    let res;
    try {
      res = await post(s.pending.length
        ? { op: "push", issueKey, agent: { name, publicKeyPem: key.publicPem }, changes: s.pending }
        : { op: "pull", issueKey });
    } catch (e) {
      return { issueKey, online: false, waiting: s.pending.length, message: `Offline (${e.message}). ${s.pending.length} entr${s.pending.length === 1 ? "y waits" : "ies wait"} to sync; reads use the copy from ${s.syncedAt ? new Date(s.syncedAt).toISOString() : "never"}.` };
    }
    const verified = core.verifyChain(res.doc, res.keys);
    if (!verified.ok) throw new Error(`The case file from Jira fails its tamper check at change ${verified.broken.c}: ${verified.broken.why}. Not saved.`);
    const rejected = new Set((res.rejected ?? []).map(r => r.tempId));
    save(issueKey, { doc: res.doc, keys: res.keys, pending: s.pending.filter(p => rejected.has(p.tempId)), syncedAt: Date.now(), verified: { changes: verified.changes, signed: verified.signed, head: verified.head } });
    return { issueKey, online: true, sent: (res.applied ?? []).map(a => ({ wasOffline: a.tempId, now: a.id, contradictedByTheGraph: a.contradictedByTheGraph?.length ? a.contradictedByTheGraph : undefined })), refused: res.rejected?.length ? res.rejected : undefined, changes: verified.changes, signed: verified.signed };
  }

  // Record an entry. It is signed now and queued; sync() sends it (immediately when online).
  async function record(issueKey, input) {
    issueKey = checkKey(issueKey);
    const type = String(input.type ?? "claim");
    if (!["claim", "question", "decision", "reply"].includes(type)) throw new Error("type must be claim, question, decision or reply");
    const s = load(issueKey);
    const tempId = `P${s.pending.length + 1}-${Date.now().toString(36)}`;
    const ch = { tempId, type, text: core.normText(input.text), writtenAt: Date.now(),
      ...(input.answers ? { answers: input.answers } : {}), ...(input.restsOn ? { restsOn: input.restsOn } : {}), ...(input.replaces ? { replaces: input.replaces } : {}),
      ...(input.affected != null ? { affected: input.affected } : {}), ...(input.onlyFiles ? { onlyFiles: input.onlyFiles } : {}), ...(input.rootCauseFile ? { rootCauseFile: input.rootCauseFile } : {}) };
    if (!ch.text) throw new Error("an entry needs text");
    ch.sig = core.signAuthored(ch, name, createPrivateKey(key.privatePem));
    s.pending.push(ch);
    save(issueKey, s);
    const r = await sync(issueKey);
    return { issueKey, recorded: r.online ? r.sent?.find(x => x.wasOffline === tempId)?.now ?? tempId : tempId, ...r };
  }

  // Read locally (works offline): the last synced copy plus what is still queued, answered by Relate.
  function read(issueKey, { asOf = null, search = null, about = null } = {}) {
    issueKey = checkKey(issueKey);
    const s = load(issueKey);
    if (!s.doc) return { issueKey, empty: true, message: "No local copy yet: sync once while online." };
    const doc = structuredClone(s.doc);
    const local = {};
    for (const p of s.pending) {
      const ids = v => [].concat(v ?? []).flatMap(x => String(x).split(",")).map(x => local[x.trim()] ?? x.trim()).filter(Boolean);
      const target = ids(p.answers);
      const isQ = id => doc.entries.find(e => e.id === id)?.type === "question";
      try {
        const e = core.addEntry(doc, { type: p.type, text: `${p.text} [not synced yet]`, by: name, byKind: "agent", asserts: core.assertsFrom(p),
          answers: target.filter(isQ), replyTo: target.filter(id => !isQ(id)), restsOn: ids(p.restsOn), replaces: ids(p.replaces) }, p.writtenAt);
        local[p.tempId] = e.id;
      } catch { /* a queued entry that no longer fits stays queued */ }
    }
    core.checkClaims(doc);
    const v = reader.readCase(doc, asOf ?? Date.now(), { search, about });
    return { issueKey, offlineCopyFrom: s.syncedAt ? new Date(s.syncedAt).toISOString() : null, waitingToSync: s.pending.length, verified: s.verified, ...v };
  }

  return { sync, record, read, publicKeyPem: key.publicPem };
}
