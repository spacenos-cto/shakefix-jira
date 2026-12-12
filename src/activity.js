// Return activity per project, uploaded by the team after a fix ships (cli/activity.mjs), for "Win them back".
// The team's analytics answers one question per user: have they been seen since the fix shipped, and did they
// uninstall? ShakeFix stores only that: user id, seen-since-fix, uninstalled, and the last-seen time as text.
// No names, emails or events. Stored in Forge KVS in chunks (one value is capped at ~240 KB).
import * as kvsNs from "@forge/kvs";

const pick = (ns, name) => ns[name] ?? ns.default?.[name];
const kvs = pick(kvsNs, "kvs");
const PROJECT = /^[A-Z][A-Z0-9_]+$/;
const PER_CHUNK = 4000;
const MAX_USERS = 200_000;
const metaKey = p => `activity:${p}:meta`;
const partKey = (p, i) => `activity:${p}:${i}`;

// body: { since: "fix shipped at (text)", users: [{ user, seenSinceFix: bool, uninstalled: bool, lastSeen?: text }] }
export async function saveActivity(project, body) {
  if (!PROJECT.test(project)) throw new Error("bad project key");
  const users = body?.users;
  if (!Array.isArray(users) || !users.length) throw new Error('activity needs "users": [{ user, seenSinceFix, uninstalled, lastSeen }]');
  if (users.length > MAX_USERS) throw new Error(`too many users (${users.length}); send only the people who saw the bug or were active around it`);
  const rows = users.map((u, i) => {
    const id = String(u?.user ?? "").trim();
    if (!id || id.length > 80) throw new Error(`users[${i}].user must be a short id`);
    if (/@/.test(id)) throw new Error(`users[${i}].user looks like an email: send your internal user id, not personal data`);
    return [id, u.seenSinceFix ? 1 : 0, u.uninstalled ? 1 : 0, String(u.lastSeen ?? "").slice(0, 40)];
  });
  const prev = await kvs.get(metaKey(project));
  const parts = Math.ceil(rows.length / PER_CHUNK);
  for (let i = 0; i < parts; i++) await kvs.set(partKey(project, i), rows.slice(i * PER_CHUNK, (i + 1) * PER_CHUNK));
  for (let i = parts; i < (prev?.parts ?? 0); i++) await kvs.delete(partKey(project, i));
  const meta = { project, parts, users: rows.length, since: String(body.since ?? "").slice(0, 60), uploadedAt: Date.now() };
  await kvs.set(metaKey(project), meta);
  return meta;
}

export async function loadActivity(project) {
  if (!PROJECT.test(project)) return null;
  const meta = await kvs.get(metaKey(project));
  if (!meta) return null;
  const map = new Map();
  for (let i = 0; i < meta.parts; i++) for (const r of (await kvs.get(partKey(project, i))) ?? []) map.set(r[0], { seenSinceFix: !!r[1], uninstalled: !!r[2], lastSeen: r[3] });
  return { meta, map };
}
