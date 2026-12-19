// Case file replay, drawn as SVG inside a UI Kit Frame in the issue panel. Drag the slider to any moment: the picture
// shows what was recorded by then (replaced entries faded, contradicted ones dashed, fallen decisions red), and the
// summary under it is Relate's own answer for that moment (getCaseAt), not computed here.
import { invoke, view } from "@forge/bridge";

view?.theme?.enable?.().catch(() => {});
const NS = "http://www.w3.org/2000/svg";
const el = (tag, attrs = {}, parent) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (parent) parent.appendChild(e); return e; };
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const LANES = [["fact", "SHAKEFIX FACTS"], ["claim", "CLAIMS AND REPLIES"], ["question", "QUESTIONS"], ["decision", "DECISIONS"]];
const laneOf = t => (t === "reply" ? "claim" : t);
const W = 172, H = 46, GAP_X = 22, ROW = 70, TOP = 26, LEFT = 8;
const when = at => `${new Date(at).toISOString().slice(5, 16).replace("T", " ")} UTC`;

let data = null, timer = null;

function draw(asOf, state) {
  const root = document.getElementById("graph");
  root.textContent = "";
  const seen = data.entries.filter(e => e.at <= asOf);
  const links = data.links.filter(l => l.at <= asOf);
  const lanes = LANES.filter(([t]) => seen.some(e => laneOf(e.type) === t));
  const cols = Math.max(1, ...lanes.map(([t]) => seen.filter(e => laneOf(e.type) === t).length));
  const svg = el("svg", { width: LEFT * 2 + cols * (W + GAP_X), height: TOP + Math.max(1, lanes.length) * ROW, role: "img", "aria-label": "Case file graph" }, root);
  const pos = new Map();
  lanes.forEach(([t, cap], r) => {
    el("text", { x: LEFT, y: TOP + r * ROW - 6, class: "cap" }, svg).textContent = cap;
    seen.filter(e => laneOf(e.type) === t).forEach((e, i) => pos.set(e.id, { x: LEFT + i * (W + GAP_X), y: TOP + r * ROW }));
  });
  for (const l of links) {
    const a = pos.get(l.from), b = pos.get(l.to);
    if (!a || !b) continue;
    const x1 = a.x + W / 2, y1 = a.y + (b.y >= a.y ? H : 0), x2 = b.x + W / 2, y2 = b.y + (b.y >= a.y ? 0 : H);
    const d = a.y === b.y ? `M ${a.x + W} ${a.y + H / 2} C ${a.x + W + 30} ${a.y - 20}, ${b.x - 30} ${b.y - 20}, ${b.x} ${b.y + H / 2}` : `M ${x1} ${y1} C ${x1} ${(y1 + y2) / 2}, ${x2} ${(y1 + y2) / 2}, ${x2} ${y2}`;
    el("path", { d, class: `edge ${l.type}` }, svg);
  }
  const gone = new Set(state?.replaced ?? []), fell = new Set((state?.decisions ?? []).filter(d => !d.stands).map(d => d.id));
  const disputed = new Set((state?.disagreements ?? []).flat());
  for (const e of seen) {
    const p = pos.get(e.id);
    const g = el("g", { transform: `translate(${p.x},${p.y})`, class: `node ${e.type}${gone.has(e.id) ? " gone" : ""}${fell.has(e.id) ? " fell" : ""}${disputed.has(e.id) && !gone.has(e.id) ? " disputed" : ""}` }, svg);
    el("title", {}, g).textContent = `${e.id} · ${e.by}: ${e.text}`;
    el("rect", { width: W, height: H, rx: 8 }, g);
    el("text", { x: 8, y: 15, class: "t0" }, g).textContent = clip(`${e.id} · ${e.byKind === "shakefix" ? "ShakeFix" : e.by}`, 30);
    el("text", { x: 8, y: 33, class: "t1" }, g).textContent = clip(e.text, 30);
  }
}

async function show(i) {
  const e = data.entries[i];
  const last = i >= data.entries.length - 1;
  // Each stop is "just after" an entry (ShakeFix's checks land a moment later); the last stop is now.
  const asOf = !e || last ? Date.now() : Math.max(e.at + 1000, Math.min(data.entries[i + 1].at - 1, e.at + 60_000));
  document.getElementById("when").textContent = e ? (last ? `${i + 1} of ${data.entries.length} · now` : `${i + 1} of ${data.entries.length} · ${when(e.at)}`) : "empty";
  draw(asOf, null);
  clearTimeout(timer);
  timer = setTimeout(async () => {
    try {
      const s = await invoke("getCaseAt", { asOf });
      document.getElementById("summary").textContent = `As of ${when(asOf)}: ${s.summary}`;
      draw(asOf, s);
    } catch (err) { document.getElementById("summary").textContent = err.message; }
  }, 250);
}

(async () => {
  try {
    data = await invoke("getCaseGraph");
    data.entries.sort((a, b) => a.at - b.at);
    const slider = document.getElementById("slider");
    slider.max = String(Math.max(0, data.entries.length - 1));
    slider.value = slider.max;
    slider.addEventListener("input", () => show(Number(slider.value)));
    show(Number(slider.value));
  } catch (err) {
    document.getElementById("when").textContent = err.message;
  }
})();
