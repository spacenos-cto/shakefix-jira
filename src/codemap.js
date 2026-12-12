// Per-project code maps: the graph of a team's own app, uploaded from CI by `shakefix-connect` (cli/).
// A code map is the same {nodes, rels} the demo uses, built by the generic scanner (cli/scan.mjs) from any
// Next.js / React TypeScript repo. Stored in Forge KVS in chunks (one value is capped at ~240 KB).
import * as kvsNs from "@forge/kvs";

const pick = (ns, name) => ns[name] ?? ns.default?.[name];
const kvs = pick(kvsNs, "kvs");

const CHUNK = 200_000; // characters per KVS value, safely under the limit
const MAX = 2_000_000; // a bigger map means the scan picked up more than the app (check shakefix.json "ignore")
const PROJECT = /^[A-Z][A-Z0-9_]+$/;

const metaKey = p => `codemap:${p}:meta`;
const partKey = (p, v, i) => `codemap:${p}:${v}:${i}`;

// Shape check: only the node and relationship types the Cypher layer knows, plain strings and numbers.
const NODE_TYPES = ["File", "Symbol", "Screen", "Element", "Test", "ApiRoute", "Service"];
const REL_TYPES = ["ENTRY", "RENDERS", "USES", "IN", "EMITS", "CHECKS", "VISITS", "CALLS_API", "HANDLED_BY", "CALLS_RPC", "OWNS", "WRAPS"];
export function validateCodegraph(cg) {
  if (!cg || typeof cg !== "object" || !cg.nodes || !cg.rels) throw new Error("codegraph needs {nodes, rels}");
  for (const k of Object.keys(cg.nodes)) if (!NODE_TYPES.includes(k) || !Array.isArray(cg.nodes[k])) throw new Error(`unknown node type ${k}`);
  for (const k of Object.keys(cg.rels)) if (!REL_TYPES.includes(k) || !Array.isArray(cg.rels[k])) throw new Error(`unknown relationship type ${k}`);
  if (!cg.nodes.Screen?.length) throw new Error("no screens found: is this a Next.js pages/ or app/ project?");
  for (const t of NODE_TYPES) cg.nodes[t] ??= [];
  for (const t of REL_TYPES) cg.rels[t] ??= [];
  return cg;
}

export async function saveCodeMap(project, { codegraph, repo, commit, appRoot }) {
  if (!PROJECT.test(project)) throw new Error("bad project key");
  const cg = validateCodegraph(codegraph);
  const text = JSON.stringify(cg);
  if (text.length > MAX) throw new Error(`code map is ${Math.round(text.length / 1024)} KB; the limit is ${MAX / 1000} KB`);
  const prev = await kvs.get(metaKey(project));
  const version = (prev?.version ?? 0) + 1;
  const parts = Math.ceil(text.length / CHUNK);
  for (let i = 0; i < parts; i++) await kvs.set(partKey(project, version, i), text.slice(i * CHUNK, (i + 1) * CHUNK));
  const meta = {
    project, version, parts, repo: String(repo ?? "").slice(0, 200), commit: String(commit ?? "").slice(0, 40), appRoot: String(appRoot ?? "."),
    uploadedAt: Date.now(), screens: cg.nodes.Screen.map(s => s.route), files: cg.nodes.File.length, tests: cg.nodes.Test.length, bytes: text.length,
  };
  await kvs.set(metaKey(project), meta); // switch readers to the new version only after every part is written
  const index = (await kvs.get("codemap:index")) ?? [];
  if (!index.includes(project)) await kvs.set("codemap:index", [...index, project].slice(-100));
  if (prev) for (let i = 0; i < prev.parts; i++) await kvs.delete(partKey(project, prev.version, i));
  return meta;
}

export async function listCodeMaps() {
  const index = (await kvs.get("codemap:index")) ?? [];
  return (await Promise.all(index.map(p => kvs.get(metaKey(p))))).filter(Boolean)
    .map(({ project, repo, commit, uploadedAt, screens, files, tests }) => ({ project, repo, commit, uploadedAt, screens: screens.length, files, tests }));
}

export const getCodeMapMeta = project => (PROJECT.test(project) ? kvs.get(metaKey(project)) : null);

export async function loadCodeMap(project) {
  const meta = await getCodeMapMeta(project);
  if (!meta) return null;
  const parts = await Promise.all(Array.from({ length: meta.parts }, (_, i) => kvs.get(partKey(project, meta.version, i))));
  if (parts.some(p => typeof p !== "string")) throw new Error(`code map for ${project} is incomplete; upload it again`);
  return { meta, codegraph: JSON.parse(parts.join("")) };
}

// What the panel offers when a person reports a bug by hand: each screen, and the component files it draws.
export function screensAndComponents(cg) {
  const renders = new Map();
  for (const r of cg.rels.RENDERS) renders.set(r.from, [...(renders.get(r.from) ?? []), r.to]);
  const kind = new Map(cg.nodes.File.map(f => [f.path, f.kind]));
  return cg.nodes.Screen.map(s => {
    const seen = new Set([s.file]), stack = [s.file];
    while (stack.length) for (const t of renders.get(stack.pop()) ?? []) if (!seen.has(t)) { seen.add(t); stack.push(t); }
    const components = [...seen].filter(f => f !== s.file && kind.get(f) === "component").sort();
    return { route: s.route, file: s.file, components: [s.file, ...components] };
  });
}

// The upload key lives in Forge's encrypted secret storage and is compared in constant time at upload.
// The report key goes into the team's web app with the shake widget, so it is not a secret: it stops strangers
// who only know the web trigger URL from filing issues, and it can be replaced at any time in ShakeFix settings.
export const reportKey = {
  get: () => kvs.get("settings:reportKey"),
  set: k => kvs.set("settings:reportKey", k),
};

export const uploadKey = {
  get: () => kvs.getSecret("settings:uploadKey"),
  set: k => kvs.setSecret("settings:uploadKey", k),
};
