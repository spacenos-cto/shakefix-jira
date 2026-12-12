// Blast radius map, drawn as SVG inside a UI Kit Frame on the ShakeFix triage page.
// Loads the top bug of the queue, then redraws when the triage page sends SHAKEFIX_MAP { key }.
import { invoke, events } from "@forge/bridge";

const NS = "http://www.w3.org/2000/svg";
const COL_W = 228, NODE_W = 196, NODE_H = 58, ROW_H = 78, PAD_X = 20, PAD_Y = 46;
const el = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
};
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const STATE_LABEL = { allow: "ALLOW", hold: "HOLD", block: "BLOCK", other: "ALSO HERE", screen: "SAW IT HERE" };

function draw(m) {
  const root = document.getElementById("map");
  const head = document.getElementById("head");
  const foot = document.getElementById("foot");
  root.textContent = "";
  if (m.empty) { head.textContent = "No reported bugs yet: load the demo bugs to see a map."; foot.textContent = ""; return; }

  head.textContent = "";
  const t = document.createElement("span"); t.className = "key"; t.textContent = m.issueKey; head.appendChild(t);
  const said = document.createElement("span"); said.className = "said"; said.textContent = ` “${clip(m.said, 90)}”`; head.appendChild(said);
  if (m.verdict) { const v = document.createElement("span"); v.className = `pill ${m.verdict.toLowerCase()}`; v.textContent = `last fix ${m.patchId ?? ""}: ${m.verdict}`; head.appendChild(v); }

  // Rows per column, in a stable order (screen file first, then by name).
  const cols = new Map();
  for (const n of m.nodes) { if (!cols.has(n.col)) cols.set(n.col, []); cols.get(n.col).push(n); }
  for (const list of cols.values()) list.sort((a, b) => (a.state === "block") - (b.state === "block") || a.label.localeCompare(b.label));
  const maxRows = Math.max(...[...cols.values()].map(l => l.length));
  const ncols = Math.max(...cols.keys()) + 1;
  const W = PAD_X * 2 + (ncols - 1) * COL_W + NODE_W, H = PAD_Y + maxRows * ROW_H + 10;
  const svg = el("svg", { width: "100%", preserveAspectRatio: "xMinYMin meet", viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `Blast radius map for ${m.issueKey}` }, root);
  svg.style.maxWidth = `${W}px`;
  const pos = new Map();
  for (const [c, list] of cols) {
    const top = PAD_Y + ((maxRows - list.length) * ROW_H) / 2;
    list.forEach((n, i) => pos.set(n.id, { x: PAD_X + c * COL_W, y: top + i * ROW_H }));
  }
  // Column captions
  const caps = { 0: "user saw", [ncols - 1]: m.nodes.some(n => n.col === ncols - 1 && n.state !== "allow" && n.state !== "hold") ? "reached elsewhere" : "" };
  for (let c = 1; c < ncols - 1 || (c === ncols - 1 && !caps[c]); c++) caps[c] = c === 1 ? "render path →" : "";
  for (const [c, txt] of Object.entries(caps)) if (txt) el("text", { x: PAD_X + c * COL_W, y: 18, class: "cap" }, svg).textContent = txt;

  // Edges first (curves), then nodes on top.
  for (const e of m.edges) {
    const a = pos.get(e.from), b = pos.get(e.to);
    if (!a || !b) continue;
    const [l, r] = a.x <= b.x ? [a, b] : [b, a];
    const x1 = l.x + NODE_W, y1 = l.y + NODE_H / 2, x2 = r.x, y2 = r.y + NODE_H / 2;
    const same = l.x === r.x;
    const d = same ? `M ${l.x + NODE_W} ${y1} C ${l.x + NODE_W + 40} ${y1}, ${l.x + NODE_W + 40} ${y2}, ${l.x + NODE_W} ${y2}` : `M ${x1} ${y1} C ${x1 + 50} ${y1}, ${x2 - 50} ${y2}, ${x2} ${y2}`;
    el("path", { d, class: `edge ${e.kind === "ALSO_ON" ? "also" : ""}` }, svg);
  }
  for (const n of m.nodes) {
    const p = pos.get(n.id);
    const g = el("g", { transform: `translate(${p.x},${p.y})`, class: `node ${n.state}${n.edited ? " edited" : ""}` }, svg);
    el("rect", { width: NODE_W, height: NODE_H, rx: 8 }, g);
    el("text", { x: 12, y: 22, class: "label" }, g).textContent = clip(n.label, 26);
    el("text", { x: 12, y: 42, class: "sub" }, g).textContent = clip(n.fn ? `fix edits ${n.fn}()` : n.sub, 30);
    const tag = el("g", { transform: `translate(${NODE_W - 8},-9)` }, g);
    const label = n.pointed ? "POINTED HERE" : STATE_LABEL[n.state];
    const tw = label.length * 6.6 + 12;
    el("rect", { x: -tw, width: tw, height: 18, rx: 4, class: `tag ${n.pointed ? "pointed" : n.state}` }, tag);
    el("text", { x: -tw / 2, y: 13, class: "tagtext", "text-anchor": "middle" }, tag).textContent = label;
  }

  foot.textContent = "";
  const parts = [];
  if (m.victims) parts.push(`${m.victims.confirmed.toLocaleString("en-US")} ${m.victims.audience} saw this bug and did not report it (${m.victims.sessions.toLocaleString("en-US")} sessions replayed).`);
  parts.push(`Drawn from the code graph by ${m.engine}: every box and line is a Cypher answer, not an AI guess.`);
  foot.textContent = parts.join(" ");
}

async function load(key) {
  try { draw(await invoke("getMap", key ? { key } : {})); }
  catch (e) { document.getElementById("head").textContent = `Could not draw the map: ${e.message}`; }
}

events.on("SHAKEFIX_MAP", p => load(p?.key));
load();
