// A team's own sessions, uploaded from its analytics (cli/sessions.mjs), so "who else saw the bug?" works on the
// team's app, not only on the demos. ShakeFix keeps per session: id, user id, build, first time seen, the screen it ended on, and which
// screens of the code map it opened (real URLs are mapped to route patterns on upload and then dropped).
import * as kvsNs from "@forge/kvs";
import { routeFor } from "./widget-intake.js";

const pick = (ns, name) => ns[name] ?? ns.default?.[name];
const kvs = pick(kvsNs, "kvs");
const PROJECT = /^[A-Z][A-Z0-9_]+$/;
const PER_CHUNK = 2500;
const MAX_SESSIONS = 100_000;
const metaKey = p => `sessions:${p}:meta`;
const partKey = (p, i) => `sessions:${p}:${i}`;

// body: { builds?: [{ id, deployedAt }], views: [{ session, user, at, path, build }] } — page views, any order.
export async function saveSessions(project, body, codegraph) {
  if (!PROJECT.test(project)) throw new Error("bad project key");
  const views = body?.views;
  if (!Array.isArray(views) || !views.length) throw new Error('sessions need "views": [{ session, user, at, path, build }]');
  const routes = codegraph.nodes.Screen.map(s => s.route);
  const byId = new Map();
  let unmatched = 0;
  for (const [i, v] of views.entries()) {
    const id = String(v?.session ?? "").slice(0, 60), user = String(v?.user ?? "").slice(0, 80);
    if (!id) throw new Error(`views[${i}] needs a session id`);
    if (/@/.test(user)) throw new Error(`views[${i}].user looks like an email: send your internal user id, not personal data`);
    const at = Date.parse(v.at);
    if (Number.isNaN(at)) throw new Error(`views[${i}].at is not a date`);
    const route = routeFor(v.path, routes);
    if (!route) { unmatched++; continue; }
    const s = byId.get(id) ?? { id, user, build: String(v.build ?? "?").slice(0, 40), first: at, lastAt: -Infinity, last: -1, routes: new Set() };
    s.first = Math.min(s.first, at);
    s.routes.add(routes.indexOf(route));
    if (at >= s.lastAt) { s.lastAt = at; s.last = routes.indexOf(route); } // the screen the session ended on (for drop-offs)
    byId.set(id, s);
  }
  if (byId.size > MAX_SESSIONS) throw new Error(`too many sessions (${byId.size}); send the days around the bug`);
  const rows = [...byId.values()].map(s => [s.id, s.user, s.build, s.first, [...s.routes], s.last]);
  const prev = await kvs.get(metaKey(project));
  const parts = Math.ceil(rows.length / PER_CHUNK);
  for (let i = 0; i < parts; i++) await kvs.set(partKey(project, i), rows.slice(i * PER_CHUNK, (i + 1) * PER_CHUNK));
  for (let i = parts; i < (prev?.parts ?? 0); i++) await kvs.delete(partKey(project, i));
  const builds = (Array.isArray(body.builds) ? body.builds : [])
    .map(b => ({ id: String(b.id).slice(0, 40), deployedAt: Date.parse(b.deployedAt) }))
    .filter(b => b.id && !Number.isNaN(b.deployedAt)).sort((a, b) => a.deployedAt - b.deployedAt);
  const meta = { project, parts, sessions: rows.length, views: views.length, unmatched, routes, builds, uploadedAt: Date.now() };
  await kvs.set(metaKey(project), meta);
  return meta;
}

export const getSessionsMeta = project => (PROJECT.test(project) ? kvs.get(metaKey(project)) : null);

export async function loadSessions(project) {
  const meta = await getSessionsMeta(project);
  if (!meta) return null;
  const sessions = [];
  for (let i = 0; i < meta.parts; i++) for (const r of (await kvs.get(partKey(project, i))) ?? []) sessions.push({ id: r[0], user: r[1], build: r[2], first: r[3], routes: r[4].map(x => meta.routes[x]), last: r[5] == null || r[5] < 0 ? null : meta.routes[r[5]] });
  return { meta, sessions };
}

// Who else saw it: sessions (not the reporter's) on a bad build that opened a screen drawing the fixed code.
// badBuilds: the build the reporter saw and every later build before the fix (from the uploaded build list).
export function ownVictims({ sessions, meta }, { screens, reportedBuild, fixBuild = null, reporterSession = null }) {
  const order = meta.builds.map(b => b.id);
  const from = order.indexOf(reportedBuild), to = fixBuild ? order.indexOf(fixBuild) : order.length;
  const bad = new Set(from < 0 ? [reportedBuild] : order.slice(from, to < 0 ? order.length : to));
  const screenSet = new Set(screens);
  const ruledOut = { reportedItThemselves: 0, drewItOnABuildWithoutTheBug: 0, neverDrewIt: 0 };
  const victims = [];
  for (const s of sessions) {
    const saw = s.routes.filter(r => screenSet.has(r));
    if (!saw.length) { ruledOut.neverDrewIt++; continue; }
    if (s.id === reporterSession) { ruledOut.reportedItThemselves++; continue; }
    if (!bad.has(s.build)) { ruledOut.drewItOnABuildWithoutTheBug++; continue; }
    victims.push({ session: s.id, user: s.user, build: s.build, firstSeen: s.first, screen: saw[0] });
  }
  victims.sort((a, b) => a.firstSeen - b.firstSeen);
  return { victims, ruledOut, badBuilds: [...bad], searched: sessions.length };
}
