// Blast radius map: the part of the code graph a fix for one bug may reach, laid out as columns.
//   column 0      the screen the user saw (the shake's route)
//   columns 1..n  files on the render path, by graph distance from that screen (ALLOW / HOLD from fix scope)
//   last column   other screens a HOLD file is also drawn on (why a person must approve)
//   off-path      files the last gated patch edited that are not on the path (BLOCK)
// Everything comes from the same Relate answers the panel shows (fixScope, the stored gate and victims).
const base = f => f.split("/").pop();
const dir = f => f.split("/").slice(0, -1).join("/");
const RELS = ["RENDERS", "USES", "WRAPS", "IN"];

export function buildMap({ shake, scope, codegraph, gate = null, victims = null, audience = "people" }) {
  const entryOf = Object.fromEntries((codegraph.rels.ENTRY ?? []).map(r => [r.from, r.to]));
  const screenFile = entryOf[shake.route] ?? null;
  const inScope = new Map(scope.scope.map(s => [s.file, s]));
  const files = new Set([...inScope.keys(), ...(screenFile ? [screenFile] : [])]);

  // Undirected adjacency among the files we draw, from the graph's file-to-file relations.
  const adj = new Map([...files].map(f => [f, new Set()]));
  const edges = [];
  const seen = new Set();
  for (const rel of RELS) for (const r of codegraph.rels[rel] ?? []) {
    if (r.from === r.to || !files.has(r.from) || !files.has(r.to)) continue;
    adj.get(r.from).add(r.to); adj.get(r.to).add(r.from);
    const k = [r.from, r.to].sort().join("|");
    if (!seen.has(k)) { seen.add(k); edges.push({ from: r.from, to: r.to, kind: rel }); }
  }

  // Distance from the screen's own file (breadth-first). Files the walk does not reach sit next to the screen.
  const depth = new Map();
  if (screenFile) {
    depth.set(screenFile, 1);
    const q = [screenFile];
    while (q.length) { const f = q.shift(); for (const n of adj.get(f)) if (!depth.has(n)) { depth.set(n, depth.get(f) + 1); q.push(n); } }
  }
  for (const f of files) if (!depth.has(f)) depth.set(f, 1);

  const edited = new Map((gate?.files ?? []).map(x => [x.file, x]));
  const fixedFns = new Set((gate?.fixedSymbols ?? []).map(s => s.split("#").pop()));
  const nodes = [{ id: `screen:${shake.route}`, label: shake.route, sub: "the screen the user saw", kind: "screen", col: 0, state: "screen" }];
  for (const f of files) {
    const s = inScope.get(f);
    const g = edited.get(f);
    nodes.push({
      id: f, label: base(f), sub: dir(f), kind: s?.kind ?? "screen", col: depth.get(f),
      state: s?.ifEdited === "HOLD" ? "hold" : "allow",
      pointed: f === (scope.ownerFile ?? shake.ownerFile),
      edited: !!g, fn: g && fixedFns.has(g.fn) ? g.fn : null,
    });
  }
  edges.unshift(...(screenFile ? [{ from: `screen:${shake.route}`, to: screenFile, kind: "ENTRY" }] : []));

  const last = Math.max(...nodes.map(n => n.col)) + 1;
  for (const s of scope.scope.filter(x => x.ifEdited === "HOLD")) for (const route of s.alsoOn) {
    const id = `other:${route}`;
    if (!nodes.some(n => n.id === id)) nodes.push({ id, label: route, sub: "also drawn here", kind: "screen", col: last, state: "other" });
    edges.push({ from: s.file, to: id, kind: "ALSO_ON" });
  }
  for (const g of gate?.files ?? []) {
    if (files.has(g.file) || g.verdict !== "BLOCK") continue;
    nodes.push({ id: g.file, label: base(g.file), sub: "not on the path", kind: "component", col: last, state: "block", edited: true, fn: g.fn });
  }

  const holds = nodes.filter(n => n.state === "hold").length;
  return {
    issueKey: shake.shakeId, route: shake.route, said: shake.said ?? "",
    nodes, edges,
    verdict: gate?.verdict ?? null, patchId: gate?.patchId ?? null,
    victims: victims?.status === "done" ? { confirmed: victims.confirmed, audience, sessions: victims.sessionsSearched } : null,
    legend: { allow: "a fix may edit", hold: `shared: a person must approve${holds ? "" : ""}`, other: "other screens a shared file draws", block: "edited by the fix, off the path: blocked" },
    engine: scope.engine?.name ?? "Relate",
  };
}
