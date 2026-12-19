// Small Jira + storage helpers shared by the panel resolver, the Rovo/MCP actions and the shake intake.
import * as apiNs from "@forge/api";
import * as kvsNs from "@forge/kvs";

// The @forge packages are CommonJS. Under "type": "module" the Forge bundler may put their exports on
// .default, so read each export from wherever it landed.
const pick = (ns, name) => ns[name] ?? ns.default?.[name];
const api = { asUser: (...a) => pick(apiNs, "asUser")(...a), asApp: (...a) => pick(apiNs, "asApp")(...a) };
const route = (...a) => pick(apiNs, "route")(...a);
const kvs = pick(kvsNs, "kvs");

export const SHAKE_PROP = "shakefix-shake";

const ISSUE_KEY = /^[A-Z][A-Z0-9_]+-\d+$/;
export function issueKeyOrThrow(key) {
  const k = String(key ?? "").trim().toUpperCase();
  if (!ISSUE_KEY.test(k)) throw new Error(`"${key}" is not a Jira issue key (like SHOP-1).`);
  return k;
}

// as: "user" (respects the caller's Jira permissions) or "app" (intake / background work only)
const req = as => (as === "app" ? api.asApp() : api.asUser());

async function jira(as, r, init = {}) {
  const res = await req(as).requestJira(r, {
    ...init,
    headers: { Accept: "application/json", ...(init.body && typeof init.body === "string" ? { "Content-Type": "application/json" } : {}), ...init.headers },
  });
  if (res.status === 204) return null;
  const text = await res.text();
  if (!res.ok) {
    const err = new Error(`Jira ${res.status}: ${text.slice(0, 300)}`);
    err.status = res.status;
    throw err;
  }
  return text ? JSON.parse(text) : null;
}

export async function getIssue(key, as = "user") {
  return jira(as, route`/rest/api/3/issue/${key}?fields=summary,project,issuetype`);
}

// Every field of one issue (for the due date and the sprint field, whose custom field id differs per site).
export async function getIssueFields(key, as = "user") {
  const i = await jira(as, route`/rest/api/3/issue/${key}?fields=*all`);
  return i?.fields ?? {};
}

export async function getShake(key, as = "user") {
  try {
    const p = await jira(as, route`/rest/api/3/issue/${key}/properties/${SHAKE_PROP}`);
    return p?.value ?? null;
  } catch (e) {
    if (e.status === 404) return null;
    throw e;
  }
}

export async function setShake(key, payload, as = "user") {
  await jira(as, route`/rest/api/3/issue/${key}/properties/${SHAKE_PROP}`, { method: "PUT", body: JSON.stringify(payload) });
}

// ADF helpers (Atlassian Document Format)
export const adf = {
  doc: (...content) => ({ type: "doc", version: 1, content }),
  p: (...parts) => ({ type: "paragraph", content: parts.map(x => (typeof x === "string" ? { type: "text", text: x } : x)) }),
  b: text => ({ type: "text", text, marks: [{ type: "strong" }] }),
  code: text => ({ type: "text", text, marks: [{ type: "code" }] }),
  h: (level, text) => ({ type: "heading", attrs: { level }, content: [{ type: "text", text }] }),
  table: (head, rows) => ({
    type: "table",
    content: [head, ...rows].map((r, i) => ({
      type: "tableRow",
      content: r.map(c => ({ type: i === 0 ? "tableHeader" : "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: String(c) }] }] })),
    })),
  }),
};

export async function addComment(key, body, as = "user") {
  return jira(as, route`/rest/api/3/issue/${key}/comment`, { method: "POST", body: JSON.stringify({ body }) });
}

export async function createIssue(fields, as = "user") {
  return jira(as, route`/rest/api/3/issue`, { method: "POST", body: JSON.stringify({ fields }) });
}

// Attach a file (the widget's screenshot) to an issue. Multipart, so no JSON content type; Jira needs no-check.
export async function addAttachment(key, { bytes, type, name }, as = "app") {
  const form = new FormData();
  form.append("file", new Blob([bytes], { type }), name);
  return jira(as, route`/rest/api/3/issue/${key}/attachments`, { method: "POST", headers: { "X-Atlassian-Token": "no-check" }, body: form });
}

// Is the calling user a Jira administrator? (Autopilot policies can only be changed by admins.)
export async function canAdminister() {
  const r = await jira("user", route`/rest/api/3/mypermissions?permissions=ADMINISTER`);
  return !!r?.permissions?.ADMINISTER?.havePermission;
}

export async function linkIssues(fromKey, toKey, as = "user") {
  return jira(as, route`/rest/api/3/issueLink`, {
    method: "POST",
    body: JSON.stringify({ type: { name: "Relates" }, inwardIssue: { key: fromKey }, outwardIssue: { key: toKey } }),
  });
}

// Move an issue to the first transition that lands in a "done" status (read-back closes the notice task).
export async function transitionToDone(key, as = "user") {
  const t = await jira(as, route`/rest/api/3/issue/${key}/transitions`);
  const done = (t?.transitions ?? []).find(x => x.to?.statusCategory?.key === "done");
  if (!done) return null;
  await jira(as, route`/rest/api/3/issue/${key}/transitions`, { method: "POST", body: JSON.stringify({ transition: { id: done.id } }) });
  return done.to?.name ?? done.name;
}

export async function issueTypes(projectKey, as = "user") {
  const p = await jira(as, route`/rest/api/3/project/${projectKey}`);
  return (p?.issueTypes ?? []).filter(t => !t.subtask).map(t => t.name);
}

// Search issues with JQL (enhanced search endpoint), as the user.
export async function searchIssues(jql, fields = ["summary", "description"], maxResults = 100, as = "user", properties = undefined) {
  const r = await jira(as, route`/rest/api/3/search/jql`, { method: "POST", body: JSON.stringify({ jql, fields, maxResults, ...(properties ? { properties } : {}) }) });
  return r?.issues ?? [];
}

// Plain text of an ADF document (descriptions, comments).
export function adfText(node) {
  if (!node) return "";
  if (typeof node === "string") return node;
  if (node.type === "text") return node.text ?? "";
  return (node.content ?? []).map(adfText).join(" ");
}

// Storage: last gate result and victim hunt per issue.
export const store = {
  getGate: key => kvs.get(`gate:${key}`),
  setGate: (key, v) => kvs.set(`gate:${key}`, v),
  getVictims: key => kvs.get(`victims:${key}`),
  setVictims: (key, v) => kvs.set(`victims:${key}`, v),
  getCase: key => kvs.get(`case:${key}`),
  setCase: (key, v) => kvs.set(`case:${key}`, v),
  getOwners: async () => (await kvs.get("settings:owners")) ?? [],
  setOwners: rows => kvs.set("settings:owners", rows),
  getSetting: k => kvs.get(`settings:${k}`),
  setSetting: (k, v) => (v == null ? kvs.delete(`settings:${k}`) : kvs.set(`settings:${k}`, v)),
};

// Victims are packed as arrays to stay well under the storage value limit.
export const packVictim = v => [v.session, v.user, v.build, v.firstSeen, v.product, v.productName, v.quantity, v.shown, v.right];
export const unpackVictim = a => ({ session: a[0], user: a[1], build: a[2], firstSeen: a[3], product: a[4], productName: a[5], quantity: a[6], shown: a[7], right: a[8] });

// The hunt runs in chunks of sessions, each well inside one Forge call (25 s). Progress lives in storage, so
// any caller (panel, Rovo action, MCP tool) can advance it. Sessions are independent, so the union of the
// chunks is exactly the full answer (checked by npm run proof).
export async function startVictimHunt(issueKey, payload, symbols) {
  await store.setVictims(issueKey, { status: "running", symbols, shake: payload, next: 0, candidates: 0, rows: [], ms: 0, ruledOut: {}, startedAt: Date.now() });
}
