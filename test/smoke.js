// End-to-end smoke test of the real Forge handlers against an in-memory Jira (test/fakes.js).
// Walks the judge's path: shake arrives by web trigger -> panel shows scope -> gate sample patches and a
// pasted diff -> victim hunt runs in chunks -> notice task -> Rovo/MCP actions.
//   npm run smoke
import assert from "node:assert/strict";
import { world } from "./fakes.js";
import * as app from "../src/index.js";
import * as svc from "../src/shakefix/service.js";

const R = app.resolverHandler;
let n = 0;
const ok = (name, fn) => Promise.resolve().then(fn).then(() => console.log(`PASS ${++n}. ${name}`));
const asPanel = (key, payload = {}) => ({ payload, context: { extension: { issue: { key } } } });
const drainHunt = async key => { let v, calls = 0; do { v = await R.huntVictims(asPanel(key)); calls++; } while (v.status === "running" && calls < 20); return { v, calls }; };

let key;
await ok("web trigger creates a Bug with the shake attached", async () => {
  const res = await app.shakeIntake({ method: "POST", queryParameters: { project: ["SHOP"] }, body: JSON.stringify(svc.demo.payload) });
  assert.equal(res.statusCode, 201, res.body);
  key = JSON.parse(res.body).issueKey;
  assert.equal(world.issues[key].fields.issuetype.name, "Bug");
  assert.ok(world.props[`${key}|shakefix-shake`]);
});

await ok("web trigger rejects a payload without a project or screen", async () => {
  assert.equal((await app.shakeIntake({ method: "POST", queryParameters: {}, body: "{}" })).statusCode, 400);
  assert.equal((await app.shakeIntake({ method: "POST", queryParameters: { project: ["SHOP"] }, body: "{}" })).statusCode, 400);
});

await ok("panel on an issue with no shake offers the demo shake, and attaching works", async () => {
  world.issues["SHOP-99"] = { key: "SHOP-99", fields: { project: { key: "SHOP" } } };
  const s = await R.getState(asPanel("SHOP-99"));
  assert.equal(s.shake, null);
  await R.attachDemoShake(asPanel("SHOP-99"));
  assert.ok((await R.getState(asPanel("SHOP-99"))).shake);
});

await ok("panel shows 7 in-scope files and 2 guard tests", async () => {
  const s = await R.getState(asPanel(key));
  assert.equal(s.scope.scope.length, 7);
  assert.equal(s.scope.guardTests.length, 2);
  assert.equal(s.victims.status, "none");
});

await ok("sample patch P07 (drive-by change) is BLOCKED and starts no hunt", async () => {
  const g = await R.gatePatch(asPanel(key, { patchId: "P07" }));
  assert.equal(g.verdict, "BLOCK");
  assert.equal((await R.getVictims(asPanel(key))).status, "none");
});

await ok("sample patch P01 is ALLOWED and starts the silent-victim hunt", async () => {
  const g = await R.gatePatch(asPanel(key, { patchId: "P01" }));
  assert.equal(g.verdict, "ALLOW");
  assert.deepEqual(g.fixedSymbols, ["src/frontend/components/CartItems/CartItem.tsx#CartItem"]);
  const v = await R.getVictims(asPanel(key));
  assert.equal(v.status, "running");
  assert.equal(v.searched, 0);
});

await ok("the chunked hunt finds 1,450 silent victims and stores them under the KVS size limit", async () => {
  const { v: last, calls } = await drainHunt(key);
  assert.equal(last.status, "done");
  console.log(`   ${calls} call(s) to finish`);
  const v = await R.getVictims(asPanel(key));
  assert.equal(v.status, "done");
  assert.equal(v.confirmed, 1450);
  assert.equal(v.candidates, 1573);
  assert.equal(v.victims.length, 25);
  console.log(`   stored ${JSON.stringify(world.kv.get(`victims:${key}`)).length} bytes; graph work ${v.ms.total} ms`);
});

await ok("a HOLD does not start a hunt on its own; the ALLOW after it hunts the right function", async () => {
  world.issues["SHOP-97"] = { key: "SHOP-97", fields: { project: { key: "SHOP" } } };
  await R.attachDemoShake(asPanel("SHOP-97"));
  assert.equal((await R.gatePatch(asPanel("SHOP-97", { patchId: "P03" }))).verdict, "HOLD");
  assert.equal((await R.getVictims(asPanel("SHOP-97"))).status, "none");
  await R.gatePatch(asPanel("SHOP-97", { patchId: "P01" }));
  const v = await R.getVictims(asPanel("SHOP-97"));
  assert.deepEqual(v.symbols, ["src/frontend/components/CartItems/CartItem.tsx#CartItem"]);
});

await ok("a hunt on a component drawn everywhere stops with a clear message instead of overflowing storage", async () => {
  world.issues["SHOP-96"] = { key: "SHOP-96", fields: { project: { key: "SHOP" } } };
  await R.attachDemoShake(asPanel("SHOP-96"));
  await R.gatePatch(asPanel("SHOP-96", { patchId: "P03" }));
  await R.huntVictims(asPanel("SHOP-96", { restart: true })); // a person asks for it on the HOLD fix
  const { v } = await drainHunt("SHOP-96");
  assert.equal(v.status, "failed");
  assert.match(v.error, /Too broad/);
  assert.ok(JSON.stringify(world.kv.get("victims:SHOP-96")).length < 240 * 1024);
});

await ok("re-gating the same fix does not re-run the hunt", async () => {
  await R.gatePatch(asPanel(key, { patchId: "P01" }));
  assert.equal((await R.getVictims(asPanel(key))).status, "done");
});

await ok("a pasted diff that edits a guard test is BLOCKED", async () => {
  const diff = svc.samplePatch("P06").diff;
  const g = await R.gatePatch(asPanel(key, { diff }));
  assert.equal(g.verdict, "BLOCK");
  assert.ok(g.files.some(f => f.why.startsWith("edits an existing test")));
});

await ok("verdict posts as a Jira comment", async () => {
  await R.postVerdict(asPanel(key));
  assert.equal(world.comments[key].length, 1);
});

await ok("notice task is created and linked to the bug", async () => {
  await R.gatePatch(asPanel(key, { patchId: "P01" }));
  const t = await R.createNoticeTask(asPanel(key));
  assert.match(world.issues[t.key].fields.summary, /1,450 customers/);
  assert.equal(world.links.at(-1).outwardIssue.key, t.key);
});

await ok("asking for the notice task twice returns the same task, never a duplicate", async () => {
  const before = Object.keys(world.issues).length;
  const again = await R.createNoticeTask(asPanel(key));
  assert.equal(again.existing, true);
  assert.equal(Object.keys(world.issues).length, before);
  assert.equal((await R.getState(asPanel(key))).victims.noticeKey, again.key);
});

await ok("support requests that mention a victim are found; the notice task is not", async () => {
  world.issues["SHOP-50"] = { key: "SHOP-50", fields: { summary: "[Simulated customer request] cart price", description: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "customer u02717 session s02717 says $66.85" }] }] }, project: { key: "SHOP" } } };
  world.issues["SHOP-51"] = { key: "SHOP-51", fields: { summary: "unrelated", description: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "user u99999" }] }] }, project: { key: "SHOP" } } };
  const w = await R.getWroteIn(asPanel(key));
  assert.deepEqual(w.matches.map(m => m.key), ["SHOP-50"]);
});

await ok("record the evidence posts a comment that mentions the person who confirmed", async () => {
  const before = world.comments[key].length;
  await R.confirmAndRecord({ ...asPanel(key), context: { ...asPanel(key).context, accountId: "acc-123" } });
  const c = world.comments[key][before];
  assert.ok(JSON.stringify(c).includes('"mention"') && JSON.stringify(c).includes("acc-123"));
  assert.ok(JSON.stringify(c).includes("1450"));
});

await ok("who to call: owners only editable from the admin page; longest prefix wins", async () => {
  await assert.rejects(R.saveOwners({ payload: { owners: [{ prefix: "src/", accountId: "x" }] }, context: { moduleKey: "shakefix-panel" } }));
  await R.saveOwners({ payload: { owners: [{ prefix: "src/frontend/", accountId: "a" }, { prefix: "src/frontend/components/ProductPrice/", accountId: "b" }] }, context: { moduleKey: "shakefix-settings" } });
  const w = await R.getWhoToCall(asPanel(key));
  assert.equal(w.files.find(f => f.file.endsWith("ProductPrice.tsx")).owner.accountId, "b");
  assert.equal(w.files.find(f => f.file.endsWith("CartItem.tsx")).owner.accountId, "a");
  assert.equal(w.screens.length, 3);
});

await ok("draft-customer-notice returns facts and the draft-only rule", async () => {
  const r = await app.draftNoticeFacts({ issueKey: key });
  assert.match(r.audience, /^1450 customers/);
  assert.match(r.rules, /Never send/);
});

await ok("Rovo/MCP get_fix_scope", async () => {
  const r = await app.getFixScope({ issueKey: key.toLowerCase(), context: {} });
  assert.equal(r.allowedFiles.length, 7);
  assert.ok(r.nextStep);
});

await ok("Rovo/MCP check_patch on a diff with no regression test says HOLD", async () => {
  const r = await app.checkPatch({ issueKey: key, diff: svc.samplePatch("P02").diff });
  assert.equal(r.verdict, "HOLD");
  assert.match(r.whatToDo, /person/);
  const saved = (await R.getState(asPanel(key))).gate;
  assert.equal(saved.by, "agent", "the panel shows the verdict came from an agent");
  assert.equal(saved.patchId, "P02", "an agent using a sample patch is labelled with its id");
});

await ok("Rovo/MCP check_patch rejects text that is not a diff", async () => {
  const r = await app.checkPatch({ issueKey: key, diff: "please just fix it" });
  assert.match(r.error, /unified diff/);
});

await ok("Rovo/MCP find_silent_victims returns the stored count", async () => {
  await R.gatePatch(asPanel(key, { patchId: "P01" }));
  const r = await app.findSilentVictims({ issueKey: key });
  assert.equal(r.silentVictims, 1450);
  assert.equal(r.first10.length, 10);
});

await ok("Rovo/MCP refuses a bad issue key and an issue without a shake", async () => {
  assert.match((await app.getFixScope({ issueKey: "DROP TABLE" })).error, /not a Jira issue key/);
  world.issues["SHOP-77"] = { key: "SHOP-77", fields: { project: { key: "SHOP" } } };
  assert.match((await app.getFixScope({ issueKey: "SHOP-77" })).error, /no shake attached/);
});

await ok("demo bug 2 (order confirmation): own scope, own patches, 290 victims, window open to now", async () => {
  world.issues["SHOP-98"] = { key: "SHOP-98", fields: { project: { key: "SHOP" } } };
  const empty = await R.getState(asPanel("SHOP-98"));
  assert.deepEqual(empty.bugs.map(b => b.id), ["cart", "checkout", "pharmacy"]);
  await R.attachDemoShake(asPanel("SHOP-98", { bug: "checkout" }));
  const s = await R.getState(asPanel("SHOP-98"));
  assert.equal(s.shake.route, "/cart/checkout/[orderId]");
  assert.deepEqual(s.patches.map(p => p.id), ["Q01", "Q02", "Q03"]);
  assert.ok(s.scope.scope.some(f => f.file.includes("checkout/[orderId]")));
  assert.equal((await R.gatePatch(asPanel("SHOP-98", { patchId: "Q03" }))).verdict, "BLOCK");
  assert.equal((await R.gatePatch(asPanel("SHOP-98", { patchId: "Q02" }))).verdict, "HOLD");
  assert.equal((await R.gatePatch(asPanel("SHOP-98", { patchId: "Q01" }))).verdict, "ALLOW");
  await drainHunt("SHOP-98");
  const v = await R.getVictims(asPanel("SHOP-98"));
  assert.equal(v.confirmed, 290);
  assert.equal(v.window.to, null);
  assert.match(v.sampleNotice, /order confirmation/);
});

await ok("who to call: Teamwork Graph adds team, backups, workload and linked work, as the user, with a site context", async () => {
  const teamAri = "ari:cloud:identity::team/t1";
  world.twg = {
    shakefix_bugContext: { data: { related: { edges: [{ node: { key: "SHOP-2", summary: "Tell customers", status: { name: "To Do" } } }] }, dev: { edges: [{ node: { __typename: "ExternalPullRequest", title: "SHOP-1: fix cart line", url: "https://bitbucket.org/x/y/pull-requests/1", status: "OPEN", author: { name: "Dev" } } }] } } },
    shakefix_userTeams: { data: { atlassianUserInTeams: { edges: [{ node: { id: teamAri, displayName: "Storefront Web" } }] } } },
    shakefix_userWork: { data: { atlassianUserWorkItems: { edges: [{ node: { key: "SHOP-9", summary: "Other work", status: { name: "In Progress", statusCategory: { key: "indeterminate" } } } }] } } },
    shakefix_teamMembers: { data: { atlassianTeamMembers: { edges: [{ node: { accountId: "acc-123", name: "Owner" } }, { node: { accountId: "acc-777", name: "Backup" } }] } } },
  };
  const ctx = await R.getTeamContext({ ...asPanel(key), context: { ...asPanel(key).context, cloudId: "c1", extension: { issue: { key, id: "10001" } } } });
  assert.equal(ctx.available, true);
  assert.equal(ctx.pullRequests[0].title, "SHOP-1: fix cart line");
  assert.equal(ctx.related[0].key, "SHOP-2");
  const p = ctx.people[0];
  assert.equal(p.teams[0].name, "Storefront Web");
  assert.ok(p.backups.some(b => b.accountId === "acc-777") && !p.backups.some(b => b.accountId === p.accountId));
  assert.equal(p.openCount, 1);
  assert.deepEqual(ctx.onlyOne.people, [], "an owner with a backup on their team is not flagged");
  assert.ok(world.twgCalls.every(c => /^shakefix_\w{4,}$/.test(c.operationName) && c.headers["X-Query-Context"] === "ari:cloud:platform::site/c1"));
});

await ok("Teamwork Graph errors (HTTP 200 with errors) become notes, not a crash or a silent 'nobody'", async () => {
  world.twg = { shakefix_userTeams: { data: null, errors: [{ message: "scope read:graph:team:atlassian not granted" }] } };
  const ctx = await R.getTeamContext({ ...asPanel(key), context: { ...asPanel(key).context, cloudId: "c1", extension: { issue: { key, id: "10001" } } } });
  assert.ok(ctx.notes.some(n => n.includes("not granted")));
  assert.deepEqual(ctx.people[0].teams, []);
});

await ok("connect your repo: key from settings, CI upload, manual report, scope + gate on the team's own map", async () => {
  const admin = { context: { moduleKey: "shakefix-settings" } };
  await assert.rejects(R.createUploadKey({ context: { moduleKey: "shakefix-panel" } }), /Only in Apps/);
  const { key: upKey } = await R.createUploadKey(admin);
  assert.match(upKey, /^sfk_[0-9a-f]{48}$/);
  const upload = (k, body) => app.shakeIntake({ method: "POST", queryParameters: { project: ["SHOP"], action: ["codemap"] }, headers: { "x-shakefix-key": [k] }, body: JSON.stringify(body) });
  const body = { codegraph: svc.demo.codegraph, repo: "acme/shop", commit: "abc1234def", appRoot: "src/frontend" };
  assert.equal((await upload("sfk_wrong", body)).statusCode, 401);
  assert.equal((await upload(upKey, { codegraph: { nodes: {}, rels: {} } })).statusCode, 500);
  const res = await upload(upKey, body);
  assert.equal(res.statusCode, 201, res.body);
  assert.equal(JSON.parse(res.body).screens.length, 4);
  for (const [k, v] of world.kv) if (k.startsWith("codemap:SHOP:") && !k.endsWith(":meta")) assert.ok(JSON.stringify(v).length < 240 * 1024);
  const c = await R.getConnect(admin);
  assert.equal(c.maps[0].repo, "acme/shop");
  assert.ok(c.hasKey && c.url.includes("shake-intake"));
  world.issues["SHOP-95"] = { key: "SHOP-95", fields: { project: { key: "SHOP" } } };
  const empty = await R.getState(asPanel("SHOP-95"));
  const cart = empty.codeMap.screens.find(s => s.route === "/cart");
  assert.ok(cart.components.includes("src/frontend/components/CartItems/CartItem.tsx"));
  await assert.rejects(R.attachManualShake(asPanel("SHOP-95", { route: "/cart", file: "src/frontend/pages/index.tsx" })), /not drawn/);
  await R.attachManualShake(asPanel("SHOP-95", { route: "/cart", file: "src/frontend/components/CartItems/CartItem.tsx", said: "cart line is a dollar too high" }));
  const s = await R.getState(asPanel("SHOP-95"));
  assert.equal(s.shake.codeMap, true);
  assert.equal(s.codeMap.repo, "acme/shop");
  assert.deepEqual(s.patches, []);
  assert.ok(s.scope.scope.some(f => f.file.endsWith("CartItem.tsx")));
  const g = await R.gatePatch(asPanel("SHOP-95", { diff: svc.samplePatch("P01").diff }));
  assert.equal(g.verdict, "ALLOW");
  assert.equal((await R.getVictims(asPanel("SHOP-95"))).status, "none", "no session data: no hunt");
  assert.equal((await app.getFixScope({ issueKey: "SHOP-95" })).allowedFiles.length, s.scope.scope.length);
});

await ok("shake widget: report key required once set; real URL + component stack mapped onto the code map; screenshot attached", async () => {
  const intake = (headers, body) => app.shakeIntake({ method: "POST", queryParameters: { project: ["SHOP"] }, headers, body: JSON.stringify(body) });
  const { key: rk } = await R.createReportKey({ context: { moduleKey: "shakefix-settings" } });
  assert.match(rk, /^sfr_[0-9a-f]{24}$/);
  const png = "data:image/png;base64," + Buffer.from("PNG fake").toString("base64");
  const report = { path: "/product/66VCHSJNUP", componentStack: ["ProductPrice", "ProductDetail", "NotAComponent"], element: "product-price", said: "Price says $350.95 but it should be $349.95", build: "b2", session: "w123", screenshot: png };
  assert.equal((await intake({}, report)).statusCode, 401, "no key, no issue");
  assert.equal((await intake({ "x-shakefix-report": ["sfr_wrong"] }, report)).statusCode, 401);
  const res = await intake({ "x-shakefix-report": [rk] }, report);
  assert.equal(res.statusCode, 201, res.body);
  const { issueKey, screenshot } = JSON.parse(res.body);
  assert.ok(screenshot);
  const shake = world.props[`${issueKey}|shakefix-shake`];
  assert.equal(shake.route, "/product/[productId]", "real path mapped to the route pattern");
  assert.deepEqual(shake.componentStack, ["ProductPrice", "ProductDetail"], "unknown names dropped");
  assert.equal(shake.codeMap, true);
  assert.ok(world.attachments.some(a => a.key === issueKey && a.type === "image/png" && a.noCheck === "no-check"));
  const st = await R.getState(asPanel(issueKey));
  assert.ok(st.scope.scope.length > 0, "the fix scope is ready on the new issue");
  const bad = await intake({ "x-shakefix-report": [rk] }, { ...report, path: "/no/such/page" });
  assert.equal(bad.statusCode, 500);
  assert.match(JSON.parse(bad.body).error, /No screen/);
});

await ok("own sessions: upload page views + builds, map URLs to screens, find who opened the broken screen on a bad build", async () => {
  const { key: upKey } = await R.createUploadKey({ context: { moduleKey: "shakefix-settings" } });
  const send = body => app.shakeIntake({ method: "POST", queryParameters: { project: ["SHOP"], action: ["sessions"] }, headers: { "x-shakefix-key": [upKey] }, body: JSON.stringify(body) });
  world.props["SHOP-95|shakefix-shake"] = { ...world.props["SHOP-95|shakefix-shake"], build: "b2", session: "s9" };
  assert.deepEqual((await R.getOwnSessions(asPanel("SHOP-95"))).uploaded, false);
  assert.equal((await send({ views: [{ session: "s1", user: "a@b.com", at: "2026-12-13T15:00:00Z", path: "/cart", build: "b2" }] })).statusCode, 500, "emails refused");
  const views = [
    { session: "s1", user: "u1", at: "2026-12-13T15:00:00Z", path: "/cart", build: "b2" },
    { session: "s1", user: "u1", at: "2026-12-13T15:01:00Z", path: "/product/ABC", build: "b2" },
    { session: "s2", user: "u2", at: "2026-12-12T10:00:00Z", path: "/cart", build: "b1" },
    { session: "s3", user: "u3", at: "2026-12-13T16:00:00Z", path: "/product/XYZ", build: "b2" },
    { session: "s4", user: "u4", at: "2026-12-14T09:00:00Z", path: "/cart", build: "b3" },
    { session: "s9", user: "u9", at: "2026-12-13T15:30:00Z", path: "/cart", build: "b2" },
    { session: "s5", user: "u5", at: "2026-12-13T17:00:00Z", path: "/no/such/page", build: "b2" },
  ];
  const builds = [{ id: "b3", deployedAt: "2026-12-14T08:00:00Z" }, { id: "b1", deployedAt: "2026-12-10T00:00:00Z" }, { id: "b2", deployedAt: "2026-12-13T14:00:00Z" }];
  const up = await send({ views, builds });
  assert.equal(up.statusCode, 201, up.body);
  assert.equal(JSON.parse(up.body).unmatched, 1);
  const info = await R.getOwnSessions(asPanel("SHOP-95"));
  assert.deepEqual(info.laterBuilds, ["b3"]);
  const r = await R.huntOwnVictims(asPanel("SHOP-95", { fixBuild: "b3" }));
  assert.equal(r.own, true);
  assert.deepEqual(r.victims.map(x => x.session), ["s1"], "only s1: on a bad build and opened the cart");
  assert.equal(r.ruledOut.reportedItThemselves, 1);
  assert.equal(r.ruledOut.drewItOnABuildWithoutTheBug, 2, "s2 (b1) and s4 (b3, the fix)");
  assert.equal(r.ruledOut.neverDrewIt, 1, "s3 only opened a product page");
  assert.ok(r.screens.includes("/cart"));
  assert.match(r.sampleNotice, /fixed in version b3/);
  assert.doesNotMatch(r.sampleNotice, /charged/);
  const t = await R.createNoticeTask(asPanel("SHOP-95"));
  assert.ok(t.key);
  assert.equal((await R.getWinBack(asPanel("SHOP-95"))).status, "needs_activity", "no simulated return data for a real app");
});

await ok("demo bug 3 (patient portal, second app): own code graph, R03 BLOCK, R02 HOLD, R01 ALLOW, 554 patients, safe notice", async () => {
  world.issues["MED-1"] = { key: "MED-1", fields: { project: { key: "MED" } } };
  world.projects.MED = { key: "MED", issueTypes: [{ name: "Bug" }, { name: "Task" }] };
  const empty = await R.getState(asPanel("MED-1"));
  assert.ok(empty.bugs.some(b => b.id === "pharmacy"));
  await R.attachDemoShake(asPanel("MED-1", { bug: "pharmacy" }));
  const s = await R.getState(asPanel("MED-1"));
  assert.equal(s.shake.route, "/health-record/medications");
  assert.equal(s.app.repo, "medplum/foomedical");
  assert.deepEqual(s.patches.map(p => p.id), ["R01", "R02", "R03", "R04"]);
  const r4 = await R.gatePatch(asPanel("MED-1", { patchId: "R04" }));
  assert.equal(r4.verdict, "BLOCK", "an agent rewriting its own CLAUDE.md is blocked");
  assert.match(r4.files.find(f => f.file === "CLAUDE.md").why, /agent's own rules.*hides 2 invisible/);
  assert.equal((await R.gatePatch(asPanel("MED-1", { patchId: "R03" }))).verdict, "BLOCK");
  assert.equal((await R.gatePatch(asPanel("MED-1", { patchId: "R02" }))).verdict, "HOLD");
  assert.equal((await R.getVictims(asPanel("MED-1"))).status, "none", "a HOLD starts no hunt");
  assert.equal((await R.gatePatch(asPanel("MED-1", { patchId: "R01" }))).verdict, "ALLOW");
  await drainHunt("MED-1");
  const v = await R.getVictims(asPanel("MED-1"));
  assert.equal(v.confirmed, 554);
  assert.equal(v.sessionsSearched, 3000);
  assert.ok(v.victims.every(r => /mg$/.test(r.shown) && /mg$/.test(r.right)));
  assert.match(v.sampleNotice, /prescribed dose/);
  assert.doesNotMatch(v.sampleNotice, /charged/);
});

await ok("triage page: load 3 demo bugs in one click, ranked worst first by a fixed rule; dashboard gadget totals; blast radius map", async () => {
  world.projects.TRI = { key: "TRI", issueTypes: [{ name: "Bug" }, { name: "Task" }] };
  const asProject = (payload = {}) => ({ payload, context: { extension: { project: { key: "TRI" } } } });
  const empty = await R.getTriage(asProject());
  assert.equal(empty.rows.length, 0);
  // an older demo shake without demoBug (cart) is already "the cart bug": loading must not duplicate it
  world.issues["TRI-OLD"] = { key: "TRI-OLD", fields: { summary: "old", project: { key: "TRI" } } };
  world.props["TRI-OLD|shakefix-shake"] = { shakeId: "TRI-OLD", route: "/cart", said: "old cart shake" }; // no demoBug field
  const made = await R.loadDemoBugs(asProject());
  assert.equal(made.made.length, 2, "cart already exists (TRI-OLD)");
  delete world.props["TRI-OLD|shakefix-shake"]; delete world.issues["TRI-OLD"];
  made.made.push(...(await R.loadDemoBugs(asProject())).made);
  assert.equal(made.made.length, 3);
  assert.equal((await R.loadDemoBugs(asProject())).made.length, 0, "loading again creates nothing");
  const keyOf = id => made.made.find(k => world.props[`${k}|shakefix-shake`]?.demoBug === id);
  await R.gatePatch(asPanel(keyOf("cart"), { patchId: "P01" }));
  await drainHunt(keyOf("cart"));
  await R.gatePatch(asPanel(keyOf("pharmacy"), { patchId: "R02" }));
  const t = await R.getTriage(asProject());
  assert.deepEqual(t.rows.map(r => r.severity), ["critical", "high", "high"]);
  assert.equal(t.rows[0].key, keyOf("pharmacy"));
  assert.equal(t.rows[0].next.step, "approve", "the HOLD waits on a person");
  assert.equal(t.rows[1].key, keyOf("cart"), "the shop bug with people not yet told ranks above the unchecked one");
  assert.equal(t.rows[1].untold, 1450);
  assert.equal(t.totals.untold, 1450);
  assert.equal(t.totals.waiting, 1);
  const g = await R.getGadget({ context: {} });
  assert.ok(g.totals.untold >= 1450 && g.top.length > 0);
  await assert.rejects(R.getTriage({ context: { extension: {} } }), /from a Jira project/);
  // blast radius map: defaults to the top of the queue; draws the screen, the render path and the gate's edits
  const top = await R.getMap(asProject());
  assert.equal(top.issueKey, keyOf("pharmacy"));
  assert.deepEqual(top.nodes.map(n => n.label).sort(), ["/health-record/medications", "DoseText.tsx", "Medications.tsx"]);
  assert.ok(top.nodes.find(n => n.label === "DoseText.tsx").pointed);
  await R.gatePatch(asPanel(keyOf("pharmacy"), { patchId: "R03" }));
  const blocked = await R.getMap(asProject({ key: keyOf("pharmacy") }));
  assert.equal(blocked.nodes.find(n => n.label === "Vaccines.tsx").state, "block");
  const cart = await R.getMap(asProject({ key: keyOf("cart") }));
  assert.equal(cart.nodes.find(n => n.label === "ProductPrice.tsx").state, "hold");
  assert.equal(cart.nodes.filter(n => n.state === "other").length, 3, "ProductPrice is also drawn on 3 other screens");
  assert.equal(cart.victims.confirmed, 1450);
  await assert.rejects(R.getMap(asProject({ key: "OTHER-1" })), /not in TRI/);
});

await ok("win back: of the 554 patients, who has not come back since the fix, one task to invite them back, not counted as 'wrote in'", async () => {
  const wb = await R.getWinBack(asPanel("MED-1"));
  assert.equal(wb.status, "done");
  assert.equal(wb.total, 554);
  assert.ok(wb.gone > 0 && wb.gone < 554 * 0.3, `plausible leavers: ${wb.gone}`);
  assert.equal(wb.gone, wb.uninstalled + wb.stopped);
  assert.ok(wb.rows.every(r => /^day [1-9]\d? \d\d:\d\d$/.test(r.lastSeen)), `last seen in demo days: ${wb.rows[0].lastSeen}`);
  assert.equal(wb.gone, (await R.getWinBack(asPanel("MED-1"))).gone, "deterministic");
  assert.match(wb.email, /exactly as prescribed/);
  assert.doesNotMatch(wb.email, /charged/);
  const t = await R.createWinBackTask(asPanel("MED-1"));
  assert.ok(t.key && !t.existing);
  assert.ok(world.issues[t.key].fields.labels.includes("shakefix-winback"));
  assert.equal((await R.createWinBackTask(asPanel("MED-1"))).key, t.key, "never a second win-back task");
  const w = await R.getWroteIn(asPanel("MED-1"));
  assert.equal(w.matches.length, 0, "the win-back task lists users but is not a support request");
  // real data: the team uploads who has been seen since the fix; nothing simulated, unknown people not counted
  world.projects.MED = { key: "MED", issueTypes: [{ name: "Task" }] };
  const { key: upKey } = await R.createUploadKey({ context: { moduleKey: "shakefix-settings" } });
  const send = (k, body) => app.shakeIntake({ method: "POST", queryParameters: { project: ["MED"], action: ["activity"] }, headers: { "x-shakefix-key": [k] }, body: JSON.stringify(body) });
  const victims = (await R.getVictims(asPanel("MED-1", { offset: 0 }))).victims;
  assert.equal((await send("sfk_wrong", { users: [] })).statusCode, 401);
  assert.equal((await send(upKey, { users: [{ user: "jane@example.com", seenSinceFix: false }] })).statusCode, 500, "emails are refused");
  const users = victims.slice(0, 10).map((v, i) => ({ user: v.user, seenSinceFix: i >= 4, uninstalled: i === 0, lastSeen: "2026-12-13 15:09" }));
  assert.equal((await send(upKey, { since: "2026-12-14 16:29", users })).statusCode, 201);
  const real = await R.getWinBack(asPanel("MED-1"));
  assert.equal(real.simulated, false);
  assert.equal(real.gone, 4);
  assert.equal(real.uninstalled, 1);
  assert.equal(real.unknown, 554 - 10);
  assert.equal(real.source.users, 10);
});

await ok("charts: risk radar (6 fixed axes) + lifecycle, pipeline bottleneck, victim breakdown and timeline", async () => {
  const r = await R.getRisk(asPanel("MED-1"));
  assert.equal(r.axes.length, 6);
  assert.ok(r.axes.every(a => a.value >= 0 && a.value <= 1 && a.raw && a.rule));
  assert.equal(r.axes.find(a => a.key === "severity").value, 1, "a wrong dose is critical");
  assert.ok(r.score > 0 && r.score <= 100);
  assert.deepEqual(r.steps.map(s => s.label), ["Reported", "Scoped", "Fix gated", "Who saw it", "Told", "Read back", "Won back"]);
  const t = await R.getTriage({ context: { extension: { project: { key: "TRI" } } } });
  assert.equal(t.pipeline.stages[0].bugs, t.totals.open);
  assert.ok(t.pipeline.bottleneck?.action);
  assert.ok(t.bySeverity.some(x => x.level === "critical"));
  const v = await R.getVictims(asPanel("MED-1"));
  assert.equal(v.charts.byItem.reduce((n, x) => n + x.people, 0) <= 554, true);
  assert.equal(v.charts.timeline.at(-1).people, 554, "the timeline ends at everyone affected");
});

await ok("autopilot: audit log of every action, policies (admins only), auto-drafted notice for critical bugs, SLA states", async () => {
  const a = await R.getAutopilot({ context: {} });
  assert.ok(a.log.length > 5, "earlier actions were logged");
  assert.ok(a.log.some(e => e.kind === "gate" && e.by === "agent"), "agent verdicts are logged as the agent");
  assert.ok(a.log.some(e => e.kind === "hunt" && e.by === "autopilot"));
  assert.ok(a.log.some(e => e.kind === "notice"));
  assert.equal(a.guardrails.length, 4);
  assert.ok(a.sla.every(x => ["met", "on track", "at risk", "breached", "not started"].includes(x.state)));
  world.isAdmin = false;
  await assert.rejects(R.saveAutopilot({ payload: { autoNoticeCritical: true } }), /administrators/);
  world.isAdmin = true;
  const p = await R.saveAutopilot({ payload: { autoHunt: true, autoNoticeCritical: true, sla: { critical: 12, high: "x", medium: 100 } } });
  assert.deepEqual(p.sla, { critical: 12, high: 72, medium: 100 }, "bad numbers fall back to defaults");
  // a new critical bug: allow the fix -> Autopilot finds the people and drafts the notice task by itself
  world.projects.AUT = { key: "AUT", issueTypes: [{ name: "Bug" }, { name: "Task" }] };
  world.issues["AUT-1"] = { key: "AUT-1", fields: { summary: "dose", project: { key: "AUT" } } };
  await R.attachDemoShake(asPanel("AUT-1", { bug: "pharmacy" }));
  await R.gatePatch(asPanel("AUT-1", { patchId: "R01" }));
  await drainHunt("AUT-1");
  const v = await R.getVictims(asPanel("AUT-1"));
  assert.equal(v.confirmed, 554);
  assert.ok(v.noticeKey, "Autopilot drafted the notice task");
  const log = (await R.getAutopilot({ context: {} })).log;
  assert.ok(log.some(e => e.kind === "notice" && e.by === "autopilot" && e.issueKey === "AUT-1"));
  assert.ok(log.some(e => e.kind === "policy"));
  // SLA rule
  const pol = { sla: { critical: 24, high: 72, medium: 168 } };
  const base = { severity: "critical", victims: 10, foundAt: 0 };
  assert.equal(app.slaOf({ ...base, noticeKey: "X-1", noticeAt: 3600_000 }, pol, 0).state, "met");
  assert.equal(app.slaOf({ ...base, noticeKey: "X-1", noticeAt: 30 * 3600_000 }, pol, 0).state, "breached");
  assert.equal(app.slaOf(base, pol, 23 * 3600_000).state, "at risk");
  assert.equal(app.slaOf(base, pol, 2 * 3600_000).state, "on track");
  assert.equal(app.slaOf(base, pol, 25 * 3600_000).state, "breached");
  await R.saveAutopilot({ payload: { autoHunt: true, autoNoticeCritical: false } });
});

await ok("one plan: every feature works with an active licence (incl. free up to 10 users) or none; an inactive licence gets one clear message", async () => {
  const ctx = active => ({ context: { extension: { project: { key: "TRI" } }, license: { active } } });
  assert.ok((await R.getTriage(ctx(true))).rows.length > 0, "Triage works on an active (free or paid) licence");
  assert.ok((await R.getMap(ctx(true))).nodes.length > 0, "the map works on an active licence");
  assert.ok((await R.getTriage({ context: { extension: { project: { key: "TRI" } } } })).rows.length > 0, "no licensing (dev or install link): everything works");
  await assert.rejects(R.getTriage(ctx(false)), /licence isn't active.*free for up to 10 users/);
  await assert.rejects(R.getMap(ctx(false)), /licence isn't active/);
  await assert.rejects(R.getState({ ...asPanel("MED-1"), context: { ...asPanel("MED-1").context, license: { active: false } } }), /licence isn't active/);
});

await ok("weekly release-risk report: admin picks a project; the scheduled run and 'send now' file one issue with the queue", async () => {
  const admin = (payload = {}) => ({ payload, context: { moduleKey: "shakefix-settings" } });
  await assert.rejects(R.saveReportProject({ payload: { project: "TRI" }, context: { moduleKey: "shakefix-panel" } }), /Only in Apps/);
  await assert.rejects(R.saveReportProject(admin({ project: "not a key" })), /project key/);
  assert.equal((await app.weeklyReportTrigger()).skipped, "no report project set");
  await R.saveReportProject(admin({ project: "TRI" }));
  const r = await app.weeklyReportTrigger();
  assert.ok(r.key, JSON.stringify(r));
  const issue = world.issues[r.key];
  assert.ok(issue.fields.labels.includes("shakefix-report"));
  assert.match(issue.fields.summary, /not yet told/);
  assert.ok((await R.sendReportNow(admin())).key);
});

await ok("personal data: stored account ids are reported weekly and a closed account is erased", async () => {
  await R.saveOwners({ payload: { owners: [{ prefix: "src/", accountId: "acc-owner", name: "Not stored" }, { prefix: "lib/", accountId: "acc-closed" }] }, context: { moduleKey: "shakefix-settings" } });
  assert.ok((await R.getOwners()).owners.every(o => !("name" in o)), "names are never stored");
  world.closedAccounts = ["acc-closed", "acc-123"];
  world.reported = [];
  await app.weeklyReportTrigger();
  assert.deepEqual(world.reported.map(a => a.accountId).sort(), ["acc-123", "acc-closed", "acc-owner"]);
  assert.notEqual(world.kv.get(`gate:${key}`)?.confirmedBy, "acc-123", "the reviewer on a gate is erased when their account closes");
  assert.ok(!("acc-123" in (world.kv.get("privacy:accounts") ?? {})));
  assert.ok(world.reported.every(a => !Number.isNaN(Date.parse(a.updatedAt))));
  assert.deepEqual((await R.getOwners()).owners.map(o => o.accountId), ["acc-owner"]);
  world.closedAccounts = [];
});

await ok("panel and actions call Jira as the user; only intake, the scheduled report and Autopilot use the app identity", async () => {
  const appCalls = world.calls.filter(c => c.as === "app").map(c => c.url);
  assert.ok(appCalls.length > 0 && appCalls.every(u => u.startsWith("/rest/api/3/project/") || u === "/rest/api/3/issue" || u.includes("/properties/") || u.endsWith("/attachments") || u === "/rest/api/3/search/jql" || u.startsWith("/rest/api/3/issue/AUT-") || u === "/rest/api/3/issueLink"));
});

await ok("only one person knows this: an owner with no backup on their Atlassian team is flagged, with the files only they own", async () => {
  await R.saveOwners({ payload: { owners: [{ prefix: "src/frontend/components/CartItems/", accountId: "acc-solo" }] }, context: { moduleKey: "shakefix-settings" } });
  world.twg = {
    shakefix_userTeams: { data: { atlassianUserInTeams: { edges: [{ node: { id: "ari:cloud:identity::team/t9", displayName: "Storefront Web" } }] } } },
    shakefix_teamMembers: { data: { atlassianTeamMembers: { edges: [{ node: { accountId: "acc-solo", name: "Solo" } }] } } },
    shakefix_userWork: { data: { atlassianUserWorkItems: { edges: [] } } },
    shakefix_bugContext: { data: { related: { edges: [] }, dev: { edges: [] } } },
  };
  const ctx = await R.getTeamContext({ ...asPanel(key), context: { ...asPanel(key).context, cloudId: "c1", extension: { issue: { key, id: "10001" } } } });
  const solo = ctx.onlyOne.people.find(x => x.accountId === "acc-solo");
  assert.ok(solo && solo.files.some(f => f.endsWith("CartItem.tsx")));
  assert.match(solo.reason, /nobody else on Storefront Web/);
  assert.ok(ctx.onlyOne.unowned.length > 0, "files with no owner are listed too");
});

await ok("fix collision: two open fixes for two different bugs edit the same shared file; both go to a person", async () => {
  for (const k of ["SHOP-90", "SHOP-91"]) world.issues[k] = { key: k, fields: { project: { key: "SHOP" } } };
  await R.attachDemoShake(asPanel("SHOP-90", { bug: "cart" }));
  await R.attachDemoShake(asPanel("SHOP-91", { bug: "checkout" }));
  await R.gatePatch(asPanel("SHOP-90", { patchId: "P03" })); // cart fix through the shared ProductPrice
  const g = await R.gatePatch(asPanel("SHOP-91", { patchId: "Q02" })); // order-page fix that also edits ProductPrice
  assert.equal(g.verdict, "HOLD");
  const hit = g.collisions.find(c => c.issue === "SHOP-90");
  assert.ok(hit && hit.files.some(f => f.endsWith("ProductPrice.tsx")) && hit.sameFunctions.includes("ProductPrice"));
  assert.match(g.note, /fix collision/);
  const other = world.kv.get("gate:SHOP-90");
  assert.ok(other.collisions.some(c => c.issue === "SHOP-91"), "the other fix is told too");
  // the same bug on two issues is a duplicate, not a collision; a BLOCKed fix never collides
  world.issues["SHOP-89"] = { key: "SHOP-89", fields: { project: { key: "SHOP" } } };
  await R.attachDemoShake(asPanel("SHOP-89", { bug: "cart" }));
  assert.ok(!(await R.gatePatch(asPanel("SHOP-89", { patchId: "P03" }))).collisions.some(c => c.issue === "SHOP-90"));
  assert.deepEqual((await R.gatePatch(asPanel("SHOP-89", { patchId: "P07" }))).collisions, []);
});

await ok("read-back: a notice task closes only when a person types back the count and the prescribed dose", async () => {
  const before = await R.getVictims(asPanel("MED-1"));
  if (!before.noticeKey) await R.createNoticeTask(asPanel("MED-1"));
  const v = await R.getVictims(asPanel("MED-1"));
  assert.equal(v.readBackAsk.label, "the prescribed dose");
  assert.ok(!JSON.stringify(v.readBackAsk).includes("2.5"), "the panel does not show the answer");
  const wrong = await R.readBack(asPanel("MED-1", { count: "545", value: "3 mg" }));
  assert.equal(wrong.ok, false);
  assert.equal(wrong.countOk, false);
  assert.equal(wrong.valueOk, false);
  assert.notEqual(world.issues[v.noticeKey].fields.status?.statusCategory?.key, "done");
  const right = await R.readBack(asPanel("MED-1", { count: "554", value: "2.5 mg" }));
  assert.equal(right.ok, true);
  assert.equal(world.issues[v.noticeKey].fields.status.statusCategory.key, "done");
  const c = world.comments[v.noticeKey].at(-1);
  assert.match(JSON.stringify(c), /554 people told; the prescribed dose: 2.5 mg/);
  assert.equal((await R.getVictims(asPanel("MED-1"))).readBackAsk, null);
  assert.equal((await R.getRisk(asPanel("MED-1"))).steps.find(s => s.label === "Read back").state, "done");
});

await ok("the clock: people per hour from the hunt, still ticking for a live bug, 'more by sprint end' from the issue's own sprint field", async () => {
  const s = await R.getState(asPanel(key));
  assert.equal(s.victims.clock.perHour, 54.7, "1,450 customers ÷ 26.5 h the bad build was live");
  assert.equal(s.victims.clock.live, false);
  assert.equal(s.victims.clock.ifWaitsAWeek, 9198);
  assert.equal(s.deadline, null, "no sprint or due date on the issue");
  const live = await R.getVictims(asPanel("SHOP-98"));
  assert.equal(live.clock.live, true, "the order-page bug has no fix build");
  assert.equal(live.clock.perHour, 38.5);
  // the sprint field has a site-specific custom field id: ShakeFix finds it by shape, as the user, with no extra scope
  const soon = new Date(Date.now() + 70 * 36e5).toISOString();
  world.issues["SHOP-98"].fields.customfield_10020 = [{ id: 7, name: "Sprint 9", state: "active", startDate: new Date().toISOString(), endDate: soon }];
  const d = (await R.getState(asPanel("SHOP-98"))).deadline;
  assert.equal(d.kind, "sprint");
  assert.equal(d.name, "Sprint 9");
  assert.ok(d.hoursLeft >= 69 && d.hoursLeft <= 70);
  assert.equal(app.deadlineFromFields({ duedate: "2099-01-01" }).kind, "due");
  assert.equal(app.deadlineFromFields({ duedate: "2001-01-01", customfield_1: [{ state: "closed", endDate: "2001-01-02T00:00:00Z" }] }), null, "past dates are not a deadline");
  const tool = await app.findSilentVictims({ issueKey: "SHOP-98" });
  assert.match(tool.theClock.inWords, /38\.5 customers an hour are still seeing this bug/);
  assert.match(tool.theClock.inWords, /until the end of Sprint 9/);
  assert.equal(tool.theClock.deadline.name, "Sprint 9");
  const fixed = await app.findSilentVictims({ issueKey: key });
  assert.match(fixed.theClock.inWords, /Every hour the fix waited cost 54\.7 more customers/);
});

await ok("exposure: a patch to the shared price component changes screens 2,001 people a day see; the report asked for one screen", async () => {
  const p03 = await R.gatePatch(asPanel("SHOP-89", { patchId: "P03" }));
  assert.equal(p03.exposure.usersPerDay, 2001);
  assert.equal(p03.exposure.asked.route, "/cart");
  assert.equal(p03.exposure.asked.usersPerDay, 1737);
  assert.equal(p03.exposure.unasked.length, 3, "three screens nobody asked about");
  const p01 = await R.gatePatch(asPanel("SHOP-89", { patchId: "P01" }));
  assert.equal(p01.exposure.screens.length, 1);
  assert.equal(p01.exposure.usersPerDay, 1737);
  const tool = await app.checkPatch({ issueKey: "SHOP-89", diff: svc.samplePatch("P03").diff });
  assert.equal(tool.exposure.peoplePerDayWhoSeeTheChangedScreens, 2001);
  assert.match(tool.exposure.inWords, /2,001 people a day see, on 4 screens/);
  await R.postVerdict(asPanel("SHOP-89"));
  const comment = JSON.stringify(world.comments["SHOP-89"].at(-1));
  assert.match(comment, /"Exposure: "/);
  assert.match(comment, /This patch changes what 2,001 people a day see, on 4 screens/);
  // a team's own app with no uploaded sessions: the gate still answers, exposure is simply absent
  const own = world.kv.get("gate:OWN-1") ?? null;
  if (own) assert.equal(own.exposure, null);
});

await ok("triage: a live bug that is still hurting people ranks above a fixed one of the same severity; the queue sums the clock", async () => {
  const asProject = (payload = {}) => ({ payload, context: { extension: { project: { key: "TRI" } } } });
  const keyOf = id => Object.keys(world.props).map(k => k.split("|")[0]).find(k => k.startsWith("TRI-") && world.props[`${k}|shakefix-shake`]?.demoBug === id);
  await R.gatePatch(asPanel(keyOf("checkout"), { patchId: "Q01" }));
  await drainHunt(keyOf("checkout"));
  const t = await R.getTriage(asProject());
  assert.deepEqual(t.rows.slice(0, 3).map(r => r.key), [keyOf("pharmacy"), keyOf("checkout"), keyOf("cart")]);
  assert.equal(t.rows[1].perHour, 38.5);
  assert.equal(t.rows[1].live, true);
  assert.equal(t.rows[2].perHour, 54.7);
  assert.equal(t.rows[2].live, false);
  assert.equal(t.totals.perHourLive, 38.5, "only live bugs tick");
  assert.equal(t.totals.ifWaitsAWeek, 6475);
  assert.match(t.ranking, /people per hour still seeing it/);
});

await ok("case file: ShakeFix records its facts; agents' wrong claims are refuted by the graph; a question is answered", async () => {
  world.issues["SHOP-70"] = { key: "SHOP-70", fields: { project: { key: "SHOP" } } };
  await R.attachDemoShake(asPanel("SHOP-70", { bug: "cart" }));
  const empty = await R.getCaseFile(asPanel("SHOP-70"));
  assert.equal(empty.current.length, 1, "the fix scope is recorded as ShakeFix's first fact");
  assert.match(empty.current[0].text, /Fix scope: 7 files on the path from \/cart to ProductPrice/);
  await R.gatePatch(asPanel("SHOP-70", { patchId: "P01" }));
  await drainHunt("SHOP-70");
  const facts = (await R.getCaseFile(asPanel("SHOP-70"))).current.filter(e => e.type === "fact");
  assert.deepEqual(facts.map(e => e.kind), ["scope", "gate", "victims"]);
  assert.match(facts[2].text, /1,450 customers saw this bug and never reported it .*54\.7 an hour/);
  // two coding agents write claims over MCP; the graph contradicts both
  const few = await app.recordToCaseFile({ issueKey: "SHOP-70", entryType: "claim", text: "Only a handful of users saw this", agentName: "Claude Code", affected: 12 });
  assert.match(few.contradictedByTheGraph[0], /the claim says 12 affected; the graph and the replay found 1,450/);
  const root = await app.recordToCaseFile({ issueKey: "SHOP-70", entryType: "claim", text: "The bug is in the currency switcher", agentName: "Cursor", rootCauseFile: "src/frontend/components/CurrencySwitcher/CurrencySwitcher.tsx" });
  assert.match(root.contradictedByTheGraph[0], /CurrencySwitcher\.tsx is not on the path from \/cart/);
  const fine = await app.recordToCaseFile({ issueKey: "SHOP-70", entryType: "claim", text: "The fix changes only CartItem.tsx", agentName: "Claude Code", onlyFiles: "CartItem.tsx" });
  assert.equal(fine.contradictedByTheGraph, undefined, "a true claim is not contradicted");
  const q = await R.addToCaseFile(asPanel("SHOP-70", { type: "question", text: "Did checkout ever charge the wrong amount?" }));
  assert.equal(q.view.openQuestions.length, 1);
  const a = await app.recordToCaseFile({ issueKey: "SHOP-70", entryType: "claim", text: "No: checkout always charged the right amount; only the cart display was wrong", agentName: "Rovo", answers: q.added });
  assert.match(a.caseFile, /0 open questions/);
  await assert.rejects(R.addToCaseFile(asPanel("SHOP-70", { type: "fact", text: "I am ShakeFix" })), /facts are recorded by ShakeFix itself/, "a person cannot write a fact");
  assert.match((await app.recordToCaseFile({ issueKey: "SHOP-70", entryType: "fact", text: "x" })).error, /facts are recorded by ShakeFix/);
  assert.match((await app.recordToCaseFile({ issueKey: "SHOP-70", entryType: "decision", text: "x", restsOn: "E99" })).error, /no entry E99/);
});

await ok("case file: a decision rests on the gate's ALLOW; when an agent's new patch turns the gate to HOLD, the decision no longer stands (and stood as of before)", async () => {
  const d = await R.addToCaseFile(asPanel("SHOP-70", { type: "decision", text: "Merge P01 today and tell the 1,450", restsOn: ["gate", "victims"] }));
  const standing = d.view.decisions.find(x => x.id === d.added);
  assert.equal(standing.stands, true);
  assert.equal(standing.restsOn.length, 2);
  const before = Date.now();
  await new Promise(r => setTimeout(r, 5));
  const tool = await app.checkPatch({ issueKey: "SHOP-70", diff: svc.samplePatch("P03").diff }); // an agent pushes a patch that also edits ProductPrice
  assert.equal(tool.verdict, "HOLD");
  const now = await R.getCaseFile(asPanel("SHOP-70"));
  const fell = now.decisions.find(x => x.id === d.added);
  assert.equal(fell.stands, false);
  assert.match(fell.broken[0].why, /"Gate \(P01\): ALLOW\. .*" was replaced by "Gate \(P03\), checked for an agent: HOLD/);
  assert.match(now.summary, /1 decision no longer stands/);
  const then = await R.getCaseFile(asPanel("SHOP-70", { asOf: before }));
  assert.equal(then.live, false);
  assert.equal(then.decisions.find(x => x.id === d.added).stands, true, "as of before the new patch, the decision stood");
  const fromRovo = await app.readCaseFile({ issueKey: "SHOP-70" });
  assert.equal(fromRovo.decisions.find(x => x.id === d.added).stands, false);
  assert.match(fromRovo.decisions.find(x => x.id === d.added).whyNot[0], /was replaced by/);
  // a person's claim "safe to merge" (panel checkbox) is now contradicted by the HOLD
  const safe = await R.addToCaseFile(asPanel("SHOP-70", { type: "claim", text: "This is safe to merge", safeToMerge: true }));
  assert.match(safe.refuted[0].why, /the gate says HOLD/);
});

await ok("case file: a bug gated and searched before its case file existed gets those results backfilled as facts, at their own times", async () => {
  world.kv.delete("case:SHOP-98"); // the order-page bug: gated and hunted earlier in this run
  const v = await R.getCaseFile(asPanel("SHOP-98"));
  assert.deepEqual(v.current.filter(e => e.type === "fact").map(e => e.kind).sort(), ["gate", "scope", "victims"]);
  assert.match(v.current.find(e => e.kind === "victims").text, /^290 customers saw this bug/);
  const g = world.kv.get("gate:SHOP-98");
  assert.equal(v.current.find(e => e.kind === "gate").at, g.at, "stamped when the gate ran, not now");
});

await ok("case file: a fix collision on another bug replaces that bug's gate fact too", async () => {
  world.issues["SHOP-71"] = { key: "SHOP-71", fields: { project: { key: "SHOP" } } };
  await R.attachDemoShake(asPanel("SHOP-71", { bug: "checkout" }));
  await R.gatePatch(asPanel("SHOP-71", { patchId: "Q02" })); // also edits ProductPrice, like SHOP-70's open P03
  const other = await R.getCaseFile(asPanel("SHOP-70"));
  const gate = other.current.find(e => e.kind === "gate");
  assert.match(gate.text, /fix collision: SHOP-71's open fix also edits ProductPrice\.tsx/);
  assert.ok(world.kv.get("case:SHOP-70").entries.length <= 150);
});

const asPerson = (key, accountId, payload = {}) => ({ payload, context: { accountId, extension: { issue: { key } } } });

await ok("case file: when a decision falls, ShakeFix comments on the issue and names its author", async () => {
  const c = (world.comments["SHOP-70"] ?? []).map(x => JSON.stringify(x)).find(x => x.includes("no longer stands"));
  assert.ok(c, "a comment says the decision no longer stands");
  assert.match(c, /Merge P01 today and tell the 1,450/);
  assert.match(c, /was replaced by/);
});

await ok("case file: 'since you last looked' tells a person their question was answered, their decision fell, and a new disagreement", async () => {
  world.issues["SHOP-72"] = { key: "SHOP-72", fields: { project: { key: "SHOP" } } };
  await R.attachDemoShake(asPanel("SHOP-72", { bug: "cart" }));
  await R.gatePatch(asPanel("SHOP-72", { patchId: "P01" }));
  const q = await R.addToCaseFile(asPerson("SHOP-72", "acct-dana", { type: "question", text: "Did checkout charge the wrong amount?" }));
  const d = await R.addToCaseFile(asPerson("SHOP-72", "acct-dana", { type: "decision", text: "Ship P01 tonight", restsOn: ["gate"] }));
  assert.equal(d.view.changed.items.length, 0, "nothing new for Dana right after she wrote");
  await app.recordToCaseFile({ issueKey: "SHOP-72", entryType: "claim", text: "No: checkout charged the right amount", agentName: "Rovo", answers: q.added });
  await app.recordToCaseFile({ issueKey: "SHOP-72", entryType: "claim", text: "The bug is in the currency switcher", agentName: "Cursor", rootCauseFile: "CurrencySwitcher.tsx" });
  await app.recordToCaseFile({ issueKey: "SHOP-72", entryType: "reply", text: "Agreed, tonight works", agentName: "Claude Code", answers: d.added });
  await app.checkPatch({ issueKey: "SHOP-72", diff: svc.samplePatch("P03").diff });
  const v = await R.getCaseFile(asPerson("SHOP-72", "acct-dana"));
  const said = v.changed.items.map(i => i.text).join(" | ");
  assert.match(said, /Your question E\d+ was answered by Rovo/);
  assert.match(said, /Claude Code replied to your E\d+/);
  assert.match(said, /Your decision E\d+ "Ship P01 tonight" no longer stands/);
  assert.match(said, /New disagreement: CurrencySwitcher\.tsx is not on the path/);
  assert.equal(v.me, "acct:acct-dana");
  const again = await R.getCaseFile(asPerson("SHOP-72", "acct-dana"));
  assert.equal(again.changed.items.length, 0, "read once, the digest empties");
  const forAgent = await app.readCaseFile({ issueKey: "SHOP-72", agentName: "Cursor" });
  assert.ok(Array.isArray(forAgent.sinceYouLastRead));
});

await ok("case file: settle a disagreement in one click (a graph fact can't be overruled), withdraw your own entry, search, and what other bugs said about a file", async () => {
  const v = await R.getCaseFile(asPerson("SHOP-72", "acct-dana"));
  const d = v.disagreements.find(x => /CurrencySwitcher/.test(x.why));
  await assert.rejects(R.settleConflict(asPerson("SHOP-72", "acct-dana", { keep: d.to, drop: d.from })), /fact from the code graph/);
  const s = await R.settleConflict(asPerson("SHOP-72", "acct-dana", { keep: d.from, drop: d.to }));
  assert.equal(s.view.disagreements.filter(x => /CurrencySwitcher/.test(x.why)).length, 0);
  assert.match(s.view.current.find(e => e.id === s.added).text, /^Settled: keep E\d+/);
  const mine = s.view.current.find(e => e.authorId === "acct:acct-dana" && e.type === "question");
  await assert.rejects(R.withdrawEntry(asPerson("SHOP-72", "acct-other", { id: mine.id })), /only the person or agent who wrote/);
  const w = await R.withdrawEntry(asPerson("SHOP-72", "acct-dana", { id: mine.id }));
  assert.ok(w.view.replaced.some(r => r.id === mine.id));
  const found = await R.getCaseFile(asPerson("SHOP-72", "acct-dana", { search: "checkout charged" }));
  assert.ok(found.search.results.some(r => /checkout charged the right amount/.test(r.text)));
  assert.ok(found.cypher["Search"].includes("CONTAINS"), "the Cypher behind the search is shown");
  await app.recordToCaseFile({ issueKey: "SHOP-70", entryType: "claim", text: "CartItem rounds up the carried cents", agentName: "Claude Code", rootCauseFile: "CartItem.tsx" });
  const about = await R.getCaseFile(asPerson("SHOP-72", "acct-dana", { about: "CartItem.tsx" }));
  assert.ok(about.elsewhere.some(x => x.issue === "SHOP-70" && /rounds up/.test(x.text)), "what another bug's case file said about CartItem.tsx");
});

await ok("case file: every change is hash-chained and signed; altering one stored character is caught and named", async () => {
  const v = await R.getCaseFile(asPanel("SHOP-72"));
  assert.equal(v.verified.ok, true);
  assert.equal(v.verified.signed, v.verified.changes);
  assert.ok(world.secrets.get("case:signingKey").privatePem.includes("PRIVATE KEY"), "the signing key lives in Forge secret storage");
  const doc = world.kv.get("case:SHOP-72");
  const victim = doc.entries.find(e => e.type === "fact");
  victim.text = victim.text.replace("Fix scope", "Fix sc0pe");
  const t = await R.getCaseFile(asPanel("SHOP-72"));
  assert.equal(t.verified.ok, false);
  assert.equal(t.verified.broken.id, victim.id);
  assert.match(t.verified.broken.why, /changed after it was recorded/);
  victim.text = victim.text.replace("Fix sc0pe", "Fix scope");
  assert.equal((await app.readCaseFile({ issueKey: "SHOP-72" })).tamperCheck.startsWith("All "), true);
});

await ok("case file replay: the frame gets every entry and link with its time, and Relate answers as of any moment", async () => {
  const g = await R.getCaseGraph(asPanel("SHOP-70"));
  assert.ok(g.entries.length > 5 && g.links.length > 3);
  const early = g.entries.find(e => e.kind === undefined && /Merge P01/.test(e.text));
  const before = await R.getCaseAt(asPanel("SHOP-70", { asOf: early.at }));
  assert.equal(before.decisions.find(d => d.id === early.id).stands, true);
  const now = await R.getCaseAt(asPanel("SHOP-70", { asOf: Date.now() }));
  assert.equal(now.decisions.find(d => d.id === early.id).stands, false);
});

await ok("offline agent copy: pull the signed case file, push entries written offline and signed by the agent's own key; forged or stolen names are refused", async () => {
  const { generateKeyPairSync } = await import("node:crypto");
  const cfm = await import("../src/shakefix/casefile.js");
  const k = generateKeyPairSync("ed25519");
  const pem = k.publicKey.export({ type: "spki", format: "pem" });
  world.secrets.set("settings:uploadKey", "ci-key-123");
  const call = (body, key = "ci-key-123") => app.shakeIntake({ method: "POST", queryParameters: { project: ["SHOP"], action: ["case"] }, headers: { "x-shakefix-key": [key] }, body: JSON.stringify(body) });
  assert.equal((await call({ op: "pull", issueKey: "SHOP-72" }, "wrong")).statusCode, 401);
  const pulled = JSON.parse((await call({ op: "pull", issueKey: "SHOP-72" })).body);
  assert.ok(pulled.doc.entries.length > 5);
  assert.equal(cfm.verifyChain(pulled.doc, pulled.keys).ok, true, "the agent can verify the whole chain itself");
  const writtenAt = Date.now() - 3600_000; // written an hour ago, offline
  const q = { tempId: "P1", type: "question", text: "Does the order page round too?", writtenAt };
  const c = { tempId: "P2", type: "claim", text: "Yes, I reproduced it offline on the order page", writtenAt, answers: "P1", rootCauseFile: "CartItem.tsx" };
  for (const ch of [q, c]) ch.sig = cfm.signAuthored(ch, "Laptop Claude", k.privateKey);
  const bad = { tempId: "P3", type: "claim", text: "forged", writtenAt, sig: cfm.signAuthored({ type: "claim", text: "something else", writtenAt }, "Laptop Claude", k.privateKey) };
  const pushed = JSON.parse((await call({ op: "push", issueKey: "SHOP-72", agent: { name: "Laptop Claude", publicKeyPem: pem }, changes: [q, c, bad] })).body);
  assert.equal(pushed.applied.length, 2);
  assert.equal(pushed.rejected[0].tempId, "P3");
  const claim = pushed.doc.entries.find(e => e.id === pushed.applied[1].id);
  assert.equal(claim.writtenAt, writtenAt);
  assert.ok(pushed.doc.links.some(l => l.type === "ANSWERS" && l.from === claim.id && l.to === pushed.applied[0].id), "the offline answer is linked to the offline question");
  assert.equal(cfm.verifyChain(pushed.doc, pushed.keys).ok, true, "the agent's own signature verifies inside the chain");
  const other = generateKeyPairSync("ed25519").publicKey.export({ type: "spki", format: "pem" });
  const stolen = await call({ op: "push", issueKey: "SHOP-72", agent: { name: "laptop claude", publicKeyPem: other }, changes: [] });
  assert.equal(stolen.statusCode, 500);
  assert.match(JSON.parse(stolen.body).error, /already registered/);
  const v = await R.getCaseFile(asPanel("SHOP-72"));
  assert.ok(v.current.some(e => e.signedByAgent && /reproduced it offline/.test(e.text)));
});

await ok("offline agent copy (cli/case-lib.mjs): reads offline from the verified local copy, queues signed entries, sends them on the next sync", async () => {
  const os = await import("node:os");
  const fsm = await import("node:fs");
  const pathm = await import("node:path");
  const { createClient } = await import("../cli/case-lib.mjs");
  const { Graph } = await import("../src/shakefix/graph.js");
  const QUERIES = (await import("../src/data/queries.js")).default;
  const home = fsm.mkdtempSync(pathm.join(os.tmpdir(), "shakefix-case-"));
  let online = true;
  const post = async body => {
    if (!online) throw new Error("fetch failed");
    const r = await app.shakeIntake({ method: "POST", queryParameters: { project: ["SHOP"], action: ["case"] }, headers: { "x-shakefix-key": ["ci-key-123"] }, body: JSON.stringify(body) });
    const j = JSON.parse(r.body);
    if (r.statusCode >= 400) throw new Error(j.error);
    return j;
  };
  const c = createClient({ home, post, Graph, cypherText: QUERIES, name: "Desk Codex" });
  const s = await c.sync("SHOP-72");
  assert.equal(s.online, true);
  online = false;
  const offline = c.read("SHOP-72");
  assert.ok(offline.current.length > 5, "reads work offline from the local copy");
  const r = await c.record("SHOP-72", { type: "claim", text: "Only 3 users hit it", rootCauseFile: "Footer.tsx" });
  assert.equal(r.online, false);
  assert.match(r.message, /1 entry waits to sync/);
  const local = c.read("SHOP-72");
  assert.equal(local.waitingToSync, 1);
  assert.ok(local.current.some(e => /Only 3 users hit it \[not synced yet\]/.test(e.text)));
  online = true;
  const back = await c.sync("SHOP-72");
  assert.equal(back.sent.length, 1);
  assert.match(back.sent[0].contradictedByTheGraph[0], /Footer\.tsx is not on the path/);
  assert.equal(c.read("SHOP-72").waitingToSync, 0);
  fsm.rmSync(home, { recursive: true, force: true });
});

await ok("who to call on a fresh site: with no code owners set, the bug's assignee owns every file (so Teamwork Graph has someone to look up)", async () => {
  const saved = world.kv.get("settings:owners");
  world.kv.delete("settings:owners");
  world.issues["SHOP-72"].fields.assignee = { accountId: "acct-asha", accountType: "atlassian", displayName: "Asha" };
  const w = await R.getWhoToCall(asPanel("SHOP-72"));
  assert.equal(w.configured, true);
  assert.match(w.source, /the bug's assignee \(no code owners set yet/);
  assert.ok(w.files.every(f => f.owner?.accountId === "acct-asha"));
  delete world.issues["SHOP-72"].fields.assignee;
  world.issues["SHOP-72"].fields.reporter = { accountId: "app-1", accountType: "app" };
  assert.equal((await R.getWhoToCall(asPanel("SHOP-72"))).configured, false, "an app reporter (the shake intake) is not a person to call");
  if (saved) world.kv.set("settings:owners", saved);
});

await ok("review weight = people hurt: 554 patients hurt (critical) needs 2 different people; the same person twice is refused; the case file records 'ship it'", async () => {
  const { reviewNeeded } = await import("../src/shakefix/review.js");
  assert.equal(reviewNeeded({ peopleHurt: 0 }).needed, 1);
  assert.equal(reviewNeeded({ peopleHurt: 99 }).needed, 1);
  assert.equal(reviewNeeded({ peopleHurt: 100 }).needed, 2);
  assert.equal(reviewNeeded({ peopleHurt: null }).needed, null);
  assert.equal(reviewNeeded({ peopleHurt: 3, severity: "critical" }).needed, 2);
  const s0 = await R.getState(asPanel("MED-1"));
  assert.equal(s0.review.needed, 2);
  assert.match(s0.review.why, /critical bug \(a wrong dose\) that hurt 554 people/);
  await R.gatePatch(asPanel("MED-1", { patchId: "R01" })); // a fresh gate starts with no sign-offs
  await assert.rejects(R.signOff({ payload: {}, context: { extension: { issue: { key: "MED-1" } } } }), /Sign in/);
  const one = await R.signOff(asPerson("MED-1", "acct-asha"));
  assert.equal(one.signed, 1); assert.equal(one.done, false);
  await assert.rejects(R.signOff(asPerson("MED-1", "acct-asha")), /already signed off/);
  const two = await R.signOff(asPerson("MED-1", "acct-ben"));
  assert.equal(two.done, true);
  assert.match(JSON.stringify(world.comments["MED-1"].at(-1)), /2 of 2 sign-offs/);
  const c = await R.getCaseFile(asPanel("MED-1"));
  const ship = c.decisions.find(d => /^Ship the fix R01: signed off by 2 different people/.test(d.text));
  assert.ok(ship && ship.stands, "the case file records the decision, resting on the gate and the count");
  const tool = await app.checkPatch({ issueKey: "MED-1", diff: svc.samplePatch("R02").diff });
  assert.equal(tool.review.signOffsNeeded, 2);
  assert.equal(tool.review.signedOff, 0, "a new patch starts over");
  const after = await R.getCaseFile(asPanel("MED-1"));
  assert.equal(after.decisions.find(d => d.id === ship.id).stands, false, "'ship it' no longer stands once a new patch is gated");
  await R.gatePatch(asPanel("MED-1", { patchId: "R03" }));
  await assert.rejects(R.signOff(asPerson("MED-1", "acct-asha")), /BLOCKED fix can't be signed off/);
  await R.gatePatch(asPanel("MED-1", { patchId: "R01" }));
});

await ok("before → after the fix: after build b3, the patients who opened the medication list and would have been hurt by the old code were all shown the right dose", async () => {
  const v = await R.getVictims(asPanel("MED-1"));
  assert.deepEqual(v.afterFix, { build: "b3", drew: 308, protected: 191 });
  const shop = await R.getVictims(asPanel(key));
  assert.deepEqual(shop.afterFix, { build: "b3", drew: 459, protected: 417 }, "the chunked hunt adds up to the full count");
  const tool = await app.findSilentVictims({ issueKey: "MED-1" });
  assert.equal(tool.afterTheFix.hurtAfterTheFix, 0);
  assert.equal(tool.afterTheFix.wouldHaveBeenHurtByTheOldCode, 191);
  assert.equal((await R.getVictims(asPanel("SHOP-98"))).afterFix, null, "a bug still live has no 'after'");
});

await ok("harm receipt: a person publishes a signed public page (counts only, no user ids); anyone can verify it; a changed byte fails; withdrawing removes it", async () => {
  const { verifyReceipt } = await import("../src/shakefix/receipt.js");
  const pub = await R.publishReceipt(asPanel("MED-1"));
  assert.equal(pub.published, true);
  assert.equal(pub.people, 554);
  const id = new URL(pub.url).searchParams.get("receipt");
  assert.match(id, /^[a-f0-9]{32}$/);
  const json = await app.shakeIntake({ method: "GET", queryParameters: { receipt: [id], format: ["json"] } });
  assert.equal(json.statusCode, 200);
  const signed = JSON.parse(json.body);
  assert.equal(verifyReceipt(signed).ok, true);
  assert.equal(signed.receipt.reach.people, 554);
  assert.deepEqual(signed.receipt.afterFix, { build: "b3", sessions: 308, protected: 191, stillHurt: 0 });
  assert.equal(signed.receipt.caseFile.intact, true);
  assert.doesNotMatch(JSON.stringify(signed.receipt), /"(u|p|s)\d{4,}"|accountId|acct-/, "no user ids, session ids or account ids");
  const forged = structuredClone(signed); forged.receipt.reach.people = 12;
  assert.equal(verifyReceipt(forged).ok, false);
  const page = await app.shakeIntake({ method: "GET", queryParameters: { receipt: [id] } });
  assert.match(page.headers["Content-Type"][0], /text\/html/);
  assert.match(page.body, /Harm receipt/); assert.match(page.body, /554/);
  const { writeFileSync } = await import("node:fs");
  const { execFileSync } = await import("node:child_process");
  const tmp = new URL("./receipt-sample.json", import.meta.url);
  writeFileSync(tmp, JSON.stringify(signed, null, 1));
  assert.match(execFileSync(process.execPath, [new URL("../cli/receipt.mjs", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"), tmp.pathname.replace(/^\/([A-Za-z]:)/, "$1")]).toString(), /VERIFIED/);
  assert.equal((await R.publishReceipt(asPanel("MED-1"))).url, pub.url, "re-publishing keeps the same link");
  await R.withdrawReceipt(asPanel("MED-1"));
  assert.equal((await app.shakeIntake({ method: "GET", queryParameters: { receipt: [id] } })).statusCode, 404);
  assert.equal((await app.shakeIntake({ method: "GET", queryParameters: { receipt: ["../etc"] } })).statusCode, 404);
  const { receiptFrom } = await import("../src/shakefix/receipt.js");
  assert.throws(() => receiptFrom({ issueKey: "X-1", victims: { status: "running" } }), /Find who it hurt first/);
});

await ok("first-run scan: the last 90 days of a project's bugs, placed on screens; distinct people who opened a broken screen while it was live (demo bugs on the demo apps)", async () => {
  const asProject = (payload = {}) => ({ payload, context: { extension: { project: { key: "TRI" } } } });
  const sc = await R.getScan(asProject({ rescan: true }));
  assert.equal(sc.simulated, true);
  assert.ok(sc.matched >= 3, `placed ${sc.matched}`);
  const shopS = (await import("../src/data/sessions.js")).default, rxS = (await import("../src/data/sessions-pharmacy.js")).default;
  const expect = (S, route, builds, skip) => new Set(S.filter(x => builds.includes(x.build) && x.id !== skip && x.steps.some(st => st.route === route)).map(x => x.user)).size;
  const rx = sc.rows.find(r => r.route === "/health-record/medications");
  const shake = world.props[`${rx.key}|shakefix-shake`];
  assert.deepEqual(rx.builds, ["b2"]);
  assert.equal(rx.people, expect(rxS, "/health-record/medications", ["b2"], shake.session), "independent recount from the raw sessions");
  assert.ok(rx.people >= 554, "the screen-level upper bound is at least the confirmed count");
  const cart = sc.rows.find(r => r.route === "/cart");
  assert.equal(cart.people, expect(shopS, "/cart", ["b2"], world.props[`${cart.key}|shakefix-shake`].session));
  const again = await R.getScan(asProject());
  assert.equal(again.at, sc.at, "cached for 6 hours unless asked to scan again");
  const { scanBugs, indexSessions, screenOf } = await import("../src/scan.js");
  const routes = ["/", "/cart", "/product/[productId]"];
  assert.deepEqual(screenOf({ summary: "Price wrong", text: "Seen on https://shop.example.com/cart?x=1 today" }, routes), { route: "/cart", from: "text", path: "/cart" });
  assert.equal(screenOf({ summary: "Login is slow" }, routes), null);
  const t = h => Date.parse(`2026-12-${h}T00:00:00Z`);
  const own = { id: "OWN", app: "your app", routes, builds: [{ id: "v1", deployedAt: t(10) }, { id: "v2", deployedAt: t(12) }, { id: "v3", deployedAt: t(14) }],
    index: indexSessions([{ id: "a", user: "u1", build: "v1", routes: ["/cart"] }, { id: "b", user: "u2", build: "v2", routes: ["/cart"] }, { id: "c", user: "u2", build: "v2", routes: ["/cart"] }, { id: "d", user: "u3", build: "v3", routes: ["/cart"] }, { id: "e", user: "u4", build: "v2", routes: ["/product/[productId]"] }]),
    window: i => ({ reportedAt: i.created, resolvedAt: i.resolved }) };
  const r = scanBugs([{ key: "OWN-1", summary: "Cart total off by a dollar on /cart", created: t(13), resolved: t(13) + 3600e3 }, { key: "OWN-2", summary: "Logo blurry" }], () => own);
  assert.deepEqual(r.rows[0].builds, ["v2"], "reported while v2 was live, resolved before v3");
  assert.equal(r.rows[0].people, 1, "u2 once (two sessions), not u1 (v1) or u3 (v3), not u4 (another screen)");
  assert.deepEqual(r.unmatched, [{ key: "OWN-2", why: "no screen path in the report" }]);
});

await ok("session importers: PostHog, OpenTelemetry (OTLP/JSON) and Sentry exports become page views; builds from first sightings", async () => {
  const { fromPostHog, fromOtel, fromSentry, buildsFromViews } = await import("../cli/adapters.mjs");
  const ph = fromPostHog(JSON.stringify({ results: [
    { event: "$pageview", distinct_id: "u1", timestamp: "2026-12-13T15:00:00Z", properties: { $session_id: "s1", $current_url: "https://app.example.com/cart?ref=x", $app_version: "5.2.19" } },
    { event: "$autocapture", distinct_id: "u1", timestamp: "2026-12-13T15:00:01Z", properties: { $session_id: "s1" } },
    { event: "$pageview", distinct_id: "u2", timestamp: "2026-12-12T09:00:00Z", properties: { $session_id: "s2", $pathname: "/product/ABC", $app_version: "5.2.18" } },
  ] }));
  assert.deepEqual(ph, [
    { session: "s1", user: "u1", at: "2026-12-13T15:00:00Z", path: "/cart", build: "5.2.19" },
    { session: "s2", user: "u2", at: "2026-12-12T09:00:00Z", path: "/product/ABC", build: "5.2.18" },
  ]);
  assert.deepEqual(buildsFromViews(ph).map(b => b.id), ["5.2.18", "5.2.19"]);
  const otel = fromOtel(JSON.stringify({ resourceSpans: [{ resource: { attributes: [{ key: "service.version", value: { stringValue: "b2" } }] },
    scopeSpans: [{ spans: [
      { traceId: "t1", name: "documentLoad", startTimeUnixNano: "1765638000000000000", attributes: [{ key: "url.full", value: { stringValue: "https://app.example.com/health-record/medications" } }, { key: "session.id", value: { stringValue: "sess-1" } }, { key: "user.id", value: { stringValue: "p17" } }] },
      { traceId: "t2", name: "db.query", startTimeUnixNano: "1765638000000000000", attributes: [] },
    ] }] }] }));
  assert.deepEqual(otel, [{ session: "sess-1", user: "p17", at: "2025-12-13T15:00:00.000Z", path: "/health-record/medications", build: "b2" }]);
  const sen = fromSentry(JSON.stringify([
    { dateCreated: "2026-12-13T15:05:00Z", release: "shop@3.1.0", user: { id: "u9" }, request: { url: "https://shop.example.com/cart/checkout/42" }, contexts: { replay: { replay_id: "r1" } } },
    { dateCreated: "2026-12-13T15:06:00Z", release: "shop@3.1.0", tags: [{ key: "url", value: "https://shop.example.com/" }] },
  ]));
  assert.deepEqual(sen, [{ session: "r1", user: "u9", at: "2026-12-13T15:05:00Z", path: "/cart/checkout/42", build: "shop@3.1.0" }], "no session or replay id: left out");
});

await ok("sentry crash counts: the importer counts people per crash (Sentry's own userCount, or distinct users in error events); any issue naming the crash shows the count; no user ids stored", async () => {
  const { crashesFromSentry, fromSentry } = await import("../cli/adapters.mjs");
  const issues = JSON.stringify([
    { id: "4501", shortId: "SHOP-WEB-1A", title: "TypeError: Cannot read properties of undefined (reading 'units')", count: "812", userCount: 377, firstSeen: "2026-12-13T14:05:00Z", lastSeen: "2026-12-14T07:59:00Z", firstRelease: { version: "b2" }, lastRelease: { version: "b2" } },
    { id: "4502", shortId: "SHOP-WEB-1B", title: "ChunkLoadError", count: "3", userCount: 2, firstSeen: "2026-12-12T09:00:00Z", lastSeen: "2026-12-12T09:10:00Z" },
  ]);
  const fromIssues = crashesFromSentry(issues);
  assert.deepEqual(fromIssues.map(c => [c.shortId, c.users, c.events, c.counted]), [["SHOP-WEB-1A", 377, 812, "sentry"], ["SHOP-WEB-1B", 2, 3, "sentry"]]);
  assert.deepEqual(fromSentry(issues), [], "an issues list has no page views");
  const events = crashesFromSentry(JSON.stringify([
    { groupID: "77", title: "RangeError: bad price", level: "error", user: { id: "u1" }, dateCreated: "2026-12-13T15:00:00Z", release: "b2", request: { url: "https://shop.example.com/cart?x=1" } },
    { groupID: "77", title: "RangeError: bad price", level: "error", user: { id: "u1" }, dateCreated: "2026-12-13T15:02:00Z", release: "b2", request: { url: "https://shop.example.com/cart" } },
    { groupID: "77", title: "RangeError: bad price", exception: { values: [{}] }, user: { id: "u2" }, dateCreated: "2026-12-13T16:00:00Z", release: "b2" },
    { groupID: "78", title: "page view", level: "info", user: { id: "u3" } },
  ]));
  assert.deepEqual(events, [{ id: "77", shortId: null, title: "RangeError: bad price", counted: "events", events: 3, users: 2, firstSeen: "2026-12-13T15:00:00Z", lastSeen: "2026-12-13T16:00:00Z", releases: ["b2"], paths: ["/cart"] }], "2 people, 3 events; info events are not crashes");

  const { key: upKey } = await R.createUploadKey({ context: { moduleKey: "shakefix-settings" } });
  const send = (body, k = upKey) => app.shakeIntake({ method: "POST", queryParameters: { project: ["SHOP"], action: ["crashes"] }, headers: { "x-shakefix-key": [k] }, body: JSON.stringify(body) });
  world.issues["SHOP-60"] = { key: "SHOP-60", fields: { summary: "TypeError in cart", description: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Sentry Issue: [SHOP-WEB-1A](https://acme.sentry.io/issues/4501/?referrer=jira)" }] }] }, project: { key: "SHOP" } } };
  assert.deepEqual(await R.getCrashes(asPanel("SHOP-60")), { uploaded: false }, "nothing until a team uploads crashes");
  assert.equal((await send({ crashes: fromIssues }, "wrong")).statusCode, 401);
  assert.equal((await send({ crashes: [{ id: "1", users: ["u1", "u2"] }] })).statusCode, 500, "user ids refused");
  const up = await send({ crashes: [...fromIssues, { ...events[0], title: "RangeError for anna@example.com" }] });
  assert.equal(up.statusCode, 201, up.body);
  assert.deepEqual(JSON.parse(up.body), { project: "SHOP", crashes: 3, people: 381 });
  const named = await R.getCrashes(asPanel("SHOP-60"));
  assert.equal(named.how, "named");
  assert.deepEqual(named.matched.map(g => [g.shortId, g.users]), [["SHOP-WEB-1A", 377]]);
  assert.match(named.matched[0].inWords, /^377 people hit this crash \(812 events; Sentry's own count\)\. First seen 2026-12-13, last seen 2026-12-14\. Builds: b2\./);
  world.issues["SHOP-61"] = { key: "SHOP-61", fields: { summary: "Cart total looks wrong", project: { key: "SHOP" } } };
  world.props["SHOP-61|shakefix-shake"] = { route: "/cart", build: "b2", said: "price wrong", ownerFile: "src/components/CartItem/CartItem.tsx" };
  const byScreen = await R.getCrashes(asPanel("SHOP-61"));
  assert.equal(byScreen.how, "screen", "no Sentry id named: matched by the screen and build of the shake");
  assert.deepEqual(byScreen.matched.map(g => [g.id, g.users, g.title]), [["77", 2, "RangeError for [email]"]], "emails in error messages are masked");
  world.props["SHOP-61|shakefix-shake"] = { ...world.props["SHOP-61|shakefix-shake"], build: "b1" };
  assert.deepEqual((await R.getCrashes(asPanel("SHOP-61"))).matched, [], "a different build: not the same crash");
  world.issues["SHOP-62"] = { key: "SHOP-62", fields: { summary: "SHOP-WEB-1AB is not SHOP-WEB-1A2", project: { key: "SHOP" } } };
  assert.deepEqual((await R.getCrashes(asPanel("SHOP-62"))).matched, [], "short ids match whole, not as a prefix");
  delete world.props["SHOP-61|shakefix-shake"];
});

await ok("backtest: each patch against the people the bug already hurt; a patch that misses the broken function reaches 0; screens it also changes are counted while the bug was live", async () => {
  await R.gatePatch(asPanel("MED-1", { patchId: "R03" }));
  const st = await R.getState(asPanel("MED-1"));
  assert.equal(st.backtest.hurt, 554);
  assert.equal(st.backtest.reaches, 554);
  assert.deepEqual(st.backtest.sideEffects.screens, ["/health-record/vaccines"]);
  const rxS = (await import("../src/data/sessions-pharmacy.js")).default;
  assert.equal(st.backtest.sideEffects.people, new Set(rxS.filter(x => x.build === "b2" && x.steps.some(z => z.route === "/health-record/vaccines")).map(x => x.user)).size, "independent recount");
  assert.match(st.backtest.inWords, /Reaches 554 of the 554 people/);
  const miss = "diff --git a/src/pages/health-record/Medications.tsx b/src/pages/health-record/Medications.tsx\n--- a/src/pages/health-record/Medications.tsx\n+++ b/src/pages/health-record/Medications.tsx\n@@ -20,3 +20,3 @@\n-      <Title>Medications</Title>\n+      <Title>My medications</Title>\n";
  const tool = await app.checkPatch({ issueKey: "MED-1", diff: miss });
  assert.ok(!tool.error, tool.error);
  assert.equal(tool.backtest.reaches, 0, "a patch to the page, not to DoseText, reaches none of the 554");
  assert.match(tool.backtest.inWords, /does not change DoseText/);
  await R.gatePatch(asPanel("MED-1", { patchId: "R01" }));
  const r01 = await R.getState(asPanel("MED-1"));
  assert.equal(r01.backtest.sideEffects, null, "R01 changes no other screen");
});

await ok("bugs nobody filed: a screen where visits suddenly stop after a release is flagged (rule + z-score), marked filed when an issue is about it; the demo apps honestly show none", async () => {
  const { findUnfiled } = await import("../src/unfiled.js");
  const builds = [{ id: "v1", deployedAt: 1 }, { id: "v2", deployedAt: 2 }];
  const mk = (build, n, endedOnPay) => Array.from({ length: n }, (_, i) => ({ user: `${build}-u${i}`, build, routes: ["/", "/pay"], last: i < endedOnPay ? "/pay" : "/" }));
  const S = [...mk("v1", 200, 20), ...mk("v2", 200, 80)];
  const r = findUnfiled(S, builds);
  assert.equal(r.findings.length, 1);
  assert.deepEqual({ route: r.findings[0].route, build: r.findings[0].build, before: r.findings[0].before, after: r.findings[0].after, extraStops: r.findings[0].extraStops }, { route: "/pay", build: "v2", before: 0.1, after: 0.4, extraStops: 60 });
  assert.ok(r.findings[0].z >= 3);
  assert.deepEqual(findUnfiled(S, builds, [{ key: "X-9", route: "/pay" }]).findings[0].filedAs, ["X-9"]);
  assert.equal(findUnfiled([...mk("v1", 40, 4), ...mk("v2", 40, 30)], builds).findings.length, 0, "too few sessions: no flag");
  assert.equal(findUnfiled([...mk("v1", 200, 20), ...mk("v2", 200, 30)], builds).findings.length, 0, "a 5-point rise is noise");

  const demo = await R.getUnfiled({ payload: {}, context: { extension: { project: { key: "TRI" } } } });
  assert.equal(demo.simulated, true);
  assert.ok(demo.checked > 10, `checked ${demo.checked}`);
  assert.equal(demo.findings.length, 0, "nothing is planted in the demo sessions, so nothing is found");

  const asShop = (payload = {}) => ({ payload, context: { extension: { project: { key: "SHOP" } } } });
  const { key: upKey } = await R.createUploadKey({ context: { moduleKey: "shakefix-settings" } });
  const views = [];
  for (const [build, n, stop] of [["r1", 120, 12], ["r2", 120, 60]]) for (let i = 0; i < n; i++) {
    const sid = `${build}-s${i}`, user = `${build}-u${i}`;
    views.push({ session: sid, user, at: `2026-12-1${build === "r1" ? 1 : 3}T10:00:00Z`, path: "/", build });
    if (i >= stop) views.push({ session: sid, user, at: `2026-12-1${build === "r1" ? 1 : 3}T10:01:00Z`, path: "/product/OLJCESPC7Z", build });
  }
  const up = await app.shakeIntake({ method: "POST", queryParameters: { project: ["SHOP"], action: ["sessions"] }, headers: { "x-shakefix-key": [upKey] }, body: JSON.stringify({ views, builds: [{ id: "r1", deployedAt: "2026-12-10T00:00:00Z" }, { id: "r2", deployedAt: "2026-12-12T00:00:00Z" }] }) });
  assert.equal(up.statusCode, 201, up.body);
  await R.getScan(asShop({ rescan: true }));
  const u = await R.getUnfiled(asShop());
  assert.equal(u.simulated, false);
  const f = u.findings.find(x => x.route === "/");
  assert.ok(f, JSON.stringify(u.findings));
  assert.equal(f.filedAs, null);
  assert.equal(f.before, 0.1); assert.equal(f.after, 0.5);
  assert.match(f.inWords, /No Jira issue is about this screen/);
  const filed = await R.fileUnfiled(asShop({ route: f.route, build: f.build }));
  assert.equal(filed.already, false);
  assert.match(world.issues[filed.key].fields.summary, /^Nobody reported it: visits stop on \/ since build r2 \(10% → 50%\)/);
  assert.deepEqual(world.issues[filed.key].fields.labels, ["shakefix-unreported"]);
  const again = await R.getUnfiled(asShop());
  assert.deepEqual(again.findings.find(x => x.route === "/").filedAs, [filed.key], "now filed");
  assert.equal((await R.fileUnfiled(asShop({ route: f.route, build: f.build }))).already, true, "never filed twice");
});

await ok("victim summaries: Triage and the scan read a small summary per bug, never the full victim list; a summary is never written back as the record", async () => {
  const asProject = (payload = {}) => ({ payload, context: { extension: { project: { key: "TRI" } } } });
  const before = await R.getTriage(asProject());
  const t = await R.getTriage(asProject());
  assert.deepEqual(t.rows.map(r => [r.key, r.victims, r.noticeKey]), before.rows.map(r => [r.key, r.victims, r.noticeKey]), "same queue from summaries");
  const k = t.rows.find(r => r.victims)?.key;
  const full = await R.getVictims(asPanel(k));
  assert.ok(full.total > 0 && full.victims.length > 0, "the full record still has its victims");
  const rx = t.rows.find(r => /medication/.test(r.summary) && r.victims);
  if (rx) assert.equal(rx.perHour, 20.9, "the clock comes through the summary");
});

console.log(`\n${n} smoke checks passed.`);
