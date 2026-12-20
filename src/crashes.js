// Crash counts from Sentry (cli/sessions.mjs --from sentry). For a crash, Sentry already knows how many people hit
// it: every crash reports itself with a user. ShakeFix does not search for those people again; it shows Sentry's
// count on the Jira issue about that crash, next to the gate and the case file. Stored per project: Sentry issue id,
// short id, title, people, events, first/last seen, releases and the screens it happened on. No user ids.
import * as kvsNs from "@forge/kvs";
import { routeFor } from "./widget-intake.js";

const pick = (ns, name) => ns[name] ?? ns.default?.[name];
const kvs = pick(kvsNs, "kvs");
const PROJECT = /^[A-Z][A-Z0-9_]+$/;
const MAX_GROUPS = 300;
const key = p => `crashes:${p}`;
const EMAIL = /[^\s@<>"']+@[^\s@<>"']+\.[A-Za-z]{2,}/g;
const esc = x => x.replace(/[.*+?^${}()|[\]\\-]/g, "\\$&");
const iso = t => { const d = Date.parse(t); return Number.isNaN(d) ? null : new Date(d).toISOString(); };

// body: { crashes: [{ id, shortId?, title, users, events, firstSeen, lastSeen, releases: [], paths: [], counted }] }
export async function saveCrashes(project, body, codegraph = null) {
  if (!PROJECT.test(project)) throw new Error("bad project key");
  const list = body?.crashes;
  if (!Array.isArray(list) || !list.length) throw new Error('crashes need "crashes": [{ id, title, users, events }]');
  const routes = codegraph?.nodes?.Screen?.map(s => s.route) ?? [];
  const groups = list.map((c, i) => {
    const id = String(c?.id ?? "").slice(0, 40);
    if (!/^[A-Za-z0-9_-]+$/.test(id)) throw new Error(`crashes[${i}] needs the Sentry issue id`);
    if (Array.isArray(c.userIds) || Array.isArray(c.users)) throw new Error(`crashes[${i}]: send the count of people, not their ids`);
    const users = Number(c.users), events = Number(c.events ?? 0);
    if (!Number.isFinite(users) || users < 0) throw new Error(`crashes[${i}].users is not a count`);
    const screens = [...new Set((Array.isArray(c.paths) ? c.paths : []).map(p => routeFor(String(p), routes)).filter(Boolean))];
    return {
      id, shortId: c.shortId ? String(c.shortId).slice(0, 40) : null,
      title: String(c.title ?? "").replace(EMAIL, "[email]").slice(0, 200), // an error message can carry an address
      users: Math.round(users), events: Number.isFinite(events) ? Math.round(events) : 0,
      firstSeen: iso(c.firstSeen), lastSeen: iso(c.lastSeen),
      releases: (Array.isArray(c.releases) ? c.releases : []).map(r => String(r).slice(0, 40)).slice(0, 10),
      screens, counted: c.counted === "sentry" ? "sentry" : "events",
    };
  }).sort((a, b) => b.users - a.users).slice(0, MAX_GROUPS);
  const stored = { project, groups, uploadedAt: Date.now() };
  await kvs.set(key(project), stored);
  return { project, crashes: groups.length, people: groups.reduce((n, g) => n + g.users, 0) };
}

export const loadCrashes = project => (PROJECT.test(project) ? kvs.get(key(project)) : null);

// The crashes a Jira issue is about. First, any Sentry issue it names (short id like SHOP-WEB-1A, or a Sentry link
// with /issues/<id>, which is what Sentry's Jira integration writes). Else, crashes on the screen the user reported
// from, on the build they were on (or any build when the crash's releases are unknown).
export function crashesFor(stored, { text = "", route = null, build = null } = {}) {
  if (!stored?.groups?.length) return { uploaded: !!stored, uploadedAt: stored?.uploadedAt ?? null, total: 0, matched: [], how: null };
  const t = String(text);
  const named = stored.groups.filter(g =>
    new RegExp(`/issues/${g.id}(?![0-9])`).test(t) || (g.shortId && new RegExp(`(^|[^A-Za-z0-9-])${esc(g.shortId)}(?![A-Za-z0-9])`, "i").test(t)));
  const onScreen = named.length || !route ? [] : stored.groups.filter(g => g.screens.includes(route) && (!build || !g.releases.length || g.releases.includes(build)));
  const matched = named.length ? named : onScreen;
  return { uploaded: true, uploadedAt: stored.uploadedAt, total: stored.groups.length, matched, how: named.length ? "named" : onScreen.length ? "screen" : null };
}

export function crashWords(g) {
  const span = g.firstSeen ? ` First seen ${g.firstSeen.slice(0, 10)}${g.lastSeen && g.lastSeen.slice(0, 10) !== g.firstSeen.slice(0, 10) ? `, last seen ${g.lastSeen.slice(0, 10)}` : ""}.` : "";
  const builds = g.releases.length ? ` Builds: ${g.releases.join(", ")}.` : "";
  const how = g.counted === "sentry" ? "Sentry's own count" : "distinct users in the uploaded Sentry events";
  return `${g.users.toLocaleString("en-US")} ${g.users === 1 ? "person" : "people"} hit this crash (${g.events.toLocaleString("en-US")} events; ${how}).${span}${builds}`;
}
