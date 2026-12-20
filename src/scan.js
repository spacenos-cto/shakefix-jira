// FIRST-RUN SCAN: "Your Jira, last 90 days: N bugs, M people opened a broken screen and never told you."
// For every recent issue ShakeFix can place on a screen (a ShakeFix report, or a page path written in the issue), it
// counts the distinct people who opened that screen while the bug was live and did not report it. This is an upper
// bound at the screen level: once a fix is gated, the victim search narrows it to people who drew the broken code
// (and, with a replay rule, to people who saw the wrong value). Pure: the host supplies issues and session sources.
import { routeFor } from "./widget-intake.js";

const PATH = /(?:https?:\/\/[^\s/]+)?(\/[A-Za-z0-9\-._~%/[\]:]*)/g;

// The screen an issue is about: its ShakeFix report's route, else the first page path in its text that matches a screen.
export function screenOf(issue, routes) {
  if (issue.shake?.route && routes.includes(issue.shake.route)) return { route: issue.shake.route, from: "report" };
  const text = `${issue.summary ?? ""}\n${issue.text ?? ""}`;
  for (const m of text.matchAll(PATH)) {
    const p = m[1];
    if (p.length < 2 || /^\/\//.test(p)) continue;
    const r = routeFor(p, routes);
    if (r && r !== "/") return { route: r, from: "text", path: p };
  }
  return null;
}

// Index sessions once per source: build -> route -> Set(user), plus the reporter's session id to leave out.
export function indexSessions(sessions) {
  const idx = new Map();
  for (const s of sessions) {
    let byRoute = idx.get(s.build); if (!byRoute) idx.set(s.build, byRoute = new Map());
    for (const r of s.routes) { let u = byRoute.get(r); if (!u) byRoute.set(r, u = new Map()); if (!u.has(s.user)) u.set(s.user, s.id); }
  }
  return idx;
}

// The builds a bug was live on: an explicit window (demo bugs know where they came in and were fixed), else from the
// build live when it was reported up to the last build deployed before it was resolved (or now).
export function badBuilds(builds, { from = null, to = null, reportedAt = null, resolvedAt = null }) {
  const order = builds.map(b => b.id);
  let i = from ? order.indexOf(from) : -1;
  if (i < 0 && reportedAt != null) i = builds.reduce((k, b, j) => (b.deployedAt <= reportedAt ? j : k), -1);
  if (i < 0) return [];
  let j = to ? order.indexOf(to) : builds.length;
  if (!to && resolvedAt != null) j = builds.findIndex((b, k) => k > i && b.deployedAt > resolvedAt), j = j < 0 ? builds.length : j;
  return order.slice(i, j < 0 ? builds.length : j);
}

// issues: [{ key, summary, text, created, resolved, shake, hunted }]. sourceFor(issue) -> { id, app, routes, builds,
// index, window(issue) -> { from?, to?, reportedAt?, resolvedAt? }, simulated } | null.
export function scanBugs(issues, sourceFor) {
  const rows = [], unmatched = [], everyone = new Set();
  for (const issue of issues) {
    const src = sourceFor(issue);
    if (!src) { unmatched.push({ key: issue.key, why: "no code map or sessions for its app" }); continue; }
    const where = screenOf(issue, src.routes);
    if (!where) { unmatched.push({ key: issue.key, why: "no screen path in the report" }); continue; }
    const builds = badBuilds(src.builds, src.window(issue));
    if (!builds.length) { unmatched.push({ key: issue.key, why: "no build was live when it was reported" }); continue; }
    const people = new Set();
    for (const b of builds) for (const [user, session] of src.index.get(b)?.get(where.route) ?? []) if (session !== issue.shake?.session) { people.add(user); everyone.add(`${src.id}:${user}`); }
    rows.push({ key: issue.key, summary: issue.summary, app: src.app, route: where.route, placedBy: where.from, builds, people: people.size, status: issue.status ?? null, done: !!issue.done, hunted: issue.hunted ?? null, simulated: !!src.simulated });
  }
  rows.sort((a, b) => Number(a.done) - Number(b.done) || b.people - a.people);
  const open = rows.filter(r => !r.done);
  return {
    scanned: issues.length, matched: rows.length, open: open.length, people: everyone.size, rows, unmatched,
    simulated: rows.some(r => r.simulated),
    how: "Distinct people who opened the reported screen on a build that carried the bug, minus the reporter. An upper bound at the screen level: gating a fix narrows it to people who drew the broken code.",
  };
}
