// In-memory stand-ins for @forge/api, @forge/kvs, @forge/events and @forge/resolver, so `npm run smoke`
// can drive the real handlers (src/index.js, src/hunter.js) end to end without an Atlassian site.
export const world = {
  projects: { SHOP: { key: "SHOP", issueTypes: [{ name: "Bug" }, { name: "Task" }] } },
  issues: {},
  props: {},
  comments: {},
  links: [],
  kv: new Map(),
  queue: [],
  calls: [],
  next: 1,
};

const json = (status, body) => ({ status, ok: status < 400, text: async () => (body == null ? "" : JSON.stringify(body)) });

function handle(as, url, init = {}) {
  world.calls.push({ as, method: init.method ?? "GET", url });
  const method = init.method ?? "GET";
  const body = typeof init.body === "string" ? JSON.parse(init.body) : null;
  let m;
  if ((m = url.match(/^\/rest\/api\/3\/issue\/([^/?]+)\/properties\/([^/?]+)$/))) {
    const k = `${m[1]}|${m[2]}`;
    if (method === "PUT") { world.props[k] = body; return json(200, {}); }
    return k in world.props ? json(200, { key: m[2], value: world.props[k] }) : json(404, { errorMessages: ["not found"] });
  }
  if ((m = url.match(/^\/rest\/api\/3\/issue\/([^/?]+)\/attachments$/)) && method === "POST") {
    const file = init.body?.get?.("file");
    (world.attachments ??= []).push({ key: m[1], name: file?.name, type: file?.type, size: file?.size, noCheck: init.headers?.["X-Atlassian-Token"] });
    return json(200, [{ id: "att1" }]);
  }
  if ((m = url.match(/^\/rest\/api\/3\/issue\/([^/?]+)\/transitions$/))) {
    if (method === "POST") { const i = world.issues[m[1]]; if (i) i.fields.status = { name: "Done", statusCategory: { key: "done" } }; return json(204, null); }
    return json(200, { transitions: [{ id: "11", name: "Start", to: { name: "In Progress", statusCategory: { key: "indeterminate" } } }, { id: "31", name: "Done", to: { name: "Done", statusCategory: { key: "done" } } }] });
  }
  if ((m = url.match(/^\/rest\/api\/3\/issue\/([^/?]+)\/comment$/))) {
    (world.comments[m[1]] ??= []).push(body.body);
    return json(201, { id: String(world.next++) });
  }
  if ((m = url.match(/^\/rest\/api\/3\/issue\/([^/?]+)\?/))) {
    const i = world.issues[m[1]];
    return i ? json(200, i) : json(404, null);
  }
  if (url === "/rest/api/3/issue" && method === "POST") {
    const p = body.fields.project.key;
    const key = `${p}-${world.next++}`;
    world.issues[key] = { key, fields: { ...body.fields, project: { key: p } } };
    return json(201, { key, id: "1" });
  }
  if (url === "/rest/api/3/search/jql" && /linkedIssues\(/.test(body?.jql ?? "")) {
    const k = body.jql.match(/linkedIssues\(([^)]+)\)/)[1];
    const linked = world.links.flatMap(l => [l.inwardIssue?.key, l.outwardIssue?.key].includes(k) ? [l.inwardIssue?.key, l.outwardIssue?.key] : []).filter(x => x && x !== k);
    const want = body.jql.match(/labels = ([a-z-]+)/)?.[1] ?? "shakefix-notice";
    const issues = linked.map(x => world.issues[x]).filter(i => i && (i.fields.labels ?? []).includes(want)).map(i => ({ key: i.key, fields: i.fields }));
    return json(200, { issues });
  }
  if (url === "/rest/api/3/search/jql") {
    const proj = (body?.jql ?? "").match(/project = ([A-Z0-9_]+)/)?.[1];
    const issues = Object.values(world.issues)
      .filter(i => !(i.fields.labels ?? []).some(l => l === "shakefix-notice" || l === "shakefix-winback"))
      .filter(i => !proj || i.fields.project?.key === proj)
      .map(i => ({ key: i.key, fields: { status: { name: "To Do", statusCategory: { key: "new" } }, created: "2026-12-12", ...i.fields },
        ...(body.properties ? { properties: Object.fromEntries(body.properties.filter(p => `${i.key}|${p}` in world.props).map(p => [p, world.props[`${i.key}|${p}`]])) } : {}) }));
    return json(200, { issues });
  }
  if (url.startsWith("/rest/api/3/mypermissions")) return json(200, { permissions: { ADMINISTER: { havePermission: world.isAdmin !== false } } });
  if (url === "/rest/api/3/issueLink") { world.links.push(body); return json(201, null); }
  if ((m = url.match(/^\/rest\/api\/3\/project\/([^/?]+)$/))) {
    const p = world.projects[m[1]];
    return p ? json(200, p) : json(404, null);
  }
  return json(404, { error: `fake Jira has no ${method} ${url}` });
}

// @forge/api
// Teamwork Graph: canned curated-query answers keyed by operation name (world.twg), recorded in world.twgCalls.
const twgAnswer = (query, variables, operationName, _ext, headers) => {
  world.twgCalls ??= [];
  world.twgCalls.push({ operationName, variables, headers });
  const body = (world.twg ?? {})[operationName] ?? { data: null, errors: [{ message: "no canned answer" }] };
  return { ok: true, status: 200, json: async () => body };
};
const requester = as => ({
  requestJira: async (r, init) => handle(as, r.value ?? String(r), init),
  ...(as === "user" ? { requestTeamworkGraph: async (...a) => twgAnswer(...a) } : {}),
});
export const route = (strings, ...vals) => {
  const value = strings.reduce((s, str, i) => s + str + (i < vals.length ? encodeURIComponent(vals[i]) : ""), "");
  return { value, toString: () => value };
};
const api = { asUser: () => requester("user"), asApp: () => requester("app") };
export default api;

// @forge/kvs
export const kvs = {
  get: async k => (world.kv.has(k) ? structuredClone(world.kv.get(k)) : undefined),
  set: async (k, v) => {
    const size = JSON.stringify(v).length;
    if (size > 240 * 1024) throw new Error(`fake KVS: value for ${k} is ${size} bytes (> 240 KiB)`);
    world.kv.set(k, structuredClone(v));
  },
  delete: async k => { world.kv.delete(k); },
  getSecret: async k => (world.secrets ??= new Map()).get(k),
  setSecret: async (k, v) => { (world.secrets ??= new Map()).set(k, v); },
};

// @forge/events
export class Queue {
  constructor({ key }) { this.key = key; }
  async push(ev) { for (const e of [].concat(ev)) world.queue.push({ queue: this.key, ...e }); return { jobId: "job-1" }; }
}

// @forge/resolver
export class Resolver {
  constructor() { this.fns = {}; }
  define(name, fn) { this.fns[name] = fn; }
  getDefinitions() { return this.fns; }
}
