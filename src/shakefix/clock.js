// The clock: the cost of waiting, measured in people. Pure functions, no Forge imports, so the panel,
// the Rovo/MCP tools, Triage and the offline proof (scripts/proof.mjs) all use exactly this arithmetic.
//
// Two questions, both counted, never estimated by an AI:
//   1. How fast is this bug still hurting people?  people per hour = victims found / hours the bad build was live.
//      While the bug is live, every hour the fix waits adds that many more; the projection is rate x hours.
//   2. How many people a day see the screens a patch changes?  exposure = distinct users per day who opened
//      any screen that draws a changed file (the same code-graph join the gate uses, pointed at traffic).
// All times are in hours on the data's own clock (the demo's two days, or a team's uploaded sessions).

const round1 = x => Math.round(x * 10) / 10;

// victimsSeenH: the hour each victim first saw the bug. window: { fromH, toH | null, nowH }.
// toH is the build that fixed it (null while the bug is live); nowH is the latest moment the data covers.
export function clock(victimsSeenH, { fromH, toH = null, nowH }) {
  const endH = toH ?? nowH;
  const hours = Math.max(endH - fromH, 1 / 60);
  const people = victimsSeenH.length;
  const perHour = people / hours;
  const recentHours = Math.min(24, hours);
  const recent = victimsSeenH.filter(h => h >= endH - recentHours).length;
  const recentPerHour = recent / recentHours;
  const trend = people < 20 ? "too few to tell" : recentPerHour > perHour * 1.15 ? "rising" : recentPerHour < perHour * 0.85 ? "easing" : "steady";
  return {
    live: toH == null,
    people,
    hours: round1(hours),
    perHour: round1(perHour),
    perDay: Math.round(perHour * 24),
    recent: { hours: round1(recentHours), people: recent, perHour: round1(recentPerHour) },
    trend,
    // If the fix waits: how many more people see the bug in the next N hours, at the measured rate.
    ifWaits: hours => Math.round(perHour * Math.max(0, hours)),
  };
}

// Plain JSON for storage and tool answers (drops the function).
export function clockView(c, { horizonHours = null, horizonLabel = null } = {}) {
  if (!c) return null;
  const out = { live: c.live, people: c.people, hours: c.hours, perHour: c.perHour, perDay: c.perDay, recent: c.recent, trend: c.trend,
    ifWaitsAWeek: c.ifWaits(24 * 7), ifWaitsADay: c.ifWaits(24) };
  if (horizonHours != null) out.byDeadline = { hours: round1(horizonHours), people: c.ifWaits(horizonHours), label: horizonLabel };
  return out;
}

// Hold-out test for the projection (published in PROOF.md / MISSES.md): pretend only the first `fraction` of the
// window has happened, project the rest at that rate, and compare with what the full window actually found.
export function holdOut(victimsSeenH, { fromH, endH }, fraction = 0.5) {
  const hours = endH - fromH;
  const cutH = fromH + hours * fraction;
  const seen = victimsSeenH.filter(h => h < cutH).length;
  const rate = seen / (hours * fraction);
  const projected = Math.round(rate * hours);
  const actual = victimsSeenH.length;
  return { cutHours: round1(hours * fraction), seenByCut: seen, projected, actual, errorPct: actual ? Math.round(((projected - actual) / actual) * 1000) / 10 : null };
}

// Exposure: distinct users per day who opened any of `screens`.
// visitors: [{ user, routes: iterable of route patterns }] (one row per session), spanDays: how many days the data covers.
export function exposure(visitors, screens, spanDays) {
  const want = new Set(screens);
  const users = new Set();
  const perScreen = new Map([...want].map(r => [r, new Set()]));
  for (const v of visitors) {
    let hit = false;
    for (const r of v.routes) {
      if (!want.has(r)) continue;
      hit = true;
      perScreen.get(r).add(v.user);
    }
    if (hit) users.add(v.user);
  }
  const days = Math.max(spanDays, 1 / 24);
  return {
    screens: [...perScreen].map(([route, u]) => ({ route, usersPerDay: Math.round(u.size / days) })).sort((a, b) => b.usersPerDay - a.usersPerDay),
    usersPerDay: Math.round(users.size / days),
    users: users.size,
    days: round1(days),
  };
}

// Demo sessions ({ user, startH, endH, steps: [{ route }] }) as visitors, plus the span of the data in days.
export function demoVisitors(sessions) {
  let minH = Infinity, maxH = -Infinity;
  const visitors = sessions.map(s => {
    if (s.startH < minH) minH = s.startH;
    if (s.endH > maxH) maxH = s.endH;
    return { user: s.user, routes: new Set(s.steps.map(st => st.route)) };
  });
  return { visitors, spanDays: sessions.length ? (maxH - minH) / 24 : 0, nowH: sessions.length ? maxH : 0 };
}
