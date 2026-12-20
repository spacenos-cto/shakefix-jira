// BUGS NOBODY FILED: a screen where many more people suddenly stop (their visit ends there) right after a new build,
// and no Jira issue is about that screen. Counted on the team's own uploaded sessions, never estimated by an AI.
// Rule (fixed, shown to the user): for every screen and every pair of consecutive builds, the share of sessions that
// opened the screen and ended on it. Flag a rise of at least 10 points with at least 50 sessions on each build and a
// two-proportion z-score of at least 3. A flagged screen is "filed" when a project issue is placed on it (src/scan.js).

export const RULE = { minSessions: 50, minRise: 0.10, minZ: 3 };

// sessions: [{ user, build, routes: [route], last: route|null }]; builds: [{ id, deployedAt }] in deploy order.
export function dropOffs(sessions, builds) {
  const order = builds.map(b => b.id), t = new Map();
  for (const s of sessions) {
    if (!order.includes(s.build)) continue;
    for (const r of new Set(s.routes)) {
      const k = `${s.build}\u0000${r}`;
      let x = t.get(k); if (!x) t.set(k, x = { n: 0, ended: 0, users: new Set() });
      x.n++; if (s.last === r) { x.ended++; x.users.add(s.user); }
    }
  }
  return { order, cell: (b, r) => t.get(`${b}\u0000${r}`) ?? { n: 0, ended: 0, users: new Set() }, routes: [...new Set([...t.keys()].map(k => k.split("\u0000")[1]))] };
}

const z2 = (e1, n1, e2, n2) => { const p = (e1 + e2) / (n1 + n2); const se = Math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2)); return se ? (e2 / n2 - e1 / n1) / se : 0; };

// placed: [{ key, route, done }] issues already placed on screens. Returns { checked, findings: [...] }.
export function findUnfiled(sessions, builds, placed = [], rule = RULE) {
  const d = dropOffs(sessions, builds), findings = [];
  let checked = 0;
  for (const r of d.routes) for (let i = 1; i < d.order.length; i++) {
    const a = d.cell(d.order[i - 1], r), b = d.cell(d.order[i], r);
    if (a.n < rule.minSessions || b.n < rule.minSessions) continue;
    checked++;
    const before = a.ended / a.n, after = b.ended / b.n, z = z2(a.ended, a.n, b.ended, b.n);
    if (after - before < rule.minRise || z < rule.minZ) continue;
    const filedAs = placed.filter(p => p.route === r).map(p => p.key);
    findings.push({ route: r, build: d.order[i], previous: d.order[i - 1], before: +before.toFixed(3), after: +after.toFixed(3), z: +z.toFixed(1),
      sessions: b.n, people: b.users.size, extraStops: Math.round((after - before) * b.n), filedAs: filedAs.length ? filedAs : null });
  }
  findings.sort((x, y) => Number(!!x.filedAs) - Number(!!y.filedAs) || y.extraStops - x.extraStops);
  return { checked, findings, rule };
}

export function unfiledWords(f) {
  return `On ${f.route}, ${Math.round(f.after * 100)}% of sessions ended on this screen on build ${f.build}, up from ${Math.round(f.before * 100)}% on ${f.previous} (${f.sessions} sessions, z = ${f.z}). That is about ${f.extraStops} more visits that stopped here, from ${f.people} people. No Jira issue is about this screen.`;
}
