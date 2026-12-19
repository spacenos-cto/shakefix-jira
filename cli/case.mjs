#!/usr/bin/env node
// ShakeFix case file for coding agents: a local, offline-capable copy of each bug's case file, as a command line tool
// and as an MCP server (stdio) that Claude Code, Codex or Cursor can start.
//
//   node cli/case.mjs init --url <ShakeFix web trigger URL> --key <X-ShakeFix-Key> --name "Laptop Claude"
//   node cli/case.mjs sync SHOP-1
//   node cli/case.mjs read SHOP-1 [--search "price rounding"]
//   node cli/case.mjs record SHOP-1 claim "CartItem rounds up the cents" [--root-cause CartItem.tsx] [--answers E5]
//   node cli/case.mjs mcp          (then: claude mcp add shakefix-case -- node /path/to/cli/case.mjs mcp)
//
// The URL and key are in Jira: Apps → ShakeFix settings → Connect your repo. Your agent key stays in .shakefix/.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { initSync, RelateDb } from "@relate/relate-wasm";
import { createClient } from "./case-lib.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const home = process.env.SHAKEFIX_HOME ?? path.join(process.cwd(), ".shakefix");
const cfgFile = path.join(home, "config.json");

class Graph {
  constructor() { this.db = new RelateDb(); this.statements = 0; }
  run(q, params = null) { const env = JSON.parse(this.db.execute(q, params ? JSON.stringify(params) : null)); if (env.error) throw new Error(`Relate: ${env.error}`); this.statements++; return env.rows; }
  close() { this.db?.free(); this.db = null; }
}

function client() {
  if (!fs.existsSync(cfgFile)) throw new Error(`Not set up: run node cli/case.mjs init --url <web trigger URL> --key <key> --name "<agent name>"`);
  const cfg = JSON.parse(fs.readFileSync(cfgFile, "utf8"));
  initSync({ module: fs.readFileSync(require.resolve("@relate/relate-wasm/relate_bg.wasm")) });
  const post = async body => {
    const project = String(body.issueKey).split("-")[0];
    const u = new URL(cfg.url); u.searchParams.set("project", project); u.searchParams.set("action", "case");
    const r = await fetch(u, { method: "POST", headers: { "Content-Type": "application/json", "X-ShakeFix-Key": cfg.key }, body: JSON.stringify(body), signal: AbortSignal.timeout(20_000) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error ?? `HTTP ${r.status}`), { http: r.status });
    return j;
  };
  return createClient({ home, post, Graph, cypherText: fs.readFileSync(path.join(here, "..", "data-src", "shakefix.cypher"), "utf8"), name: cfg.name });
}

const flags = argv => { const o = {}, rest = []; for (let i = 0; i < argv.length; i++) { if (argv[i].startsWith("--")) o[argv[i].slice(2)] = argv[++i]; else rest.push(argv[i]); } return { o, rest }; };
const out = x => console.log(typeof x === "string" ? x : JSON.stringify(x, null, 2));

// ---------- MCP over stdio (JSON-RPC 2.0, one message per line) ----------
const TOOLS = [
  { name: "read_case_file", description: "Read a Jira bug's shared case file from the local copy (works offline): what every agent and person claimed, asked and decided, ShakeFix's facts from the code graph, disagreements, open questions, and whether each decision still stands.",
    inputSchema: { type: "object", properties: { issueKey: { type: "string" }, search: { type: "string" }, asOf: { type: "string", description: "ISO date-time" } }, required: ["issueKey"] } },
  { name: "record_to_case_file", description: "Add a claim, question, decision or reply to a bug's case file. Signed with this agent's key; sent now when online, queued when offline. ShakeFix checks affected / onlyFiles / rootCauseFile against its code graph.",
    inputSchema: { type: "object", properties: { issueKey: { type: "string" }, entryType: { type: "string", enum: ["claim", "question", "decision", "reply"] }, text: { type: "string" }, answers: { type: "string" }, restsOn: { type: "string" }, replaces: { type: "string" }, affected: { type: "number" }, onlyFiles: { type: "string" }, rootCauseFile: { type: "string" } }, required: ["issueKey", "entryType", "text"] } },
  { name: "sync_case_file", description: "Send entries written offline and fetch the latest case file (tamper-checked).", inputSchema: { type: "object", properties: { issueKey: { type: "string" } }, required: ["issueKey"] } },
];
function slim(v) {
  if (v.empty) return v;
  return { issueKey: v.issueKey, offlineCopyFrom: v.offlineCopyFrom, waitingToSync: v.waitingToSync, summary: v.summary,
    decisions: v.decisions.map(d => ({ id: d.id, text: d.text, stands: d.stands, whyNot: d.broken.map(b => b.why) })),
    disagreements: v.disagreements.map(d => ({ between: [d.from, d.to], why: d.why })), openQuestions: v.openQuestions.map(q => ({ id: q.id, text: q.text })),
    currentEntries: v.current.map(e => ({ id: e.id, type: e.type, by: e.byKind === "person" ? "a person" : e.by, text: e.text })),
    searchResults: v.search?.results, tamperCheck: v.verified ? `${v.verified.changes} changes chained, ${v.verified.signed} signed, verified at the last sync` : undefined };
}
async function mcp() {
  const c = client();
  const send = m => process.stdout.write(`${JSON.stringify(m)}\n`);
  let buf = "";
  process.stdin.on("data", async chunk => {
    buf += chunk;
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line) continue;
      let m; try { m = JSON.parse(line); } catch { continue; }
      if (m.id === undefined) continue; // notifications
      try {
        if (m.method === "initialize") send({ jsonrpc: "2.0", id: m.id, result: { protocolVersion: m.params?.protocolVersion ?? "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "shakefix-case", version: "1.0.0" } } });
        else if (m.method === "tools/list") send({ jsonrpc: "2.0", id: m.id, result: { tools: TOOLS } });
        else if (m.method === "tools/call") {
          const a = m.params?.arguments ?? {};
          let r;
          if (m.params.name === "read_case_file") { await c.sync(a.issueKey).catch(() => {}); r = slim(c.read(a.issueKey, { search: a.search ?? null, asOf: a.asOf ? Date.parse(a.asOf) : null })); }
          else if (m.params.name === "record_to_case_file") r = await c.record(a.issueKey, { ...a, type: a.entryType });
          else if (m.params.name === "sync_case_file") r = await c.sync(a.issueKey);
          else throw new Error(`unknown tool ${m.params.name}`);
          send({ jsonrpc: "2.0", id: m.id, result: { content: [{ type: "text", text: JSON.stringify(r) }] } });
        } else send({ jsonrpc: "2.0", id: m.id, error: { code: -32601, message: `unknown method ${m.method}` } });
      } catch (e) {
        send({ jsonrpc: "2.0", id: m.id, result: { content: [{ type: "text", text: JSON.stringify({ error: e.message }) }], isError: true } });
      }
    }
  });
}

const [cmd, ...argv] = process.argv.slice(2);
const { o, rest } = flags(argv);
try {
  if (cmd === "init") {
    if (!o.url || !o.key || !o.name) throw new Error('init needs --url, --key and --name "<agent name>"');
    fs.mkdirSync(home, { recursive: true });
    fs.writeFileSync(cfgFile, JSON.stringify({ url: o.url, key: o.key, name: o.name }), { mode: 0o600 });
    out({ ok: true, home, name: o.name, publicKey: client().publicKeyPem });
  } else if (cmd === "sync") out(await client().sync(rest[0]));
  else if (cmd === "read") out(slim(client().read(rest[0], { search: o.search ?? null })));
  else if (cmd === "record") out(await client().record(rest[0], { type: rest[1], text: rest.slice(2).join(" "), answers: o.answers, restsOn: o["rests-on"], replaces: o.replaces, affected: o.affected, onlyFiles: o.only, rootCauseFile: o["root-cause"] }));
  else if (cmd === "mcp") await mcp();
  else out("Usage: node cli/case.mjs init|sync|read|record|mcp (see the comment at the top of cli/case.mjs)");
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
