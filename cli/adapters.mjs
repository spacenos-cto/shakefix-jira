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

// Builds from the views themselves: the first time each build was seen.
export function buildsFromViews(views) {
  const first = new Map();
  for (const v of views) { const t = Date.parse(v.at); if (!Number.isNaN(t) && (!first.has(v.build) || t < first.get(v.build))) first.set(v.build, t); }
  return [...first].filter(([id]) => id && id !== "?").sort((a, b) => a[1] - b[1]).map(([id, t]) => ({ id, deployedAt: new Date(t).toISOString() }));
}

export const ADAPTERS = { posthog: fromPostHog, otel: fromOtel, sentry: fromSentry };
