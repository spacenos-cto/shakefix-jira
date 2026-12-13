// Risk radar + lifecycle flow for one bug, drawn as SVG inside a UI Kit Frame in the ShakeFix issue panel.
// The numbers come from the getRisk resolver (fixed formulas, shown under the radar), not from an AI.
import { invoke, events, view } from "@forge/bridge";

// Atlassian design tokens (colours, Atlassian Sans) inside the frame, same as the page around it.
view?.theme?.enable?.().catch(() => {});

const NS = "http://www.w3.org/2000/svg";
const el = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
};
const scoreClass = s => (s >= 60 ? "high" : s >= 35 ? "mid" : "low");

function radar(root, r) {
  const W = 460, H = 300, cx = 230, cy = 150, R = 92, n = r.axes.length;
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, width: "100%", role: "img", "aria-label": `Risk radar, score ${r.score} of 100` }, root);
  svg.style.maxWidth = `${W}px`;
  const pt = (i, f) => { const a = -Math.PI / 2 + (2 * Math.PI * i) / n; return [cx + Math.cos(a) * R * f, cy + Math.sin(a) * R * f]; };
  for (const f of [0.33, 0.66, 1]) el("polygon", { points: r.axes.map((_, i) => pt(i, f).join(",")).join(" "), class: "ring" }, svg);
  r.axes.forEach((a, i) => {
    const [x, y] = pt(i, 1);
    el("line", { x1: cx, y1: cy, x2: x, y2: y, class: "spoke" }, svg);
    const [lx, ly] = pt(i, 1.28);
    const anchor = Math.abs(lx - cx) < 8 ? "middle" : lx > cx ? "start" : "end";
    el("text", { x: lx, y: ly - 4, "text-anchor": anchor, class: "axis" }, svg).textContent = a.label;
    el("text", { x: lx, y: ly + 10, "text-anchor": anchor, class: "raw" }, svg).textContent = a.raw;
  });
  el("polygon", { points: r.axes.map((a, i) => pt(i, Math.max(0.04, a.value)).join(",")).join(" "), class: `area ${scoreClass(r.score)}` }, svg);
  r.axes.forEach((a, i) => { const [x, y] = pt(i, Math.max(0.04, a.value)); el("circle", { cx: x, cy: y, r: 4, class: `dot ${scoreClass(r.score)}` }, svg); });
  // The score sits in the centre of the radar, with a word so it never relies on colour.
  el("text", { x: cx, y: cy + 4, "text-anchor": "middle", class: `score ${scoreClass(r.score)}` }, svg).textContent = String(r.score);
  el("text", { x: cx, y: cy + 18, "text-anchor": "middle", class: "scorecap" }, svg).textContent = `${{ high: "HIGH", mid: "MEDIUM", low: "LOW" }[scoreClass(r.score)]} RISK`;

}

function flow(root, r) {
  const W = 560, H = 300, n = r.steps.length, BW = 150, BH = 62, GAP_X = 40, GAP_Y = 46;
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, width: "100%", role: "img", "aria-label": "Bug lifecycle" }, root);
  svg.style.maxWidth = `${W}px`;
  // Two rows, snake order: 1 2 3 on top, 6 5 4 below (the flow turns at the right edge).
  const pos = i => (i < 3 ? [20 + i * (BW + GAP_X), 40] : [20 + (5 - i) * (BW + GAP_X), 40 + BH + GAP_Y + 30]);
  el("defs", {}, svg).innerHTML = '<marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="arrowhead"/></marker>';
  for (let i = 0; i < n - 1; i++) {
    const [x1, y1] = pos(i), [x2, y2] = pos(i + 1);
    let d;
    if (y1 === y2) d = x2 > x1 ? `M ${x1 + BW} ${y1 + BH / 2} L ${x2 - 2} ${y2 + BH / 2}` : `M ${x1} ${y1 + BH / 2} L ${x2 + BW + 2} ${y2 + BH / 2}`;
    else d = `M ${x1 + BW / 2} ${y1 + BH} L ${x2 + BW / 2} ${y2 - 2}`;
    el("path", { d, class: `link ${r.steps[i + 1].state === "todo" ? "todo" : ""}`, "marker-end": "url(#arr)" }, svg);
  }
  r.steps.forEach((s, i) => {
    const [x, y] = pos(i);
    const g = el("g", { transform: `translate(${x},${y})`, class: `step ${s.state}` }, svg);
    el("rect", { width: BW, height: BH, rx: 12 }, g);
    el("circle", { cx: 16, cy: 18, r: 9, class: "badge" }, g);
    el("text", { x: 16, y: 22, "text-anchor": "middle", class: "num" }, g).textContent = s.state === "done" ? "✓" : s.state === "warn" ? "!" : String(i + 1);
    el("text", { x: 32, y: 23, class: "slabel" }, g).textContent = s.label;
    const words = s.detail.split(" "); let line = "", lines = [];
    for (const w of words) { if ((line + " " + w).trim().length > 24) { lines.push(line.trim()); line = w; } else line += " " + w; }
    lines.push(line.trim());
    lines.slice(0, 2).forEach((t, k) => { el("text", { x: 12, y: 42 + k * 13, class: "sdetail" }, g).textContent = t; });
  });
  el("text", { x: 20, y: 22, class: "cap" }, svg).textContent = "LIFECYCLE OF THIS BUG";
}

function draw(r) {
  const head = document.getElementById("head"), body = document.getElementById("body"), rules = document.getElementById("rules");
  body.textContent = ""; head.textContent = "";
  const t = document.createElement("span"); t.className = `pill ${scoreClass(r.score)}`; t.textContent = `Risk ${r.score}/100`; head.appendChild(t);
  const s = document.createElement("span"); s.textContent = ` ${r.issueKey} · severity ${r.severity}`; head.appendChild(s);
  const left = document.createElement("div"); left.className = "col"; body.appendChild(left);
  const right = document.createElement("div"); right.className = "col wide"; body.appendChild(right);
  radar(left, r); flow(right, r);
  rules.textContent = "Radar rules (fixed, not AI): " + r.axes.map(a => `${a.label.toLowerCase()} = ${a.rule}`).join(" · ");
}

async function load() {
  try { draw(await invoke("getRisk")); } catch (e) { document.getElementById("head").textContent = e.message; }
}
events.on("SHAKEFIX_RISK", () => load());
load();
