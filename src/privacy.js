// Atlassian personal data reporting. ShakeFix keeps two kinds of Atlassian account id:
// the code owners an admin picks in settings, and the reviewer who confirmed a gate.
// Once a week (and on demand) they are reported to Atlassian; a closed account is erased
// from both places. Names, emails and avatars are never stored: Jira shows them live.
import * as apiNs from "@forge/api";
import * as kvsNs from "@forge/kvs";
import { store } from "./jira.js";

const pick = (ns, name) => ns[name] ?? ns.default?.[name];
const kvs = pick(kvsNs, "kvs");
const INDEX = "privacy:accounts"; // { [accountId]: { at: ms, issues: [issueKey] } }
const BATCH = 90; // Atlassian's limit per report call

// Remember that a reviewer's account id now sits on an issue's gate.
export async function noteAccount(accountId, issueKey) {
  if (!accountId) return;
  const idx = (await kvs.get(INDEX)) ?? {};
  const row = idx[accountId] ?? { at: 0, issues: [] };
  row.at = Date.now();
  if (issueKey && !row.issues.includes(issueKey)) row.issues = [...row.issues, issueKey].slice(-200);
  idx[accountId] = row;
  await kvs.set(INDEX, idx);
}

// Every stored account id with the time it was last written.
export async function storedAccounts() {
  const [idx, owners] = await Promise.all([kvs.get(INDEX), store.getOwners()]);
  const at = new Map(Object.entries(idx ?? {}).map(([id, r]) => [id, r.at]));
  for (const o of owners) if (o.accountId && !at.has(o.accountId)) at.set(o.accountId, 0);
  return [...at].map(([accountId, ms]) => ({ accountId, updatedAt: new Date(ms || Date.now()).toISOString() }));
}

// Erase a closed account everywhere ShakeFix stored it.
export async function eraseAccount(accountId) {
  const idx = (await kvs.get(INDEX)) ?? {};
  for (const key of idx[accountId]?.issues ?? []) {
    const gate = await store.getGate(key);
    if (gate?.confirmedBy === accountId) await store.setGate(key, { ...gate, confirmedBy: null });
  }
  delete idx[accountId];
  await kvs.set(INDEX, idx);
  const owners = await store.getOwners();
  const kept = owners.filter(o => o.accountId !== accountId);
  if (kept.length !== owners.length) await store.setOwners(kept);
}

export async function reportAccounts() {
  const report = pick(apiNs, "privacy")?.reportPersonalData;
  if (!report) throw new Error("personal data reporting is not available in this runtime");
  const accounts = await storedAccounts();
  let closed = 0;
  for (let i = 0; i < accounts.length; i += BATCH) {
    for (const u of (await report(accounts.slice(i, i + BATCH))) ?? []) {
      if (u.status === "closed") { await eraseAccount(u.accountId); closed++; }
    }
  }
  return { reported: accounts.length, closed };
}
