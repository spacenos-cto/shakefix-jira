// Turn analytics exports a team already has into ShakeFix page views: { session, user, at, path, build }.
// Each adapter reads the export's own documented shape; nothing is sent anywhere from here (cli/sessions.mjs sends).
//   posthog — events export (JSON array, {results:[…]} or JSON lines): event "$pageview", properties.$session_id,
//             distinct_id, timestamp, properties.$current_url or $pathname, build from properties.$app_version /
//             properties.app_version / properties.release (or --build-prop).
//   otel    — OTLP/JSON traces (resourceSpans): any span with a URL attribute (url.path, url.full, http.url,
//             http.target, location.href) and a session (session.id, or the trace id); user from user.id / enduser.id;
//             build from the resource's service.version; time from startTimeUnixNano.
//   sentry  — events (JSON array from the events API or an export): user.id, dateCreated / timestamp, release,
//             request.url or the "url" tag, session from contexts.replay.replay_id / the "replayId" tag / contexts.trace.trace_id.
// Builds: when no builds file is given, each build's first sighting is taken as its deploy time.
// Crashes (Sentry only, crashesFromSentry): how many people each crash hit, so a crash bug gets its count without a
// victim search. Two shapes: Sentry's issues list (/api/0/projects/<org>/<project>/issues/) carries Sentry's own
// userCount, which is used as is; error events (level error/fatal, or an exception) are grouped by issue (groupID)
// and their distinct user ids counted here, on your machine. Only counts, issue ids, titles, releases and page paths
// are sent, never user ids.

const urlPath = u => { if (!u) return null; try { return new URL(u, "http://x").pathname; } catch { return null; } };
const attr = (list, ...keys) => { for (const k of keys) { const a = (list ?? []).find(x => x.key === k); if (a) return a.value?.stringValue ?? a.value?.intValue ?? a.value?.doubleValue ?? null; } return null; };
const rowsOf = text => {
  const t = text.trim();
  if (t.startsWith("[")) return JSON.parse(t);
  if (t.startsWith("{")) { try { const j = JSON.parse(t); return j.results ?? j.data ?? j.events ?? (j.resourceSpans ? [j] : [j]); } catch { /* JSON lines */ } }
  return t.split(/\r?\n/).filter(Boolean).map(l => JSON.parse(l));
};

export function fromPostHog(text, { buildProp = null } = {}) {
  const views = [];
  for (const e of rowsOf(text)) {
    if (e.event !== "$pageview") continue;
    const p = e.properties ?? {};
    const build = (buildProp && p[buildProp]) ?? p.$app_version ?? p.app_version ?? p.release ?? p.$lib_version_app ?? "?";
    views.push({ session: p.$session_id ?? e.$session_id, user: e.distinct_id ?? p.distinct_id, at: e.timestamp, path: p.$pathname ?? urlPath(p.$current_url), build: String(build) });
  }
  return views;
}

export function fromOtel(text) {
  const views = [];
  for (const doc of rowsOf(text)) for (const rs of doc.resourceSpans ?? []) {
    const build = attr(rs.resource?.attributes, "service.version", "app.version") ?? "?";
    for (const ss of rs.scopeSpans ?? rs.instrumentationLibrarySpans ?? []) for (const sp of ss.spans ?? []) {
      const a = sp.attributes;
      const path = attr(a, "url.path", "http.target") ?? urlPath(attr(a, "url.full", "http.url", "location.href"));
      if (!path) continue;
      const session = attr(a, "session.id") ?? sp.traceId;
      const user = attr(a, "user.id", "enduser.id") ?? session;
      const ns = BigInt(sp.startTimeUnixNano ?? 0);
      views.push({ session, user: String(user), at: new Date(Number(ns / 1_000_000n)).toISOString(), path, build: String(build) });
    }
  }
  return views;
}

export function fromSentry(text) {
  const views = [];
  for (const e of rowsOf(text)) {
    const tags = Object.fromEntries((e.tags ?? []).map(t => (Array.isArray(t) ? t : [t.key, t.value])));
    const url = e.request?.url ?? tags.url ?? e.contexts?.browser?.url ?? null;
    const path = urlPath(url) ?? tags.transaction ?? null;
    const session = e.contexts?.replay?.replay_id ?? tags.replayId ?? e.contexts?.trace?.trace_id ?? null;
    const user = e.user?.id ?? tags["user.id"] ?? null;
    if (!path || !session) continue;
    views.push({ session, user: String(user ?? session), at: e.dateCreated ?? (typeof e.timestamp === "number" ? new Date(e.timestamp * 1000).toISOString() : e.timestamp), path, build: String(e.release?.version ?? e.release ?? tags.release ?? "?") });
  }
  return views;
}

const tagsOf = e => Object.fromEntries((Array.isArray(e.tags) ? e.tags : Object.entries(e.tags ?? {})).map(t => (Array.isArray(t) ? t : [t.key, t.value])));
const isoOf = t => (t == null ? null : typeof t === "number" ? new Date(t * 1000).toISOString() : String(t));
const isCrash = e => !!(e.exception || (e.entries ?? []).some(x => x.type === "exception") || /^(error|fatal)$/i.test(e.level ?? tagsOf(e).level ?? "") || e["event.type"] === "error" || e.type === "error");

export function crashesFromSentry(text) {
  const groups = new Map();
  for (const e of rowsOf(text)) {
    if (e.userCount != null && e.id != null) {
      // Sentry's issues list: its own count of people, kept as Sentry counted it.
      groups.set(String(e.id), {
        id: String(e.id), shortId: e.shortId ?? null, title: e.title ?? e.metadata?.value ?? "", counted: "sentry",
        users: Number(e.userCount) || 0, events: Number(e.count) || 0, firstSeen: isoOf(e.firstSeen), lastSeen: isoOf(e.lastSeen),
        releases: [e.firstRelease?.version, e.lastRelease?.version].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i), paths: [],
      });
      continue;
    }
    if (!isCrash(e)) continue;
    const tags = tagsOf(e);
    const id = String(e.groupID ?? e["issue.id"] ?? e.issue?.id ?? e.issue_id ?? tags["issue.id"] ?? "");
    if (!id) continue;
    const g = groups.get(id) ?? { id, shortId: typeof e.issue === "string" ? e.issue : null, title: e.title ?? e.message ?? "", counted: "events", userSet: new Set(), events: 0, firstSeen: null, lastSeen: null, releases: [], paths: [] };
    if (g.counted === "sentry") continue; // Sentry's own count wins over a partial event sample
    const user = e.user?.id ?? tags["user.id"] ?? tags.user ?? e.contexts?.replay?.replay_id ?? tags.replayId ?? null;
    if (user != null) g.userSet.add(String(user));
    g.events++;
    const at = isoOf(e.dateCreated ?? e.timestamp);
    if (at && (!g.firstSeen || at < g.firstSeen)) g.firstSeen = at;
    if (at && (!g.lastSeen || at > g.lastSeen)) g.lastSeen = at;
    const rel = e.release?.version ?? e.release ?? tags.release;
    if (rel && !g.releases.includes(String(rel))) g.releases.push(String(rel));
    const path = urlPath(e.request?.url ?? tags.url ?? e.contexts?.browser?.url) ?? tags.transaction ?? null;
    if (path && !g.paths.includes(path) && g.paths.length < 5) g.paths.push(path);
    groups.set(id, g);
  }
  return [...groups.values()].map(({ userSet, ...g }) => (userSet ? { ...g, users: userSet.size } : g)).sort((a, b) => b.users - a.users);
}

// Builds from the views themselves: the first time each build was seen.
export function buildsFromViews(views) {
  const first = new Map();
  for (const v of views) { const t = Date.parse(v.at); if (!Number.isNaN(t) && (!first.has(v.build) || t < first.get(v.build))) first.set(v.build, t); }
  return [...first].filter(([id]) => id && id !== "?").sort((a, b) => a[1] - b[1]).map(([id, t]) => ({ id, deployedAt: new Date(t).toISOString() }));
}

export const ADAPTERS = { posthog: fromPostHog, otel: fromOtel, sentry: fromSentry };
