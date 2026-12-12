// Turning a report from the in-app shake widget (widget/shakefix.js) into a ShakeFix shake on the team's own code map.
// The widget sends the real URL path and the React component stack under the user's finger; the code map knows the
// route patterns and the components. Both lookups are exact matches against the uploaded map: nothing is guessed.

// "/product/[productId]", "/messages/:id", "/blog/[...slug]" -> a regex for real paths. More literal segments win.
export function routeFor(path, routes) {
  const clean = String(path || "/").split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  const scored = [];
  for (const r of routes) {
    const segs = r.split("/").filter(Boolean);
    const re = "^/" + segs.map(s => (/^\[\.\.\..+\]$/.test(s) ? ".+" : /^\[.+\]$/.test(s) || s.startsWith(":") ? "[^/]+" : s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join("/") + "$";
    if (new RegExp(r === "/" ? "^/$" : re, "i").test(clean)) scored.push({ r, literal: segs.filter(s => !/^\[|^:/.test(s)).length, len: segs.length });
  }
  scored.sort((a, b) => b.literal - a.literal || b.len - a.len);
  return scored[0]?.r ?? null;
}

// body: { path, componentStack: ["DoseText", "Medications", ...], element?, said, build?, session?, user? }
export function shakeFromWidget(body, codegraph, project) {
  const routes = codegraph.nodes.Screen.map(s => s.route);
  const route = routeFor(body.path, routes);
  if (!route) throw new Error(`No screen in the ${project} code map matches ${body.path}. Upload a fresh code map.`);
  const known = new Set(codegraph.nodes.Symbol.map(s => s.name));
  const stack = (Array.isArray(body.componentStack) ? body.componentStack : []).map(String).filter(n => known.has(n)).slice(0, 12);
  if (!stack.length) throw new Error("None of the reported components is in the code map. Upload a fresh code map.");
  const said = String(body.said ?? "").trim().slice(0, 240);
  if (!said) throw new Error('A report needs "said" (what the user saw, in their words).');
  return {
    route, componentStack: stack, element: String(body.element ?? "(not given)").slice(0, 80), said,
    build: String(body.build ?? "?").slice(0, 40), session: String(body.session ?? "?").slice(0, 60), user: String(body.user ?? "").slice(0, 60),
    path: String(body.path).slice(0, 200), codeMap: true, project, source: "widget",
  };
}

// A screenshot from the widget: "data:image/png;base64,..." or jpeg, at most ~2 MB.
export function screenshotFrom(dataUrl) {
  const m = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl ?? ""));
  if (!m) return null;
  const bytes = Buffer.from(m[2], "base64");
  if (bytes.length > 2_000_000) throw new Error("Screenshot is larger than 2 MB; send a smaller JPEG.");
  return { bytes, type: `image/${m[1]}`, name: `shake-screenshot.${m[1] === "jpeg" ? "jpg" : "png"}` };
}
