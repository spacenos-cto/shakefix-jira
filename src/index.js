// Forge entry points for ShakeFix for Jira.
//   resolverHandler   — the Jira issue panel (UI Kit) calls these
//   getFixScope / checkPatch / findSilentVictims — Rovo actions, also exposed as MCP tools (rovo:mcp)
//   shakeIntake       — web trigger: an in-app "shake to report" SDK posts here and a Jira bug appears
// The verdicts all come from src/shakefix/service.js (Relate + Cypher). The Rovo agent only explains them.
import * as ResolverModule from "@forge/resolver";

// @forge/resolver is CommonJS; with "type": "module" the bundler hands us the module object, not its default export.
const Resolver = ResolverModule.default?.default ?? ResolverModule.default ?? ResolverModule;
import * as svc from "./shakefix/service.js";
import * as cf from "./shakefix/casefile.js";
import { reviewOf } from "./shakefix/review.js";
import { receiptFrom, signReceipt, receiptHtml } from "./shakefix/receipt.js";
import SHOP_SESSIONS from "./data/sessions.js";
import PHARMACY_SESSIONS from "./data/sessions-pharmacy.js";
// Each demo app has its own (simulated) sessions.
const sessionsFor = shake => (svc.bugOf(shake).pack === "pharmacy" ? PHARMACY_SESSIONS : SHOP_SESSIONS);

// ---- Case file: one shared record per bug for every agent and person working it (src/shakefix/casefile*.js) ----
// ShakeFix writes its own facts (fix scope, each gate verdict, the victim count); a new fact REPLACES the last one of its
// kind, and every claim is checked against the facts again. Every change is hash-chained and signed with the app's
// Ed25519 key (kept in Forge secret storage). When a change makes a decision fall, the decision's author is told in a
// Jira comment. Read-modify-write on one storage key per issue.
let signerReady = null;
async function caseSigner() {
  signerReady ??= (async () => {
    let k = await kvs.getSecret("case:signingKey");
    if (!k) {
      const { privateKey, publicKey } = generateKeyPairSync("ed25519");
      k = { privatePem: privateKey.export({ type: "pkcs8", format: "pem" }), publicPem: publicKey.export({ type: "spki", format: "pem" }) };
      await kvs.setSecret("case:signingKey", k);
    }
    const id = cf.keyId(k.publicPem);
    const keys = (await kvs.get("case:keys")) ?? {};
    if (!keys[id]) { keys[id] = { pem: k.publicPem, who: "ShakeFix for Jira (this site)", at: Date.now() }; await kvs.set("case:keys", keys); }
    cf.setSigner({ keyId: id, privateKey: k.privatePem });
    return id;
  })();
  return signerReady;
}
const publicKeys = async () => Object.fromEntries(Object.entries((await kvs.get("case:keys")) ?? {}).map(([id, v]) => [id, v.pem]));

async function withCase(issueKey, fn, as = "user") {
  await caseSigner();
  const doc = cf.migrate((await store.getCase(issueKey)) ?? cf.newCase());
  const stoodBefore = doc.entries.some(e => e.type === "decision") ? new Set(cf.readCase(doc).decisions.filter(d => d.stands).map(d => d.id)) : new Set();
  const out = await fn(doc);
  await store.setCase(issueKey, doc);
  if (stoodBefore.size) {
    const fell = cf.readCase(doc).decisions.filter(d => !d.stands && stoodBefore.has(d.id));
    for (const d of fell) {
      try {
        await addComment(issueKey, adf.doc({ type: "paragraph", content: [
          { type: "text", text: "ShakeFix case file: ", marks: [{ type: "strong" }] },
          ...(d.accountId ? [{ type: "mention", attrs: { id: d.accountId } }, { type: "text", text: ", your " }] : [{ type: "text", text: "the " }]),
          { type: "text", text: `decision ${d.id} "${d.text.slice(0, 120)}" no longer stands: ${d.broken[0].why}. Open the ShakeFix panel → Case file.` },
        ] }), as);
      } catch (e) { console.error(`case comment ${issueKey}: ${e.message}`); }
    }
  }
  return out;
}
const baseName = f => String(f).split("/").pop();
async function ensureScopeFact(doc, shake) {
  if (doc.facts.scope) return;
  const s = await scopeOf(shake);
  cf.recordFact(doc, "scope", `Fix scope: ${s.scope.length} file${s.scope.length === 1 ? "" : "s"} on the path from ${s.route} to ${s.element} (${s.scope.map(x => baseName(x.file)).join(", ")}); guard tests: ${s.guardTests.map(baseName).join(", ") || "none"}`,
    { files: s.scope.map(x => x.file), route: s.route, element: s.element });
}
function gateFactText(r) {
  const rows = r.files.map(f => `${f.verdict} ${baseName(f.file)}`).join(", ");
  return `Gate${r.patchId ? ` (${r.patchId})` : ""}${r.by === "agent" ? ", checked for an agent" : ""}: ${r.verdict}. ${rows}${r.note ? `. ${r.note}` : ""}`;
}
async function recordGateFact(issueKey, shake, r) {
  try {
    await withCase(issueKey, async doc => {
      await ensureScopeFact(doc, shake);
      cf.recordFact(doc, "gate", gateFactText(r), { verdict: r.verdict, files: r.files.filter(f => !svc.isTestFile(f.file)).map(f => f.file), note: r.note ?? null });
    });
  } catch (e) { console.error(`case file ${issueKey}: ${e.message}`); }
}
function victimsFactText(v) {
  const rx = !v.own && svc.bugOf(v.shake).pack === "pharmacy", ck = clockOf(v);
  return v.own
    ? `Up to ${n(v.confirmed)} people opened a screen drawing the fixed code on a bad build (own sessions, no replay: an upper bound)`
    : `${n(v.confirmed)} ${rx ? "patients" : "customers"} saw this bug and never reported it (graph + replay, 0 false alarms)${ck ? `; ${n(ck.perHour)} an hour while the bad build was live` : ""}`;
}
async function recordVictimsFact(issueKey, job) {
  try { await withCase(issueKey, async doc => { cf.recordFact(doc, "victims", victimsFactText(job), { count: job.confirmed }); }); }
  catch (e) { console.error(`case file ${issueKey}: ${e.message}`); }
}
// Who is writing: a person in the panel (account id; Jira shows the name), or an agent over Rovo / MCP / offline copy.
const caseAuthor = (kind, accountId, agentName) => (kind === "agent"
  ? { by: String(agentName || "an AI agent (Rovo or MCP)").slice(0, 60), byKind: "agent", accountId: accountId ?? null, authorId: `agent:${String(agentName || "an AI agent (Rovo or MCP)").toLowerCase().slice(0, 60)}` }
  : { by: "a person", byKind: "person", accountId: accountId ?? null, authorId: accountId ? `acct:${accountId}` : null });
const readerOf = author => author.authorId;

// Cross-bug memory: what has been said about one file or screen on any bug (latest 40, newest first).
async function noteTopics(issueKey, entry) {
  for (const topic of entry.about ?? []) {
    const key = `caseabout:${topic}`.slice(0, 200);
    const list = ((await kvs.get(key)) ?? []).filter(x => !(x.issue === issueKey && x.id === entry.id));
    list.unshift({ issue: issueKey, id: entry.id, type: entry.type, text: entry.text.slice(0, 160), by: entry.byKind === "person" ? "a person" : entry.by, at: entry.at });
    await kvs.set(key, list.slice(0, 40));
  }
}

// One entry from a person or an agent. asserts are the parts ShakeFix can check against the graph.
async function addCaseEntry(issueKey, input, author, as = "user") {
  // Facts come only from ShakeFix's own engine (recordFact); people and agents write claims, questions, decisions, replies.
  if (!["claim", "question", "decision", "reply"].includes(String(input.type))) throw new Error("An entry is a claim, a question, a decision or a reply; facts are recorded by ShakeFix itself.");
  const shake = await requireShake(issueKey, as);
  const asserts = cf.assertsFrom(input) ?? {};
  const list = k => [].concat(input[k] ?? []).flatMap(x => String(x).split(",")).map(x => x.trim().toUpperCase()).filter(Boolean);
  const out = await withCase(issueKey, async doc => {
    await ensureScopeFact(doc, shake);
    // "gate", "victims" and "scope" name ShakeFix's current fact of that kind, so an agent need not look up ids.
    const resolve = ids => ids.map(id => (["GATE", "VICTIMS", "SCOPE"].includes(id) ? doc.facts[id.toLowerCase()]?.id : id)).filter(Boolean);
    // "answers" is a question it answers or any entry it replies to.
    const targets = resolve(list("answers"));
    const isQ = id => doc.entries.find(e => e.id === id)?.type === "question";
    const about = [...[].concat(input.about ?? []), asserts.rootCauseFile, ...(asserts.onlyFiles ?? [])].filter(Boolean).map(baseName);
    const e = cf.addEntry(doc, {
      type: input.type, text: input.text, ...author, asserts: Object.keys(asserts).length ? asserts : null, about,
      supports: resolve(list("supports")), contradicts: resolve(list("contradicts")), replaces: resolve(list("replaces")),
      answers: targets.filter(isQ), replyTo: [...resolve(list("replyTo")), ...targets.filter(id => !isQ(id))], restsOn: resolve(list("restsOn")), why: input.why ?? null,
      ...(input.writtenAt ? { writtenAt: input.writtenAt } : {}), ...(input.as ? { as: input.as, ak: input.ak } : {}),
    });
    const refuted = cf.checkClaims(doc).filter(c => c.to === e.id);
    cf.markRead(doc, readerOf(author));
    return { entry: e, refuted };
  }, as);
  await noteTopics(issueKey, out.entry).catch(() => {});
  if (author.accountId && author.byKind === "person") await noteAccount(author.accountId, issueKey);
  await audit({ kind: "case", issueKey, by: author.byKind === "agent" ? "agent" : "person", detail: `${input.type} added to the case file${out.refuted.length ? ` (contradicted by the graph: ${out.refuted[0].why})` : ""}` });
  return out;
}

// ---- Review weight = people hurt (src/shakefix/review.js) ----
async function reviewFor(gate, victims, shake) {
  if (!gate || gate.verdict === "BLOCK") return null;
  const pol = await policy();
  return reviewOf({ peopleHurt: victims?.status === "done" ? victims.confirmed : null, severity: severityOf(shake).level, twoAt: pol.twoSignOffsAt ?? 100, signOffs: gate.signOffs ?? [] });
}

// ---- The clock: the cost of waiting, in people (src/shakefix/clock.js) ----
// Traffic for exposure: the demo app's sessions, or the team's own uploaded sessions (cli/sessions.mjs).
async function trafficFor(shake, issueKey) {
  if (!shake.codeMap) return svc.demoVisitors(sessionsFor(shake));
  const own = await loadSessions(shake.project ?? projectOf(issueKey)).catch(() => null);
  if (!own?.sessions?.length) return null;
  let min = Infinity, max = -Infinity;
  for (const s of own.sessions) { if (s.first < min) min = s.first; if (s.first > max) max = s.first; }
  return { visitors: own.sessions.map(s => ({ user: s.user, routes: s.routes })), spanDays: Math.max((max - min) / 86_400_000, 1 / 24) };
}
// People per hour while the bad build was live, from a finished hunt (demo bugs; a team's own hunt has no replay, so no rate).
function clockOf(v) {
  if (v?.status !== "done" || v.own) return null;
  return svc.clockView(svc.bugClock(v.shake, v.rows.map(unpackVictim), sessionsFor(v.shake)));
}
// The next date the team is working to: the issue's active (or next) sprint end, else its due date. Read as the user
// from the issue's own fields, so no extra Jira Software scope is needed. null when the issue has neither.
export function deadlineFromFields(fields, now = Date.now()) {
  const sprints = Object.values(fields ?? {}).filter(x => Array.isArray(x) && x.length && x.every(s => s && typeof s === "object" && "endDate" in s && "state" in s)).flat();
  const future = sprints.filter(s => s.endDate && Date.parse(s.endDate) > now).sort((a, b) => Date.parse(a.endDate) - Date.parse(b.endDate));
  const sprint = future.find(s => s.state === "active") ?? future[0];
  if (sprint) return { kind: "sprint", name: sprint.name, at: sprint.endDate, hoursLeft: Math.round((Date.parse(sprint.endDate) - now) / 36e5) };
  if (fields?.duedate) {
    const at = Date.parse(fields.duedate + "T23:59:59Z");
    if (at > now) return { kind: "due", name: "due date", at: fields.duedate, hoursLeft: Math.round((at - now) / 36e5) };
  }
  return null;
}
async function deadlineOf(issueKey, as = "user") {
  try { return deadlineFromFields(await getIssueFields(issueKey, as)); } catch { return null; }
}
import {
  issueKeyOrThrow, getIssue, getIssueFields, getShake, setShake, addComment, createIssue, linkIssues, issueTypes,
  store, startVictimHunt, unpackVictim, packVictim, adf, searchIssues, adfText, addAttachment, canAdminister, transitionToDone,
} from "./jira.js";
import { teamworkContext } from "./twg.js";
import { triage, severityOf } from "./triage.js";
import { buildMap } from "./map.js";
import { noteAccount, reportAccounts } from "./privacy.js";
import { winBack } from "./winback.js";
import { saveActivity, loadActivity } from "./activity.js";
import { saveSessions, loadSessions, getSessionsMeta, ownVictims } from "./sessions.js";
import { saveCrashes, loadCrashes, crashesFor, crashWords } from "./crashes.js";
import { scanBugs, indexSessions } from "./scan.js";
import { findUnfiled, unfiledWords, RULE as UNFILED_RULE } from "./unfiled.js";
import { SHAKE_PROP } from "./jira.js";
import * as apiNs from "@forge/api";
import { timingSafeEqual, randomBytes, generateKeyPairSync } from "node:crypto";
import * as kvsNs from "@forge/kvs";
const kvs = kvsNs.kvs ?? kvsNs.default?.kvs;
import { saveCodeMap, loadCodeMap, getCodeMapMeta, listCodeMaps, screensAndComponents, uploadKey, reportKey } from "./codemap.js";
import { shakeFromWidget, screenshotFrom } from "./widget-intake.js";

const webTrigger = () => apiNs.webTrigger ?? apiNs.default?.webTrigger;
const projectOf = issueKey => String(issueKey).split("-")[0];
// A bug reported against a team's own code map uses that map; the demo bugs use the built-in demo shop.
async function mapOf(shake) {
  if (!shake?.codeMap) return null;
  const m = await loadCodeMap(shake.project ?? projectOf(shake.shakeId));
  if (!m) throw new Error(`No code map for project ${shake.project}. Upload one from CI (Apps → ShakeFix settings → Connect your repo).`);
  return m.codegraph;
}
const scopeOf = async shake => svc.fixScope(shake, await mapOf(shake));

const BASELINES = svc.demo.baselines;
const SCREEN_ENTRY = Object.fromEntries(svc.demo.codegraph.rels.ENTRY.map(r => [r.from, r.to]));

// "Who to call": the owner of a file is the row with the longest matching path prefix in ShakeFix settings.
function ownerOf(owners, file) {
  return owners.filter(o => typeof o.prefix === "string" && file.startsWith(o.prefix)).sort((a, b) => b.prefix.length - a.prefix.length)[0] ?? null;
}
function whoToCall(owners, scope) {
  const files = scope.scope.map(s => ({ file: s.file, owner: ownerOf(owners, s.file) }));
  const screens = [...new Set(scope.scope.flatMap(s => s.alsoOn))].map(route => ({ screen: route, entry: SCREEN_ENTRY[route], owner: SCREEN_ENTRY[route] ? ownerOf(owners, SCREEN_ENTRY[route]) : null }));
  return { source: "ShakeFix settings (path prefix → owner)", files, screens, configured: owners.length > 0 };
}

// Support requests that already mention a victim (session or user id): "N of 1,450 already wrote in".
async function wroteIn(issueKey, rows, as = "user") {
  const ids = new Map();
  for (const r of rows) { ids.set(r[0], r); ids.set(r[1], r); }
  let issues = [];
  try {
    issues = await searchIssues(`key != ${issueKey} AND (labels is EMPTY OR labels not in (shakefix-notice, shakefix-winback, shakefix-report)) AND created >= -90d ORDER BY created DESC`, ["summary", "description", "status"], 100, as);
  } catch (e) {
    console.error(`support search failed: ${e.message}`);
    return { searched: 0, matches: [], error: e.message };
  }
  const matches = [];
  for (const i of issues) {
    const text = `${i.fields?.summary ?? ""} ${adfText(i.fields?.description)}`;
    if (text.includes("ShakeFix found")) continue; // a ShakeFix notice task (lists victims), not a customer request
    const hit = [...new Set(text.match(/\b[psu]\d{5}\b/g) ?? [])].map(id => ids.get(id)).filter(Boolean)[0];
    if (hit) matches.push({ key: i.key, summary: i.fields.summary, session: hit[0], user: hit[1] });
  }
  return { searched: issues.length, matches };
}
// A notice task made earlier for this bug (linked, labelled shakefix-notice). Remembered once found.
async function findNoticeTask(issueKey, v, as = "user") {
  try {
    const [hit] = await searchIssues(`issue in linkedIssues(${issueKey}) AND labels = shakefix-notice ORDER BY created ASC`, ["summary"], 1, as);
    if (hit) { const full = v?.rows ? v : await store.getVictims(issueKey); if (full) await store.setVictims(issueKey, { ...full, noticeKey: hit.key }); } // never write a summary back as the record
    return hit?.key ?? null;
  } catch {
    return null;
  }
}

// ---- Autopilot: policies an admin sets, and an audit log of every automatic or agent action ----
// Guardrails are not policies: a HOLD is never approved automatically, notices are never sent by the app,
// and agents never invent a diff. Autopilot can only do the safe, reversible steps (search, draft a task).
const DEFAULT_POLICY = { autoHunt: true, autoNoticeCritical: false, twoSignOffsAt: 100, sla: { critical: 24, high: 72, medium: 168 } };
async function policy() {
  const p = (await store.getSetting("autopilot")) ?? {};
  return { ...DEFAULT_POLICY, ...p, sla: { ...DEFAULT_POLICY.sla, ...(p.sla ?? {}) } };
}
async function audit(entry) {
  try {
    const log = (await store.getSetting("auditLog")) ?? [];
    log.unshift({ at: Date.now(), ...entry });
    await store.setSetting("auditLog", log.slice(0, 300));
  } catch (e) { console.error(`audit: ${e.message}`); }
}

const VICTIM_PAGE = 25;
const MAX_ROWS = 1600; // a hunt larger than this does not fit one Forge storage key (240 KiB, about 135 bytes a row) and means the fix is too broad
const CHUNK = 1000; // sessions per step
const BUDGET_MS = 14000; // stop starting new chunks after this, to stay well inside a 25 s call

// Advance the hunt by as many chunks as fit in the time budget, then save progress.
async function advanceHunt(issueKey, budgetMs = BUDGET_MS) {
  const t0 = Date.now();
  const job = await store.getVictims(issueKey);
  if (job?.status !== "running") return job;
  const SESSIONS = sessionsFor(job.shake);
  try {
    while (job.next < SESSIONS.length && Date.now() - t0 < budgetMs) {
      const part = SESSIONS.slice(job.next, job.next + CHUNK);
      const r = svc.silentVictims(job.shake, { symbols: job.symbols, sessions: part });
      job.candidates += r.candidates;
      job.ruledOut ??= {};
      for (const [k, n] of Object.entries(r.ruledOut)) job.ruledOut[k] = (job.ruledOut[k] ?? 0) + n;
      job.rows.push(...r.victims.map(packVictim));
      if (job.rows.length > MAX_ROWS) {
        Object.assign(job, { status: "failed", rows: [], finishedAt: Date.now(),
          error: `Too broad: following ${job.symbols.map(x => x.split("#").pop()).join(", ")} reaches more than ${MAX_ROWS.toLocaleString("en-US")} sessions, because it is drawn on many screens. Narrow the fix to the screen the user saw (see Fix scope), then search again.` });
        break;
      }
      if (r.afterFix) { const a = job.afterFix ?? { build: r.afterFix.build, drew: 0, protected: 0 }; a.drew += r.afterFix.drew; a.protected += r.afterFix.protected; job.afterFix = a; }
      job.ms += r.ms.total;
      job.next += part.length;
    }
    if (job.status === "running" && job.next >= SESSIONS.length) {
      job.rows.sort((a, b) => a[3] - b[3]); // by first seen
      job.justFinished = true;
      Object.assign(job, { status: "done", confirmed: job.rows.length, sessionsSearched: SESSIONS.length, finishedAt: Date.now(),
        note: svc.bugOf(job.shake).pack === "pharmacy" ? "Patients and sessions are simulated (seed 20261213); medications are real drugs at real strengths." : "Sessions are simulated from the demo's own load-generator model (seed 20261211)." });
    }
  } catch (e) {
    console.error(`victims ${issueKey}: ${e.message}`);
    Object.assign(job, { status: "failed", error: e.message, finishedAt: Date.now() });
  }
  const finished = job.justFinished;
  delete job.justFinished;
  await store.setVictims(issueKey, job);
  if (finished) await afterHunt(issueKey, job);
  return job;
}

// When a search finishes: log it, and (if the policy says so) draft the notice task for a critical bug.
async function afterHunt(issueKey, job) {
  await audit({ kind: "hunt", issueKey, by: "autopilot", detail: `Found ${job.confirmed} people who saw the bug (${job.sessionsSearched} sessions searched)` });
  await recordVictimsFact(issueKey, job);
  const pol = await policy();
  if (pol.autoNoticeCritical && job.confirmed > 0 && severityOf(job.shake).level === "critical" && !job.noticeKey) {
    try { await createNotice(issueKey, "app", "autopilot"); } catch (e) { await audit({ kind: "error", issueKey, by: "autopilot", detail: `Could not draft the notice task: ${e.message}` }); }
  }
}

// ---------- shared logic (panel + actions) ----------

// The clock and the exposure in one sentence each (for tool answers and comments). Counted, never estimated by an AI.
const n = x => Number(x).toLocaleString("en-US");
export function clockWords(c, deadline, shake) {
  const who = svc.bugOf(shake).pack === "pharmacy" ? "patients" : "customers";
  const head = c.live
    ? `${n(c.perHour)} ${who} an hour are still seeing this bug (${n(c.people)} in ${n(c.hours)} h, ${c.trend}).`
    : `While the bad build was live, ${n(c.perHour)} ${who} an hour saw this bug (${n(c.people)} in ${n(c.hours)} h, ${c.trend}).`;
  const wait = c.live
    ? `If the fix waits a day, ${n(c.ifWaitsADay)} more; a week, ${n(c.ifWaitsAWeek)} more${deadline ? `; until ${deadline.kind === "sprint" ? `the end of ${deadline.name}` : "the due date"} (${deadline.at.slice(0, 10)}), ${n(Math.round(c.perHour * deadline.hoursLeft))} more` : ""}.`
    : `Every hour the fix waited cost ${n(c.perHour)} more ${who}.`;
  return { ...c, deadline: deadline ?? undefined, inWords: `${head} ${wait}`, method: "victims found by the hunt ÷ hours the bad build was live; projections are that rate × hours, nothing else" };
}
export function exposureWords(e) {
  const others = e.unasked.length;
  return `This patch changes what ${n(e.usersPerDay)} people a day see, on ${e.screens.length} screen${e.screens.length === 1 ? "" : "s"}. The report came from ${e.asked.route} (${n(e.asked.usersPerDay)} a day)${others ? `; the other ${others} screen${others === 1 ? "" : "s"} nobody asked about: ${e.unasked.map(s => `${s.route} (${n(s.usersPerDay)} a day)`).join(", ")}` : ""}.`;
}

async function requireShake(issueKey, as = "user") {
  const shake = await getShake(issueKey, as);
  if (!shake) throw new Error(`${issueKey} has no shake attached. Open the ShakeFix panel on the issue and attach one first.`);
  return { ...shake, shakeId: issueKey };
}

async function runGate(issueKey, diff, { patchId = null, as = "user", by = "panel" } = {}) {
  const shake = await requireShake(issueKey, as);
  const r = svc.checkPatch(shake, diff, await mapOf(shake));
  await checkCollisions(issueKey, r, {
    base: shake.codeMap ? `map:${shake.project ?? projectOf(issueKey)}` : `demo:${svc.bugOf(shake).pack ?? "shop"}`, // one codebase
    bug: shake.codeMap ? `${shake.route}|${shake.ownerFile}` : svc.bugOf(shake).id,
  });
  // Exposure: how many people a day see the screens this patch changes, next to the one screen the report came from.
  try {
    const traffic = await trafficFor(shake, issueKey);
    r.exposure = traffic ? svc.patchExposure(shake, r.files, traffic, await mapOf(shake)) : null;
  } catch (e) { console.error(`exposure ${issueKey}: ${e.message}`); r.exposure = null; }
  const saved = { ...r, patchId, by, at: Date.now() };
  await store.setGate(issueKey, saved);
  await recordGateFact(issueKey, shake, saved);
  await audit({ kind: "gate", issueKey, by: by === "agent" ? "agent" : "person", detail: `${r.verdict}${patchId ? ` (${patchId})` : ""}: ${r.files.length} file${r.files.length === 1 ? "" : "s"} checked` });
  // The fix tells us which function was broken: start the silent-victim hunt in the background.
  // Only an ALLOW starts it on its own; a HOLD waits for a person (the "Find silent victims" button).
  if (r.verdict === "ALLOW" && r.fixedSymbols.length && !shake.codeMap && (await policy()).autoHunt) {
    const prev = await store.getVictims(issueKey);
    const same = prev?.status === "done" && JSON.stringify(prev.symbols) === JSON.stringify(r.fixedSymbols);
    if (!same) await startVictimHunt(issueKey, shake, r.fixedSymbols);
  }
  return saved;
}

// ---- Backtest: this patch against the people the bug already hurt (recorded sessions) ----
// Does it change the function that showed them the wrong value (the victim search's own symbols)? And how many other
// people opened the screens it ALSO changes while the bug was live? Counted on the sessions; null until "Who it hurt" ran.
async function backtestOf(shake, gate, v) {
  if (!gate || v?.status !== "done" || !v.symbols?.length) return null;
  const hurt = v.symbols, changed = gate.fixedSymbols ?? [];
  const touches = changed.filter(x => hurt.includes(x));
  const fnName = x => x.split("#").pop();
  const extra = (gate.exposure?.unasked ?? []).map(x => x.route);
  let sideEffects = null;
  if (extra.length) {
    let sessions = null, bad = null;
    if (!shake.codeMap) {
      const b = svc.bugOf(shake), order = svc.demo.packs[b.pack].builds.map(x => x.id);
      const i = order.indexOf(b.introducedIn), j = b.fixedIn ? order.indexOf(b.fixedIn) : order.length;
      bad = new Set(order.slice(i, j));
      sessions = sessionsFor(shake).map(x => ({ user: x.user, build: x.build, routes: x.steps.map(st => st.route) }));
    } else if (v.badBuilds) {
      bad = new Set(v.badBuilds);
      sessions = (await loadSessions(shake.project).catch(() => null))?.sessions ?? null;
    }
    if (sessions) {
      const people = new Set(sessions.filter(x => bad.has(x.build) && x.routes.some(r => extra.includes(r))).map(x => x.user));
      sideEffects = { screens: extra, people: people.size };
    }
  }
  const reaches = touches.length ? v.confirmed : 0;
  const words = [
    touches.length
      ? `Reaches ${fmtN(reaches)} of the ${fmtN(v.confirmed)} people the bug hurt: it changes ${[...new Set(touches.map(fnName))].join(", ")}, the code that showed them the wrong value.`
      : `Reaches 0 of the ${fmtN(v.confirmed)} people the bug hurt: it does not change ${[...new Set(hurt.map(fnName))].join(", ")}, the code that showed them the wrong value.`,
    sideEffects ? `It also changes ${sideEffects.screens.join(", ")}, which ${fmtN(sideEffects.people)} ${sideEffects.people === 1 ? "person" : "people"} opened while the bug was live, where nobody was hurt.` : "It changes no other screen.",
    v.afterFix ? `Replay check of the real fix: on build ${v.afterFix.build}, ${fmtN(v.afterFix.protected)} of ${fmtN(v.afterFix.drew)} sessions would have been hurt by the old code; 0 were.` : null,
  ].filter(Boolean).join(" ");
  return { hurt: v.confirmed, reaches, touches, sideEffects, afterFix: v.afterFix ?? null, inWords: words };
}
const fmtN = x => Number(x ?? 0).toLocaleString("en-US");

// ---- Fix collision: two open fixes editing the same file ----
// Every gated, non-blocked fix is remembered for 14 days (files + functions it edits, no personal data).
// A new fix that edits a file another open fix also edits goes to a person (HOLD), and so does the other one:
// whichever merges second changes code the first was checked against. The overlap is a Cypher query (Relate).
const FIX_TTL = 14 * 24 * 3600_000;
// base: which codebase (a demo app or a project's uploaded code map); only fixes to the same codebase can collide.
// bug: what was reported (screen + component). Two issues about the same bug are duplicates, not a collision.
async function checkCollisions(issueKey, r, { base, bug }) {
  const now = Date.now();
  const all = (await store.getSetting("openFixes")) ?? {};
  for (const k of Object.keys(all)) if (now - all[k].at > FIX_TTL) delete all[k];
  const mine = { issue: issueKey, edits: r.files.filter(f => !svc.isTestFile(f.file)).map(f => ({ file: f.file, fn: f.fn })) };
  const others = Object.entries(all).filter(([k, x]) => k !== issueKey && x.base === base && x.bug !== bug).map(([k, x]) => ({ issue: k, edits: x.edits }));
  const hits = r.verdict === "BLOCK" || !mine.edits.length || !others.length ? [] : svc.fixCollisions(issueKey, [mine, ...others]);
  r.collisions = hits;
  if (hits.length) {
    if (r.verdict === "ALLOW") r.verdict = "HOLD";
    const words = hits.map(c => `${c.issue} (${c.files.map(f => f.split("/").pop()).join(", ")})`).join("; ");
    r.note = [r.note, `fix collision: another open fix also edits ${words}. Merge one, then gate the other again`].filter(Boolean).join("; ");
  }
  if (r.verdict !== "BLOCK" && mine.edits.length) all[issueKey] = { edits: mine.edits, at: now, verdict: r.verdict, base, bug };
  else delete all[issueKey];
  await store.setSetting("openFixes", all);
  for (const c of hits) {
    const og = await store.getGate(c.issue);
    if (!og) continue;
    const list = (og.collisions ?? []).filter(x => x.issue !== issueKey).concat({ issue: issueKey, files: c.files, sameFunctions: c.sameFunctions });
    const changed = { ...og, verdict: og.verdict === "ALLOW" ? "HOLD" : og.verdict, collisions: list,
      note: [og.note && !og.note.startsWith("fix collision") ? og.note : null, `fix collision: ${issueKey}'s open fix also edits ${c.files.map(f => f.split("/").pop()).join(", ")}. Merge one, then gate the other again`].filter(Boolean).join("; ") };
    await store.setGate(c.issue, changed);
    // The other bug's case file learns it too: its last gate fact is replaced, so a decision resting on its ALLOW falls.
    const otherShake = await getShake(c.issue, "app").catch(() => null);
    if (otherShake) await recordGateFact(c.issue, { ...otherShake, shakeId: c.issue }, changed);
  }
  if (hits.length) await audit({ kind: "collision", issueKey, by: "person", detail: `Fix collision with ${hits.map(c => c.issue).join(", ")}: both held for a person` });
}

// Chart data for the victims tab: who saw what (by medication / product / screen) and when (first seen, per hour).
function victimCharts(v) {
  const rows = v.rows.map(unpackVictim);
  const byItem = new Map();
  for (const r of rows) byItem.set(r.productName, (byItem.get(r.productName) ?? 0) + 1);
  const items = [...byItem].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([item, n]) => ({ item: String(item), people: n }));
  const hours = new Map();
  for (const r of rows) {
    const h = v.own ? new Date(r.firstSeen).toISOString().slice(5, 13).replace("T", " ") + "h" : `day ${Math.floor(r.firstSeen / 86400) + 1} ${String(Math.floor((r.firstSeen % 86400) / 3600)).padStart(2, "0")}h`;
    hours.set(h, (hours.get(h) ?? 0) + 1);
  }
  let total = 0;
  const timeline = [...hours].map(([hour, n]) => { total += n; return { hour, people: total }; });
  return { byItem: items, timeline };
}

// The draft notice: the demos have exact replay wording; a team's own bug gets a plain, careful draft.
// The example a person reviews: a victim who saw what the reporter named (e.g. warfarin), else the first one.
function exampleRow(v) {
  const said = String(v.shake?.said ?? "").toLowerCase();
  const rows = v.rows.slice(0, 2000).map(unpackVictim);
  return rows.find(r => r.productName && said.includes(String(r.productName).toLowerCase().split(/[\s(]/)[0])) ?? rows[0];
}
function noticeFor(row, v) {
  if (!v.own) return svc.noticeText(row, v.shake);
  const when = new Date(row.firstSeen).toISOString().slice(0, 16).replace("T", " ");
  return `On ${when} UTC our app's ${row.productName} screen may have shown you something wrong (another user reported: "${String(v.shake.said).slice(0, 120)}"). ${v.fixBuild ? `It is fixed in version ${v.fixBuild}.` : "We are fixing it now."} If you acted on what you saw, please reply and we will help.`;
}

function victimsView(v, { offset = 0, limit = VICTIM_PAGE } = {}) {
  if (!v) return { status: "none" };
  const SESSIONS = v.own ? [] : sessionsFor(v.shake);
  if (v.status !== "done") return { status: v.status, symbols: v.symbols, error: v.error ?? null, startedAt: v.startedAt, searched: v.next ?? 0, total: SESSIONS.length, foundSoFar: v.rows?.length ?? 0 };
  return {
    status: "done",
    symbols: v.symbols,
    candidates: v.candidates,
    confirmed: v.confirmed,
    droppedByReplay: v.candidates - v.confirmed,
    ruledOut: v.ruledOut ?? null,
    window: v.own ? null : svc.impactWindow(v.shake),
    afterFix: v.afterFix ?? null,
    own: !!v.own, screens: v.screens ?? null, badBuilds: v.badBuilds ?? null,
    sessionsSearched: v.sessionsSearched,
    ms: { total: v.ms },
    finishedAt: v.finishedAt,
    victims: v.rows.slice(offset, offset + limit).map(unpackVictim),
    clock: clockOf(v),
    charts: victimCharts(v),
    total: v.rows.length,
    sampleNotice: v.rows.length ? noticeFor(exampleRow(v), v) : null,
    noticeKey: v.noticeKey ?? null,
    readBack: v.readBack ?? null,
    readBackAsk: v.noticeKey && !v.readBack ? { label: svc.readBackFacts(v).label, needsValue: !!svc.readBackFacts(v).value } : null,
    note: v.note,
  };
}

// ---------- issue panel resolver ----------

const resolver = new Resolver();
{
  const define = resolver.define.bind(resolver);
  resolver.define = (name, fn) => define(name, async req => { requireLicence(req); return fn(req); });
}
const keyFrom = req => issueKeyOrThrow(req.context?.extension?.issue?.key);

resolver.define("getState", async req => {
  const issueKey = keyFrom(req);
  const shake = await getShake(issueKey);
  if (!shake) {
    const project = projectOf(issueKey);
    const map = await loadCodeMap(project).catch(() => null);
    return { issueKey, shake: null, bugs: svc.bugs(),
      codeMap: map ? { ...map.meta, screens: screensAndComponents(map.codegraph) } : null };
  }
  const payload = { ...shake, shakeId: issueKey };
  const [gate, victims, deadline] = await Promise.all([store.getGate(issueKey), store.getVictims(issueKey), deadlineOf(issueKey)]);
  if (victims?.status === "done" && !victims.noticeKey) victims.noticeKey = await findNoticeTask(issueKey, victims);
  return {
    issueKey,
    shake: payload,
    deadline,
    scope: await scopeOf(payload),
    codeMap: payload.codeMap ? await getCodeMapMeta(payload.project) : null,
    gate: gate ?? null,
    backtest: await backtestOf(payload, gate, victims).catch(() => null),
    review: await reviewFor(gate, victims, payload),
    victims: victimsView(victims),
    patches: payload.codeMap ? [] : svc.samplePatches(payload),
    bug: svc.bugs().find(b => b.id === svc.bugOf(payload).id),
    baselines: BASELINES,
    allBugs: svc.bugs(),
    truthCount: svc.bugOf(payload).truthCount,
    app: payload.codeMap ? null : svc.demo.packs[svc.bugOf(payload).pack]?.app ?? svc.demo.app,
  };
});

// Code owners from ShakeFix settings; until a team sets them, the bug's assignee (or the person who reported it) is the
// owner of every file, so Teamwork Graph can still show their team, backups and workload on a fresh site.
async function ownersFor(issueKey) {
  const owners = await store.getOwners();
  if (owners.length) return { owners, fallback: null };
  const f = await getIssueFields(issueKey).catch(() => ({}));
  const human = [f.assignee, f.reporter].find(p => p?.accountId && p.accountType !== "app");
  return human ? { owners: [{ prefix: "", accountId: human.accountId }], fallback: human === f.assignee ? "the bug's assignee" : "the person who reported the bug" } : { owners: [], fallback: null };
}
resolver.define("getWhoToCall", async req => {
  const issueKey = keyFrom(req);
  const shake = await requireShake(issueKey);
  const { owners, fallback } = await ownersFor(issueKey);
  const w = whoToCall(owners, await scopeOf(shake));
  return fallback ? { ...w, source: `${fallback} (no code owners set yet: add them in Apps → ShakeFix settings)`, configured: true, fallback } : w;
});

// Teamwork Graph context for the people ShakeFix would call: their team, backups, current load, and the bug's
// linked work and pull requests. Separate from getWhoToCall so a slow or failing graph call never blocks the panel.
resolver.define("getTeamContext", async req => {
  const issueKey = keyFrom(req);
  const shake = await requireShake(issueKey);
  const who = whoToCall((await ownersFor(issueKey)).owners, await scopeOf(shake));
  const owners = [...new Map([...who.files, ...who.screens].filter(x => x.owner).map(x => [x.owner.accountId, { accountId: x.owner.accountId, name: x.owner.name }])).values()].slice(0, 4);
  const ctx = await teamworkContext({ cloudId: req.context?.cloudId, issueId: req.context?.extension?.issue?.id, owners });
  // "Only one person knows this": owners of files on the fix path with no backup on their Atlassian team.
  if (ctx.available) ctx.onlyOne = onlyOneKnows(who, ctx.people ?? []);
  return ctx;
});

export function onlyOneKnows(who, people) {
  const out = [];
  for (const p of people) {
    if (p.backups?.length) continue;
    const files = who.files.filter(f => f.owner?.accountId === p.accountId).map(f => f.file);
    if (!files.length) continue;
    out.push({ accountId: p.accountId, name: p.name, files, reason: p.teams?.length ? `nobody else on ${p.teams[0].name}` : "not on any Atlassian team" });
  }
  const unowned = who.files.filter(f => !f.owner).map(f => f.file);
  return { people: out, unowned };
}

resolver.define("getOwners", async () => ({ owners: await store.getOwners() }));

// A person reports a bug by hand against the project's own code map: the screen they saw and the component.
resolver.define("attachManualShake", async req => {
  const issueKey = keyFrom(req);
  const project = projectOf(issueKey);
  const map = await loadCodeMap(project);
  if (!map) throw new Error(`No code map for ${project} yet.`);
  const { route, file, said } = req.payload ?? {};
  const screen = screensAndComponents(map.codegraph).find(s => s.route === route);
  if (!screen) throw new Error(`Screen ${route} is not in the code map.`);
  if (!screen.components.includes(file)) throw new Error(`${file} is not drawn on ${route}.`);
  const text = String(said ?? "").trim().slice(0, 240) || `Bug on ${route}`;
  await setShake(issueKey, { shakeId: issueKey, route, ownerFile: file, element: "(not given)", said: text, codeMap: true, project,
    build: map.meta.commit ? map.meta.commit.slice(0, 7) : "?", session: "manual", repo: map.meta.repo });
  return { ok: true };
});

// ---- Connect your repo (Jira admin page only) ----
const adminOnly = req => { if (req.context?.moduleKey !== "shakefix-settings") throw new Error("Only in Apps → ShakeFix settings."); };
resolver.define("getConnect", async req => {
  adminOnly(req);
  const [url, key, maps, rk] = await Promise.all([webTrigger().getUrl("shake-intake"), uploadKey.get(), listCodeMaps(), reportKey.get()]);
  return { url, hasKey: !!key, maps, reportKey: rk ?? null };
});
resolver.define("createUploadKey", async req => {
  adminOnly(req);
  const key = `sfk_${randomBytes(24).toString("hex")}`;
  await uploadKey.set(key);
  return { key }; // shown once; stored only in Forge secret storage
});
// The shake widget's report key (embedded in the team's web app; replaceable).
resolver.define("createReportKey", async req => {
  adminOnly(req);
  const key = `sfr_${randomBytes(12).toString("hex")}`;
  await reportKey.set(key);
  return { key };
});
resolver.define("saveOwners", async req => {
  // Only the Jira admin page (shown to Jira admins) may change owners.
  if (req.context?.moduleKey !== "shakefix-settings") throw new Error("Owners can only be changed in Apps → ShakeFix settings.");
  const rows = (req.payload?.owners ?? []).filter(o => o.prefix && o.accountId).map(o => ({ prefix: String(o.prefix).trim(), accountId: String(o.accountId) })); // account ids only: names are shown live by Jira, never stored
  await store.setOwners(rows.slice(0, 50));
  return { owners: rows };
});

resolver.define("getWroteIn", async req => {
  const issueKey = keyFrom(req);
  const v = await store.getVictims(issueKey);
  if (v?.status !== "done") return { searched: 0, matches: [] };
  return wroteIn(issueKey, v.rows);
});

// A person confirms the evidence; the app records it on the issue with their name (nothing is sent to customers).
resolver.define("confirmAndRecord", async req => {
  const issueKey = keyFrom(req);
  const accountId = req.context?.accountId;
  const [gate, v] = await Promise.all([store.getGate(issueKey), store.getVictims(issueKey)]);
  if (!gate || v?.status !== "done") throw new Error("Gate a fix and finish the victim search first.");
  const shake = await requireShake(issueKey);
  const scope = await scopeOf(shake);
  const w = svc.impactWindow(shake);
  const r = v.ruledOut ?? {};
  const support = await wroteIn(issueKey, v.rows);
  const rxWords = !shake.codeMap && svc.bugOf(shake).pack === "pharmacy";
  await addComment(issueKey, adf.doc(
    adf.h(3, "ShakeFix evidence, confirmed"),
    { type: "paragraph", content: [{ type: "text", text: "Confirmed by " }, ...(accountId ? [{ type: "mention", attrs: { id: accountId } }] : [{ type: "text", text: "a reviewer" }]), { type: "text", text: ` on ${new Date().toISOString().slice(0, 10)}.` }] },
    adf.p(adf.b("Scope: "), `${scope.scope.length} files on the path from ${scope.route} to ${scope.element}; guard tests ${scope.guardTests.map(t => t.split("/").pop()).join(", ")}.`),
    adf.p(adf.b(`Gate: ${gate.verdict}`), gate.patchId ? ` (sample patch ${gate.patchId})` : "", ` — ${gate.files.map(f => `${f.verdict} ${f.file.split("/").pop()}`).join(", ")}.`),
    adf.p(adf.b("Impact window: "), `${w.from.at} (build ${w.from.build}) → ${w.to ? `${w.to.at} (build ${w.to.build})` : "now"}.`),
    adf.table(["Sessions", "Count"], [
      [rxWords ? "Saw a wrong dose (silent victims)" : "Saw the wrong price (silent victims)", v.confirmed],
      [rxWords ? "Replay of the fix shows the right dose" : "Replay of the fix shows the right price", r.replayShowedRightPrice ?? "?"],
      ["Reported it themselves", r.reportedItThemselves ?? "?"],
      ["Drew it on a build without the bug", r.drewItOnABuildWithoutTheBug ?? "?"],
      ["Never drew it", r.neverDrewIt ?? "?"],
    ]),
    ...(v.afterFix ? [adf.p(adf.b("Before → after: "), `${v.confirmed} hurt on the bad build; after build ${v.afterFix.build}, ${v.afterFix.drew} sessions drew the same screen and ${v.afterFix.protected} would have been hurt by the old code; the fix showed them the right ${rxWords ? "dose" : "price"} (replay of the old code, simulated sessions).`)] : []),
    adf.p(adf.b("Already wrote in: "), support.matches.length ? `${support.matches.length} (${support.matches.map(m => m.key).join(", ")})` : "none found", `; ${v.confirmed - support.matches.length} still to tell.`),
    adf.p("Decided by Cypher on the code graph (Relate, inside the Forge function). Sessions in this demo are simulated."),
  ));
  await store.setGate(issueKey, { ...gate, confirmedBy: accountId ?? null, confirmedAt: Date.now() });
  await noteAccount(accountId, issueKey);
  return { ok: true };
});

// ---- Victim summaries: Triage, the gadget and the 90-day scan read a few hundred bytes per bug, not the full victim
// list (100-200 KB each). Written whenever the full record is written; missing ones are built on first read.
const summaryOf = v => (v ? { status: v.status, confirmed: v.confirmed ?? null, noticeKey: v.noticeKey ?? null, readBack: v.readBack ?? null,
  finishedAt: v.finishedAt ?? null, noticeAt: v.noticeAt ?? null, clock: clockOf(v) } : null);
const setVictimsFull = store.setVictims;
store.setVictims = async (key, v) => { await setVictimsFull(key, v); await kvs.set(`vsum:${key}`, summaryOf(v)); };
async function victimsSummary(key) {
  const sum = await kvs.get(`vsum:${key}`);
  if (sum !== undefined && sum !== null) return sum;
  const v = await store.getVictims(key);
  if (!v) return null;
  const made = summaryOf(v);
  await kvs.set(`vsum:${key}`, made);
  return made;
}

// ---- Triage queue (project page) and dashboard gadget ----
// Every issue in scope that carries a shake, ranked by a fixed rule (src/triage.js). Read as the user.
async function triageFor(jql, as = "user") {
  const issues = await searchIssues(jql, ["summary", "status", "created"], 100, as, [SHAKE_PROP]);
  return triage(issues, async key => {
    const [gate, victims] = await Promise.all([store.getGate(key), victimsSummary(key)]);
    if (victims?.status === "done" && !victims.noticeKey) {
      victims.noticeKey = await findNoticeTask(key, victims, as);
    }
    return { gate, victims, clock: victims?.clock ?? null };
  });
}
// Free vs paid (Marketplace licensing). Free: fix scope, the gate, the blast radius map, Rovo/MCP tools, Bitbucket check.
// Paid: silent victims, notices, win back, ShakeFix Triage, the dashboard gadget and the weekly report.
// Forge only sends a license object for a paid production listing; installs without one (the judges' install link,
// development, free listings) get every feature.
export const PAID_FEATURE = "PAID_FEATURE";
// One plan: every feature is free for sites with up to 10 users (Atlassian issues them an active free licence).
// Larger sites need a subscription; without one (or after the trial) Atlassian marks the licence inactive.
// Installs without licensing (development, install links) have no licence object and get everything.
function requireLicence(req) {
  const lic = req?.context?.license;
  if (lic && lic.active !== true) {
    const e = new Error("Your ShakeFix licence isn't active. ShakeFix is free for up to 10 users; larger sites need a subscription. A site admin can start a free 30-day trial in Atlassian Administration → Apps.");
    e.code = PAID_FEATURE;
    throw e;
  }
}

const projectKeyFrom = req => {
  const k = String(req.context?.extension?.project?.key ?? "").toUpperCase();
  if (!/^[A-Z][A-Z0-9_]+$/.test(k)) throw new Error("Open this page from a Jira project.");
  return k;
};

resolver.define("getTriage", async req => {
  const project = projectKeyFrom(req);
  return { project, ...(await triageFor(`project = ${project} ORDER BY created DESC`)) };
});

// ---- First-run scan (src/scan.js): "Your Jira, last 90 days: N bugs, M people never told you" ----
// The team's own uploaded sessions + code map when the project has them; the demo bugs use the two demo apps.
const DEMO_SOURCES = {};
function demoSource(pack) {
  if (DEMO_SOURCES[pack]) return DEMO_SOURCES[pack];
  const p = svc.demo.packs[pack];
  const sessions = (pack === "pharmacy" ? PHARMACY_SESSIONS : SHOP_SESSIONS).map(x => ({ id: x.id, user: x.user, build: x.build, routes: [...new Set(x.steps.map(st => st.route))] }));
  return (DEMO_SOURCES[pack] = {
    id: pack, app: pack === "pharmacy" ? "Patient portal (Foo Medical, demo)" : "Shop (Astronomy Shop, demo)", simulated: true,
    routes: p.codegraph.nodes.Screen.map(x => x.route), builds: p.builds, index: indexSessions(sessions),
    window: issue => { const b = svc.bugOf(issue.shake); return { from: b.introducedIn, to: b.fixedIn }; },
  });
}
async function scanProject(project, as = "user") {
  const issues = (await searchIssues(`project = ${project} AND created >= -90d AND (labels is EMPTY OR labels not in (shakefix-notice, shakefix-winback, shakefix-report)) ORDER BY created DESC`,
    ["summary", "description", "created", "resolutiondate", "status"], 100, as, [SHAKE_PROP])).map(i => ({
    key: i.key, summary: i.fields?.summary ?? "", text: adfText(i.fields?.description), created: Date.parse(i.fields?.created), resolved: i.fields?.resolutiondate ? Date.parse(i.fields.resolutiondate) : null,
    shake: i.properties?.[SHAKE_PROP] ?? null, status: i.fields?.status?.name ?? null, done: i.fields?.status?.statusCategory?.key === "done",
  }));
  const [map, own] = await Promise.all([loadCodeMap(project).catch(() => null), loadSessions(project).catch(() => null)]);
  const ownSrc = map && own?.sessions?.length ? {
    id: project, app: "your app", simulated: false, routes: map.codegraph.nodes.Screen.map(x => x.route), builds: own.meta.builds, index: indexSessions(own.sessions),
    window: issue => ({ from: issue.shake?.build ?? null, reportedAt: issue.created, resolvedAt: issue.resolved }),
  } : null;
  for (const i of issues) { const v = await victimsSummary(i.key); i.hunted = v?.status === "done" ? v.confirmed : null; }
  const r = scanBugs(issues, i => (i.shake && !i.shake.codeMap ? demoSource(svc.bugOf(i.shake).pack) : ownSrc));
  const out = { project, at: Date.now(), ...r, ownSessions: own?.meta ? { sessions: own.meta.sessions, uploadedAt: own.meta.uploadedAt } : null, codeMap: !!map };
  await store.setSetting(`scan:${project}`, { ...out, rows: out.rows.slice(0, 40), unmatched: out.unmatched.slice(0, 40) });
  return out;
}
async function scanCached(project, rescan = false) {
  const cached = await store.getSetting(`scan:${project}`);
  if (cached && !rescan && Date.now() - cached.at < 6 * 3600_000) return cached;
  return scanProject(project);
}
resolver.define("getScan", async req => scanCached(projectKeyFrom(req), !!req.payload?.rescan));

// ---- Bugs nobody filed (src/unfiled.js): drop-off jumps after a build on a screen no issue is about ----
// The team's own uploaded sessions. A project with only the demo bugs is checked on the demo apps (simulated), where
// nothing is planted: the honest answer there is "no unexplained jump".
async function unfiledFor(project) {
  const sc = await scanCached(project);
  const filed = (await store.getSetting(`unfiled:${project}`)) ?? {}; // "route" -> issue key, for bugs opened from here
  const placed = [...sc.rows.map(r => ({ key: r.key, route: r.route, done: r.done })), ...Object.entries(filed).map(([route, key]) => ({ key, route }))];
  const own = await loadSessions(project).catch(() => null);
  if (own?.sessions?.length) {
    if (!own.sessions.some(x => x.last)) return { project, source: "your sessions", simulated: false, needsReupload: true, checked: 0, findings: [], rule: UNFILED_RULE };
    const r = findUnfiled(own.sessions, own.meta.builds, placed);
    return { project, source: `your sessions (${own.meta.sessions.toLocaleString("en-US")}, uploaded ${new Date(own.meta.uploadedAt).toISOString().slice(0, 10)})`, simulated: false, ...r };
  }
  const packs = [...new Set(sc.rows.filter(r => r.simulated).map(r => (/Foo Medical/.test(r.app) ? "pharmacy" : "shop")))];
  if (!packs.length) return { project, source: null, simulated: false, checked: 0, findings: [], rule: UNFILED_RULE };
  let checked = 0; const findings = [];
  for (const pack of packs) {
    const S = (pack === "pharmacy" ? PHARMACY_SESSIONS : SHOP_SESSIONS).map(x => ({ user: x.user, build: x.build, routes: x.steps.map(st => st.route), last: x.steps.at(-1)?.route ?? null }));
    const r = findUnfiled(S, svc.demo.packs[pack].builds, placed);
    checked += r.checked; findings.push(...r.findings.map(f => ({ ...f, app: pack })));
  }
  return { project, source: "the demo apps' sessions", simulated: true, checked, findings, rule: UNFILED_RULE };
}
resolver.define("getUnfiled", async req => {
  const out = await unfiledFor(projectKeyFrom(req));
  return { ...out, findings: out.findings.map(f => ({ ...f, inWords: unfiledWords(f) })) };
});
resolver.define("fileUnfiled", async req => {
  const project = projectKeyFrom(req);
  const { route, build } = req.payload ?? {};
  const f = (await unfiledFor(project)).findings.find(x => x.route === route && x.build === build);
  if (!f) throw new Error("That drop-off is no longer in the data.");
  if (f.filedAs) return { key: f.filedAs[0], already: true };
  const types = await issueTypes(project);
  const created = await createIssue({
    project: { key: project }, issuetype: { name: types.includes("Bug") ? "Bug" : types[0] }, labels: ["shakefix-unreported"],
    summary: `Nobody reported it: visits stop on ${route} since build ${build} (${Math.round(f.before * 100)}% → ${Math.round(f.after * 100)}%)`.slice(0, 240),
    description: adf.doc(adf.p(adf.b("Found by ShakeFix in your sessions, not reported by anyone. "), unfiledWords(f)),
      adf.p(`Rule: at least ${UNFILED_RULE.minSessions} sessions on each build, a rise of at least ${UNFILED_RULE.minRise * 100} points, z ≥ ${UNFILED_RULE.minZ}. A drop-off is a symptom, not a diagnosis: open the screen on build ${build} and look before you fix.`)),
  });
  await audit({ kind: "unfiled", issueKey: created.key, by: "person", detail: `Opened a bug nobody filed: ${route} on ${build}` });
  await store.setSetting(`unfiled:${project}`, { ...((await store.getSetting(`unfiled:${project}`)) ?? {}), [route]: created.key });
  return { key: created.key, already: false };
});

// The dashboard gadget: the whole site, most recently updated bugs.
resolver.define("getGadget", async req => {
  const t = await triageFor("updated >= -180d ORDER BY updated DESC");
  return { totals: t.totals, top: t.rows.filter(r => !r.done).slice(0, 5), bySeverity: t.bySeverity, pipeline: t.pipeline };
});

// Blast radius map for one bug in this project (default: the top of the triage queue).
resolver.define("getMap", async req => {
  const project = projectKeyFrom(req);
  let key = req.payload?.key ? issueKeyOrThrow(req.payload.key) : null;
  if (key && projectOf(key) !== project) throw new Error(`${key} is not in ${project}.`);
  if (!key) {
    const t = await triageFor(`project = ${project} ORDER BY created DESC`);
    key = t.rows.find(r => !r.done)?.key ?? t.rows[0]?.key;
    if (!key) return { empty: true };
  }
  const shake = await requireShake(key);
  const codegraph = (await mapOf(shake)) ?? (svc.demo.packs[svc.bugOf(shake).pack] ?? svc.demo.packs.shop).codegraph;
  const [gate, victims] = await Promise.all([store.getGate(key), store.getVictims(key)]);
  const rx = !shake.codeMap && svc.bugOf(shake).pack === "pharmacy";
  return buildMap({ shake, scope: await scopeOf(shake), codegraph, gate, victims, audience: rx ? "patients" : "customers" });
});

// Win back: of the silent victims, who has not come back since the fix shipped (or uninstalled).
async function winBackFor(issueKey) {
  const v = await store.getVictims(issueKey);
  if (v?.status !== "done") return { status: "not_ready" };
  const activity = await loadActivity(projectOf(issueKey));
  if (v.own) {
    if (!activity) return { status: "needs_activity" };
    const wb = winBack(v.rows.map(unpackVictim), { activity });
    return { status: "done", ...wb, email: `Subject: We fixed a problem you may have seen\n\nA display problem in our app has been fixed${v.fixBuild ? ` in version ${v.fixBuild}` : ""}. If it made you stop using the app, we would love you to try again, and we are happy to answer questions.`, audience: "users", fixedIn: v.fixBuild ?? "the fix", winBackKey: v.winBackKey ?? null };
  }
  const bug = svc.bugOf(v.shake);
  const builds = (svc.demo.packs[bug.pack] ?? svc.demo.packs.shop).builds;
  const fixedAtH = builds.find(b => b.id === bug.fixedIn)?.deployedAt ?? Infinity;
  const rx = bug.pack === "pharmacy";
  const wb = winBack(v.rows.map(unpackVictim), { fixedAtH, rx, activity });
  return { status: "done", ...wb, audience: rx ? "patients" : "customers", fixedIn: bug.fixedIn, winBackKey: v.winBackKey ?? null };
}

resolver.define("getWinBack", async req => {
  const r = await winBackFor(keyFrom(req));
  return r.status === "done" ? { ...r, rows: r.rows.slice(0, 25) } : r;
});

resolver.define("createWinBackTask", async req => {
  const issueKey = keyFrom(req);
  const v = await store.getVictims(issueKey);
  if (v?.status !== "done") throw new Error("Find the silent victims first.");
  if (v.winBackKey) return { key: v.winBackKey, existing: true };
  const [hit] = await searchIssues(`issue in linkedIssues(${issueKey}) AND labels = shakefix-winback`, ["summary"], 1);
  if (hit) { await store.setVictims(issueKey, { ...v, winBackKey: hit.key }); return { key: hit.key, existing: true }; }
  const wb = await winBackFor(issueKey);
  const projectKey = (await getIssue(issueKey)).fields.project.key;
  const types = await issueTypes(projectKey);
  const created = await createIssue({
    project: { key: projectKey }, issuetype: { name: types.includes("Task") ? "Task" : types[0] },
    summary: `Win back ${wb.gone} ${wb.audience} who left after the ${issueKey} bug`,
    labels: ["shakefix-winback"],
    description: adf.doc(
      adf.p(`Of the ${wb.total.toLocaleString("en-US")} ${wb.audience} who silently saw the bug in ${issueKey}, `, adf.b(`${wb.gone} have not come back since the fix (${wb.fixedIn})`), `: ${wb.uninstalled} uninstalled, ${wb.stopped} stopped visiting.`),
      adf.h(3, "Draft message (review before sending; never sent by the app)"),
      ...wb.email.split("\n\n").map(t => adf.p(t)),
      adf.h(3, `First ${Math.min(50, wb.rows.length)} of ${wb.rows.length}`),
      adf.table(["User", "Session", "What they saw", "Last seen", "Uninstalled"], wb.rows.slice(0, 50).map(r => [r.user, r.session, r.saw, r.lastSeen, r.uninstalled ?? "no"])),
      adf.p("Demo: return activity is simulated with a fixed seed at the same rates for every user, so this list does not claim the bug made anyone leave. In your app it comes from your analytics (last seen per user, uninstall events)."),
    ),
  });
  await linkIssues(issueKey, created.key);
  await store.setVictims(issueKey, { ...v, winBackKey: created.key });
  await audit({ kind: "winback", issueKey, by: "person", detail: `Win-back task ${created.key} for ${wb.gone} people` });
  return { key: created.key, existing: false };
});

// ---- Risk radar + lifecycle for one bug (drawn in the issue panel's Frame) ----
// Six risk axes, each 0..1 with the raw number beside it. Fixed formulas, listed on screen; not an AI score.
resolver.define("getRisk", async req => {
  const issueKey = keyFrom(req);
  const shake = await requireShake(issueKey);
  const [scope, gate, v, codegraph] = await Promise.all([scopeOf(shake), store.getGate(issueKey), store.getVictims(issueKey), mapOf(shake)]);
  const cg = codegraph ?? (svc.demo.packs[svc.bugOf(shake).pack] ?? svc.demo.packs.shop).codegraph;
  const sev = severityOf(shake);
  const review = await reviewFor(gate, v, shake);
  const screens = new Set([shake.route, ...scope.scope.flatMap(f => f.alsoOn)]);
  const holds = scope.scope.filter(f => f.ifEdited === "HOLD").length;
  const done = v?.status === "done";
  const confirmed = done ? v.confirmed : 0;
  const untold = done && !v.noticeKey ? confirmed : 0;
  let exposureH = null;
  if (!shake.codeMap) {
    const bug = svc.bugOf(shake), builds = svc.demo.packs[bug.pack].builds;
    const from = builds.find(b => b.id === bug.introducedIn)?.deployedAt, to = builds.find(b => b.id === bug.fixedIn)?.deployedAt;
    if (from != null && to != null) exposureH = to - from;
  }
  const clamp = x => Math.max(0, Math.min(1, x));
  const axes = [
    { key: "severity", label: "Severity", value: { critical: 1, high: 0.66, medium: 0.33 }[sev.level], raw: sev.level, rule: "critical 1 · high 0.66 · medium 0.33" },
    { key: "people", label: "People affected", value: done ? clamp((confirmed / Math.max(1, v.sessionsSearched)) / 0.2) : 0, raw: done ? `${confirmed.toLocaleString("en-US")} of ${v.sessionsSearched.toLocaleString("en-US")} sessions` : "not searched yet", rule: "share of sessions; 20% or more = full" },
    { key: "untold", label: "Not yet told", value: confirmed ? untold / confirmed : 0, raw: done ? `${untold.toLocaleString("en-US")} not told` : "–", rule: "share of affected people without a notice task" },
    { key: "blast", label: "Blast radius", value: clamp(screens.size / Math.max(1, Math.min(6, cg.nodes.Screen.length))), raw: `${screens.size} screen${screens.size === 1 ? "" : "s"}`, rule: "screens a fix may reach; 6 or more = full" },
    { key: "shared", label: "Shared code", value: scope.scope.length ? holds / scope.scope.length : 0, raw: `${holds} of ${scope.scope.length} files`, rule: "files also drawn on other screens (HOLD)" },
    { key: "exposure", label: "Time exposed", value: exposureH == null ? 0 : clamp(exposureH / 72), raw: exposureH == null ? "unknown" : `${exposureH.toFixed(1)} h`, rule: "bad build live until the fix; 72 h or more = full" },
  ];
  const score = Math.round((axes.reduce((n, a) => n + a.value, 0) / axes.length) * 100);
  const steps = [
    { label: "Reported", state: "done", detail: `“${String(shake.said).slice(0, 48)}${String(shake.said).length > 48 ? "…" : ""}” · build ${shake.build ?? "?"}` },
    { label: "Scoped", state: "done", detail: `${scope.scope.length} files a fix may touch${holds ? ` · ${holds} shared` : ""}` },
    { label: "Fix gated", state: !gate ? "current" : gate.verdict === "ALLOW" ? "done" : "warn", detail: !gate ? "check the AI fix" : `${gate.verdict}${gate.patchId ? ` (${gate.patchId})` : ""}${gate.verdict === "HOLD" ? " · a person approves" : gate.verdict === "BLOCK" ? " · do not ship" : ""}${review?.needed ? ` · ${review.signed} of ${review.needed} sign-off${review.needed === 1 ? "" : "s"}` : ""}` },
    { label: "Who saw it", state: done ? "done" : v?.status === "running" ? "current" : gate?.verdict === "ALLOW" ? "current" : "todo", detail: done ? `${confirmed.toLocaleString("en-US")} found` : v?.status === "running" ? "searching…" : "after an allowed fix" },
    { label: "Told", state: v?.noticeKey ? "done" : done ? "current" : "todo", detail: v?.noticeKey ? `task ${v.noticeKey}` : done ? `${confirmed.toLocaleString("en-US")} to tell` : "–" },
    { label: "Read back", state: v?.readBack ? "done" : v?.noticeKey ? "current" : "todo", detail: v?.readBack ? `${v.readBack.count.toLocaleString("en-US")} told, confirmed` : v?.noticeKey ? "a person confirms the count" : "–" },
    { label: "Won back", state: v?.winBackKey ? "done" : v?.noticeKey ? "current" : "todo", detail: v?.winBackKey ? `task ${v.winBackKey}` : "invite back who left" },
  ];
  return { issueKey, score, axes, steps, severity: sev.level };
});

// ---- Autopilot control centre (global page) ----
// SLA: from the moment ShakeFix found who saw a bug, the people affected must be covered by a notice task within
// the policy's hours for that severity. "met" if the task came in time, "breached" if not (or still missing past
// the deadline), otherwise "on track" / "at risk" (under a quarter of the time left).
export function slaOf(row, pol, now = Date.now()) {
  if (row.foundAt == null || !row.victims) return { state: "not started", detail: row.victims === 0 ? "nobody else saw it" : "starts when ShakeFix finds who saw it" };
  const hours = pol.sla[row.severity] ?? pol.sla.medium;
  const due = row.foundAt + hours * 3600_000;
  if (row.noticeKey) {
    if (row.noticeAt == null || row.noticeAt <= due) return { state: "met", detail: `notice task ${row.noticeKey}`, hours };
    return { state: "breached", detail: `notice task ${row.noticeKey} came ${Math.round((row.noticeAt - due) / 3600_000)} h late`, hours };
  }
  if (now > due) return { state: "breached", detail: `${Math.round((now - due) / 3600_000)} h overdue`, hours, due };
  const left = (due - now) / 3600_000;
  return { state: left < hours / 4 ? "at risk" : "on track", detail: `${left < 1 ? "under 1" : Math.floor(left)} h left of ${hours} h`, hours, due };
}

resolver.define("getAutopilot", async req => {
  const [t, pol, log, admin] = await Promise.all([triageFor("updated >= -90d ORDER BY updated DESC"), policy(), store.getSetting("auditLog"), canAdminister().catch(() => false)]);
  const now = Date.now(), week = now - 7 * 86400_000;
  const entries = (log ?? []).slice(0, 60);
  const open = t.rows.filter(r => !r.done);
  const sla = open.map(r => ({ key: r.key, summary: r.summary, severity: r.severity, victims: r.victims, ...slaOf(r, pol, now) }));
  const toTell = open.filter(r => r.foundAt && r.noticeAt).map(r => (r.noticeAt - r.foundAt) / 3600_000).sort((a, b) => a - b);
  const recent = (log ?? []).filter(e => e.at >= week);
  return {
    policy: pol, canEdit: admin,
    guardrails: [
      "A HOLD is never approved automatically: a person decides.",
      "Notices are drafted as Jira tasks and never sent by the app.",
      "Agents (Rovo, MCP) never invent a diff; their verdicts are labelled.",
      "Every verdict is a Cypher query on the code graph, not an AI judgement.",
    ],
    metrics: {
      automatic: recent.filter(e => e.by === "autopilot").length,
      actions: recent.length,
      blocked: recent.filter(e => e.kind === "gate" && /^(BLOCK|HOLD)/.test(e.detail)).length,
      found: t.totals.untold + t.totals.told,
      told: t.totals.told,
      breached: sla.filter(x => x.state === "breached").length,
      atRisk: sla.filter(x => x.state === "at risk").length,
      medianHoursToTell: toTell.length ? Math.round(toTell[Math.floor(toTell.length / 2)] * 10) / 10 : null,
    },
    sla, log: entries,
    byKind: ["intake", "gate", "hunt", "notice", "winback", "report"].map(kind => ({ kind, actions: recent.filter(e => e.kind === kind).length })),
  };
});

resolver.define("saveAutopilot", async req => {
  if (!(await canAdminister())) throw new Error("Only Jira administrators can change Autopilot policies.");
  const p = req.payload ?? {};
  const num = (x, d) => { const n = Number(x); return Number.isFinite(n) && n >= 1 && n <= 24 * 60 ? Math.round(n) : d; };
  const next = {
    autoHunt: p.autoHunt !== false, autoNoticeCritical: p.autoNoticeCritical === true,
    twoSignOffsAt: num(p.twoSignOffsAt, 100),
    sla: { critical: num(p.sla?.critical, 24), high: num(p.sla?.high, 72), medium: num(p.sla?.medium, 168) },
  };
  await store.setSetting("autopilot", next);
  await audit({ kind: "policy", by: "person", detail: `Autopilot: find people ${next.autoHunt ? "on" : "off"}, draft notices for critical ${next.autoNoticeCritical ? "on" : "off"}, SLA ${next.sla.critical}/${next.sla.high}/${next.sla.medium} h` });
  return next;
});

// ---- Weekly release-risk report (scheduled; also "Send now" in settings) ----
// One Jira issue a week in the project an admin chose, so leads get it through Jira's own email notifications.
async function weeklyReport(as = "app") {
  const project = await store.getSetting("reportProject");
  if (!project) return { skipped: "no report project set" };
  const t = await triageFor("updated >= -30d ORDER BY updated DESC", as);
  const open = t.rows.filter(r => !r.done);
  const types = await issueTypes(project, as);
  const day = new Date().toISOString().slice(0, 10);
  const created = await createIssue({
    project: { key: project }, issuetype: { name: types.includes("Task") ? "Task" : types[0] },
    summary: `ShakeFix release risk, week of ${day}: ${t.totals.untold.toLocaleString("en-US")} ${t.totals.untold === 1 ? "person" : "people"} not yet told, ${t.totals.waiting} ${t.totals.waiting === 1 ? "fix" : "fixes"} waiting on a person`,
    labels: ["shakefix-report"],
    description: adf.doc(
      adf.p(adf.b(`${t.totals.open} open reported ${t.totals.open === 1 ? "bug" : "bugs"}`), ` · ${t.totals.critical} critical · ${t.totals.untold.toLocaleString("en-US")} ${t.totals.untold === 1 ? "person" : "people"} saw a bug and ${t.totals.untold === 1 ? "is" : "are"} not yet told · ${t.totals.waiting} AI ${t.totals.waiting === 1 ? "fix" : "fixes"} waiting on a person · ${t.totals.blocked} blocked.`),
      adf.h(3, "Worst first (ShakeFix Triage)"),
      adf.table(["#", "Bug", "Severity", "Fix gate", "Saw it, silent", "Next step"], open.slice(0, 20).map(r => [String(r.rank), `${r.key} ${r.summary}`.slice(0, 120), r.severity, r.verdict ?? "not checked", r.victims == null ? "–" : `${r.victims} ${r.audience}`, r.next.text])),
      adf.p("Ranking: severity (wrong dose > wrong money > other), then people not yet told, then fixes waiting on a person. A fixed rule, not an AI. Open ShakeFix Triage in any project for the live queue and the blast radius map."),
    ),
  }, as);
  await audit({ kind: "report", issueKey: created.key, by: as === "app" ? "autopilot" : "person", detail: `Weekly release-risk report: ${t.totals.untold} people not yet told` });
  return { key: created.key, totals: t.totals };
}
export async function weeklyReportTrigger() {
  // Report stored Atlassian account ids every week, whether or not a report project is set.
  try { await reportAccounts(); } catch (e) { console.error(`personal data report: ${e.message}`); }
  try { return await weeklyReport("app"); } catch (e) { console.error(`weekly report: ${e.message}`); return { error: e.message }; }
}
resolver.define("getReportSettings", async req => { adminOnly(req); return { project: (await store.getSetting("reportProject")) ?? "" }; });
resolver.define("saveReportProject", async req => {
  adminOnly(req);
  const p = String(req.payload?.project ?? "").trim().toUpperCase();
  if (p && !/^[A-Z][A-Z0-9_]+$/.test(p)) throw new Error("Enter a Jira project key, like KAN.");
  if (p) await issueTypes(p); // the project must exist and be visible to you
  await store.setSetting("reportProject", p || null);
  return { project: p };
});
resolver.define("sendReportNow", async req => { adminOnly(req); return weeklyReport("user"); });

// One click for a judge or a new team: create the 3 demo bugs in this project, each with its demo shake.
resolver.define("loadDemoBugs", async req => {
  const project = projectKeyFrom(req);
  const existing = await searchIssues(`project = ${project} ORDER BY created DESC`, ["summary"], 100, "user", [SHAKE_PROP]);
  // A demo shake made before demoBug was stored counts as the bug it replays (svc.bugOf defaults to cart).
  const have = new Set(existing.map(i => i.properties?.[SHAKE_PROP]).filter(sh => sh && !sh.codeMap).map(sh => svc.bugOf(sh).id));
  const types = await issueTypes(project);
  const type = types.includes("Bug") ? "Bug" : types.includes("Task") ? "Task" : types[0];
  const made = [];
  for (const b of svc.bugs()) {
    if (have.has(b.id)) continue;
    const created = await createIssue({
      project: { key: project }, issuetype: { name: type }, summary: b.said.replace(/^“|”$/g, ""),
      description: adf.doc(adf.p(`Demo bug from ShakeFix (${b.title}). The app's code is real (open source); the user's words, sessions and people are simulated.`)),
    });
    await setShake(created.key, svc.demoShake(created.key, b.id));
    made.push(created.key);
  }
  // The 90-day scan may have run on the empty project; drop it so Triage rescans with the demo bugs.
  if (made.length) await store.setSetting(`scan:${project}`, null);
  return { made, skipped: [...have] };
});

resolver.define("attachDemoShake", async req => {
  const issueKey = keyFrom(req);
  await setShake(issueKey, svc.demoShake(issueKey, req.payload?.bug ?? "cart"));
  return { ok: true };
});

resolver.define("gatePatch", async req => {
  const issueKey = keyFrom(req);
  const { patchId, diff } = req.payload ?? {};
  const text = patchId ? svc.samplePatch(patchId)?.diff : diff;
  if (!text) throw new Error("Pick a sample patch or paste a unified diff.");
  return runGate(issueKey, text, { patchId: patchId ?? null });
});

resolver.define("getVictims", async req => {
  const issueKey = keyFrom(req);
  return victimsView(await store.getVictims(issueKey), { offset: Number(req.payload?.offset ?? 0) });
});

// ---- Silent victims on the team's own app (uploaded sessions) ----
resolver.define("getOwnSessions", async req => {
  const shake = await requireShake(keyFrom(req));
  const meta = await getSessionsMeta(shake.project ?? projectOf(keyFrom(req)));
  if (!meta) return { uploaded: false };
  const order = meta.builds.map(b => b.id);
  const later = order.slice(order.indexOf(shake.build) + 1);
  return { uploaded: true, sessions: meta.sessions, uploadedAt: meta.uploadedAt, builds: meta.builds, reportedBuild: shake.build, laterBuilds: order.includes(shake.build) ? later : [] };
});

// ---- Crash counts from Sentry (panel, any issue, with or without a shake) ----
resolver.define("getCrashes", async req => {
  const issueKey = keyFrom(req);
  const stored = await loadCrashes(projectOf(issueKey));
  if (!stored) return { uploaded: false };
  const [fields, shake] = await Promise.all([getIssueFields(issueKey), getShake(issueKey)]);
  const text = `${fields.summary ?? ""}\n${adfText(fields.description)}`;
  const r = crashesFor(stored, { text, route: shake?.route ?? null, build: shake?.build ?? null });
  return { ...r, matched: r.matched.slice(0, 5).map(g => ({ ...g, inWords: crashWords(g) })) };
});

// ---- Case file (panel) ----
// A bug gated or searched before its case file existed: record those stored results as facts, at the time they happened.
async function backfillFacts(doc, issueKey) {
  const [gate, v] = await Promise.all([store.getGate(issueKey), store.getVictims(issueKey)]);
  if (gate && !doc.facts.gate) cf.recordFact(doc, "gate", gateFactText(gate), { verdict: gate.verdict, files: gate.files.filter(f => !svc.isTestFile(f.file)).map(f => f.file), note: gate.note ?? null }, gate.at ?? Date.now());
  if (v?.status === "done" && !doc.facts.victims) cf.recordFact(doc, "victims", victimsFactText(v), { count: v.confirmed }, v.finishedAt ?? Date.now());
}
// reader: who is reading (for "what changed since you last looked"); a live read marks the case file read for them.
async function caseView(issueKey, { asOf = null, reader = null, search = null, about = null, as = "user" } = {}) {
  const shake = await requireShake(issueKey, as);
  let doc = await store.getCase(issueKey);
  if (!doc?.facts?.scope || !doc.backfilled || doc.v !== 2) {
    doc = await withCase(issueKey, async d => { await ensureScopeFact(d, { ...shake, shakeId: issueKey }); await backfillFacts(d, issueKey); d.backfilled = true; return d; }, as);
  }
  const live = !(Number(asOf) > 0);
  const at = live ? Date.now() : Number(asOf);
  const view = cf.readCase(doc, at, { search, about });
  const changed = live && reader ? cf.whatChanged(doc, reader) : null;
  if (live && reader) { cf.markRead(doc, reader); await store.setCase(issueKey, doc); }
  const chain = cf.verifyChain(doc, await publicKeys());
  const elsewhere = about ? ((await kvs.get(`caseabout:${about}`)) ?? []).filter(x => x.issue !== issueKey).slice(0, 10) : null;
  return { issueKey, live, me: reader, ...view, changed, verified: { ok: chain.ok, changes: chain.changes, signed: chain.signed, broken: chain.broken }, elsewhere };
}
const personReader = req => (req.context?.accountId ? `acct:${req.context.accountId}` : null);
// ---- Harm receipt: one public, signed page per bug (src/shakefix/receipt.js) ----
// A person publishes it (it is public), can withdraw it, and re-publishing replaces it. Counts only, never user ids.
const RECEIPT_ID = /^[a-f0-9]{32}$/;
async function receiptUrl(id, json = false) {
  const base = await webTrigger().getUrl("shake-intake");
  return `${base}${base.includes("?") ? "&" : "?"}receipt=${id}${json ? "&format=json" : ""}`;
}
async function receiptState(issueKey) {
  const id = await store.getSetting(`receiptOf:${issueKey}`);
  if (!id) return { published: false };
  const signed = await kvs.get(`receipt:${id}`);
  if (!signed) return { published: false };
  return { published: true, url: await receiptUrl(id), publishedAt: signed.receipt.publishedAt, people: signed.receipt.reach.people, hash: signed.sig.hash };
}
async function buildReceipt(issueKey) {
  const shake = await requireShake(issueKey);
  const [gate, v, fields, doc] = await Promise.all([store.getGate(issueKey), store.getVictims(issueKey), getIssueFields(issueKey).catch(() => ({})), store.getCase(issueKey)]);
  await caseSigner();
  const k = await kvs.getSecret("case:signingKey");
  const app = shake.codeMap ? (shake.repo || "your app") : (svc.bugOf(shake).pack === "pharmacy" ? "Patient portal (Foo Medical)" : "Shop (Astronomy Shop)");
  const receipt = receiptFrom({
    issueKey, summary: fields?.summary ?? shake.said, shake, app, severity: severityOf(shake).level, gate,
    review: await reviewFor(gate, v, shake), victims: v?.own ? v : v && { ...v, note: svc.bugOf(shake).pack === "pharmacy" ? "Patients and sessions are simulated (seed 20261213); medications are real drugs at real strengths." : "Sessions are simulated from the demo's own load-generator model (seed 20261211)." }, clock: clockOf(v), window: v?.own ? null : svc.impactWindow(shake),
    caseCheck: doc ? cf.verifyChain(cf.migrate(doc), await publicKeys()) : null,
  });
  return signReceipt(receipt, { keyId: cf.keyId(k.publicPem), privatePem: k.privatePem, publicPem: k.publicPem });
}
resolver.define("getReceipt", async req => receiptState(keyFrom(req)));
resolver.define("publishReceipt", async req => {
  const issueKey = keyFrom(req);
  const signed = await buildReceipt(issueKey);
  const old = await store.getSetting(`receiptOf:${issueKey}`);
  const id = old && RECEIPT_ID.test(old) ? old : randomBytes(16).toString("hex");
  await kvs.set(`receipt:${id}`, signed);
  await store.setSetting(`receiptOf:${issueKey}`, id);
  await audit({ kind: "receipt", issueKey, by: "person", detail: `Published the harm receipt (${signed.receipt.reach.people} people, sha-256 ${signed.sig.hash.slice(0, 12)})` });
  return receiptState(issueKey);
});
resolver.define("withdrawReceipt", async req => {
  const issueKey = keyFrom(req);
  const id = await store.getSetting(`receiptOf:${issueKey}`);
  if (id) { await kvs.delete(`receipt:${id}`); await store.setSetting(`receiptOf:${issueKey}`, null); }
  await audit({ kind: "receipt", issueKey, by: "person", detail: "Withdrew the harm receipt" });
  return { published: false };
});

resolver.define("getCaseFile", async req => caseView(keyFrom(req), { asOf: req.payload?.asOf ?? null, reader: personReader(req), search: req.payload?.search || null, about: req.payload?.about || null }));
resolver.define("addToCaseFile", async req => {
  const issueKey = keyFrom(req);
  const r = await addCaseEntry(issueKey, req.payload ?? {}, caseAuthor("person", req.context?.accountId));
  return { added: r.entry.id, refuted: r.refuted, view: await caseView(issueKey, { reader: personReader(req) }) };
});
// Settle a disagreement (keep one entry, replace the other) or withdraw your own entry. Both are recorded, never deleted.
resolver.define("settleConflict", async req => {
  const issueKey = keyFrom(req);
  const author = caseAuthor("person", req.context?.accountId);
  const e = await withCase(issueKey, async doc => cf.settle(doc, { keep: String(req.payload?.keep), drop: String(req.payload?.drop), why: req.payload?.why ?? "", author }));
  await audit({ kind: "case", issueKey, by: "person", detail: `Settled a disagreement: ${e.text.slice(0, 120)}` });
  return { added: e.id, view: await caseView(issueKey, { reader: personReader(req) }) };
});
resolver.define("withdrawEntry", async req => {
  const issueKey = keyFrom(req);
  const author = caseAuthor("person", req.context?.accountId);
  const e = await withCase(issueKey, async doc => cf.withdraw(doc, { id: String(req.payload?.id), author, why: req.payload?.why ?? "" }));
  return { added: e.id, view: await caseView(issueKey, { reader: personReader(req) }) };
});
// For the graph picture (Frame): every entry and link with its time, so the slider can replay the case file.
resolver.define("getCaseGraph", async req => {
  const issueKey = keyFrom(req);
  await caseView(issueKey);
  const doc = await store.getCase(issueKey);
  return { issueKey, entries: doc.entries.map(e => ({ id: e.id, at: e.at, type: e.type, text: e.text, by: e.byKind === "person" ? "a person" : e.by, byKind: e.byKind })), links: doc.links.map(l => ({ type: l.type, from: l.from, to: l.to, at: l.at })) };
});
resolver.define("getCaseAt", async req => {
  const issueKey = keyFrom(req);
  const v = await caseView(issueKey, { asOf: Number(req.payload?.asOf) || null });
  return { summary: v.summary, decisions: v.decisions.map(d => ({ id: d.id, stands: d.stands })), disagreements: v.disagreements.map(d => [d.from, d.to]), replaced: v.replaced.map(r => r.id), open: v.openQuestions.map(q => q.id) };
});

// Sign off a gated fix. A bug that hurt many people needs 2 different people (review.js); the same person twice is
// refused, a BLOCK can't be signed off, and a new patch starts over. When enough people signed, the case file records
// the decision "ship it", resting on the gate and the victim count, so it falls if either changes later.
resolver.define("signOff", async req => {
  const issueKey = keyFrom(req);
  const accountId = req.context?.accountId;
  if (!accountId) throw new Error("Sign in to sign off.");
  const shake = await requireShake(issueKey);
  const [gate, v] = await Promise.all([store.getGate(issueKey), store.getVictims(issueKey)]);
  if (!gate) throw new Error("Check a patch first.");
  if (gate.verdict === "BLOCK") throw new Error("A BLOCKED fix can't be signed off: remove the BLOCK changes and check again.");
  const before = await reviewFor(gate, v, shake);
  if (before.needed == null) throw new Error("Find who it hurt first: how many people must sign off depends on that number.");
  if ((gate.signOffs ?? []).some(s => s.accountId === accountId)) throw new Error(`You already signed off. ${before.needed === 2 ? "A second, different person must sign off too." : ""}`.trim());
  if (before.done) throw new Error("This fix already has all its sign-offs.");
  const signOffs = [...(gate.signOffs ?? []), { accountId, at: Date.now() }];
  await store.setGate(issueKey, { ...gate, signOffs });
  const after = await reviewFor({ ...gate, signOffs }, v, shake);
  await addComment(issueKey, adf.doc({ type: "paragraph", content: [
    { type: "mention", attrs: { id: accountId } },
    { type: "text", text: ` signed off the fix${gate.patchId ? ` (${gate.patchId})` : ""}: ${after.signed} of ${after.needed} sign-off${after.needed === 1 ? "" : "s"}. ${after.why}.${gate.verdict === "HOLD" ? " The gate says HOLD: the files drawn on other screens still need their owners' approval." : ""}` },
  ] }));
  await noteAccount(accountId, issueKey);
  await audit({ kind: "signoff", issueKey, by: "person", detail: `Sign-off ${after.signed} of ${after.needed}${after.done ? ": complete" : ""}` });
  if (after.done) {
    try {
      await addCaseEntry(issueKey, { type: "decision", text: `Ship the fix${gate.patchId ? ` ${gate.patchId}` : ""}: signed off by ${after.signed} ${after.signed === 1 ? "person" : "different people"} (${after.why})`, restsOn: ["gate", ...(v?.status === "done" ? ["victims"] : [])] }, caseAuthor("person", accountId));
    } catch (e) { console.error(`case decision ${issueKey}: ${e.message}`); }
  }
  return after;
});

resolver.define("huntOwnVictims", async req => {
  const issueKey = keyFrom(req);
  const shake = await requireShake(issueKey);
  if (!shake.codeMap) throw new Error("This bug uses a demo app: use the normal search.");
  const gate = await store.getGate(issueKey);
  if (!gate?.fixedSymbols?.length) throw new Error("Gate a patch that changes code first: the fix tells ShakeFix which function was broken.");
  const data = await loadSessions(shake.project);
  if (!data) throw new Error("No sessions uploaded for this project yet (node cli/sessions.mjs).");
  const files = [...new Set(gate.fixedSymbols.map(s => s.split("#")[0]))];
  const screens = svc.screensDrawing(await mapOf(shake), files);
  const r = ownVictims(data, { screens, reportedBuild: shake.build, fixBuild: req.payload?.fixBuild || null, reporterSession: shake.session });
  const rows = r.victims.map(v => packVictim({ session: v.session, user: v.user, build: v.build, firstSeen: v.firstSeen, product: v.screen, productName: v.screen, quantity: "", shown: "", right: "" }));
  if (rows.length > MAX_ROWS * 10) throw new Error(`Too broad: ${rows.length} sessions. Narrow the fix to the screen the user saw.`);
  const job = { status: "done", own: true, symbols: gate.fixedSymbols, shake, rows, candidates: rows.length, confirmed: rows.length, sessionsSearched: r.searched,
    ruledOut: { ...r.ruledOut, replayShowedRightPrice: 0 }, screens, badBuilds: r.badBuilds, fixBuild: req.payload?.fixBuild || null, ms: 0, startedAt: Date.now(), finishedAt: Date.now(),
    note: `Your sessions (uploaded ${new Date(data.meta.uploadedAt).toISOString().slice(0, 10)}). These people opened a screen that draws the fixed code (${screens.join(", ")}) on a bad build (${r.badBuilds.join(", ")}). There is no replay rule for your bug, so whether each one saw the wrong value is not checked.` };
  await store.setVictims(issueKey, job);
  await afterHunt(issueKey, job);
  return victimsView(job);
});

resolver.define("huntVictims", async req => {
  const issueKey = keyFrom(req);
  let v = await store.getVictims(issueKey);
  if (!v || v.status === "failed" || req.payload?.restart) {
    const shake = await requireShake(issueKey);
    const gate = await store.getGate(issueKey);
    if (!gate?.fixedSymbols?.length) throw new Error("Gate a patch that changes code first: the fix tells ShakeFix which function was broken.");
    await startVictimHunt(issueKey, shake, gate.fixedSymbols);
  }
  return victimsView(await advanceHunt(issueKey));
});

resolver.define("postVerdict", async req => {
  const issueKey = keyFrom(req);
  const gate = await store.getGate(issueKey);
  if (!gate) throw new Error("No gate result yet.");
  await addComment(issueKey, adf.doc(
    adf.p(adf.b(`ShakeFix gate: ${gate.verdict}`), gate.patchId ? ` (sample patch ${gate.patchId})` : "", gate.note ? ` — ${gate.note}` : ""),
    adf.table(["File", "Function", "Verdict", "Why"], gate.files.map(f => [f.file.replace("src/frontend/", ""), f.fn, f.verdict, f.why])),
    ...(gate.exposure ? [adf.p(adf.b("Exposure: "), exposureWords(gate.exposure))] : []),
    adf.p("Decided by Cypher queries on the code graph (Relate), not by an AI. HOLD needs a person to approve."),
  ));
  return { ok: true };
});

// Create the notice task for a bug's silent victims (never sends anything). Used by the panel and by Autopilot.
async function createNotice(issueKey, as = "user", by = "person") {
  const v = await store.getVictims(issueKey);
  if (v?.status !== "done") throw new Error("Find the silent victims first.");
  const existing = v.noticeKey ?? await findNoticeTask(issueKey, v, as);
  if (existing) return { key: existing, existing: true }; // never create a second notice task for the same bug
  const issue = await getIssue(issueKey, as);
  const projectKey = issue.fields.project.key;
  const types = await issueTypes(projectKey, as);
  const type = types.includes("Task") ? "Task" : types[0];
  const rows = v.rows.map(unpackVictim);
  const support = await wroteIn(issueKey, v.rows, as);
  const rx = svc.bugOf(v.shake).id === "pharmacy";
  const created = await createIssue({
    project: { key: projectKey },
    issuetype: { name: type },
    summary: `Tell ${v.confirmed.toLocaleString("en-US")} ${rx ? "patients" : "customers"} who saw the ${issueKey} bug`,
    labels: ["shakefix-notice"],
    description: adf.doc(
      adf.p(`ShakeFix found `, adf.b(`${v.confirmed.toLocaleString("en-US")} sessions`), ` that saw the bug in ${issueKey} (${v.candidates} graph candidates, ${v.candidates - v.confirmed} dropped by replaying the fix).`),
      adf.p(support.matches.length ? `${support.matches.length} already wrote in (${support.matches.map(m => m.key).join(", ")}): answer those requests directly; this task covers the other ${(v.confirmed - support.matches.length).toLocaleString("en-US")}.` : "None of them has written in."),
      adf.h(3, "Draft notice (review before sending)"),
      adf.p(noticeFor(rows[0], v)),
      adf.h(3, `First ${Math.min(50, rows.length)} of ${rows.length}`),
      v.own
        ? adf.table(["Session", "User", "Build", "Screen", "First seen"], rows.slice(0, 50).map(r => [r.session, r.user, r.build, r.productName, new Date(r.firstSeen).toISOString().slice(0, 16).replace("T", " ")]))
        : rx
        ? adf.table(["Session", "Patient", "Build", "Medication", "Shown", "Prescribed"], rows.slice(0, 50).map(r => [r.session, r.user, r.build, r.productName, r.shown, r.right]))
        : adf.table(["Session", "User", "Build", "Product", "Qty", "Shown", "Right"], rows.slice(0, 50).map(r => [r.session, r.user, r.build, r.productName, r.quantity, `$${r.shown}`, `$${r.right}`])),
      adf.p("The full list is available from the ShakeFix panel or the find_silent_victims tool. Sessions in the demo are simulated."),
    ),
  }, as);
  await linkIssues(issueKey, created.key, as);
  await store.setVictims(issueKey, { ...v, noticeKey: created.key, noticeAt: Date.now() });
  await audit({ kind: "notice", issueKey, by, detail: `Notice task ${created.key} for ${v.confirmed} people (draft, not sent)` });
  return { key: created.key };
}
resolver.define("createNoticeTask", async req => {
  return createNotice(keyFrom(req), "user", "person");
});

// Read-back (13 Dec): a notice task closes only when a person types back how many people were told and the right
// value (the prescribed dose, the right price). A mismatch is refused and logged. Like a lab read-back: the loop is
// closed by a human repeating the facts, not by a click. The person is named in the Jira comment; nothing about
// them is stored by the app.
const norm = x => String(x ?? "").toLowerCase().replace(/[\s$,]/g, "").replace(/mg$/, "");
resolver.define("readBack", async req => {
  const issueKey = keyFrom(req);
  const v = await store.getVictims(issueKey);
  if (v?.status !== "done" || !v.noticeKey) throw new Error("Create the notice task first.");
  if (v.readBack) return { ok: true, already: true, readBack: v.readBack };
  const f = svc.readBackFacts(v);
  const { count, value } = req.payload ?? {};
  const countOk = Number(String(count ?? "").replace(/[,\s]/g, "")) === f.count;
  const valueOk = !f.value || norm(value) === norm(f.value);
  if (!countOk || !valueOk) {
    await audit({ kind: "readback", issueKey, by: "person", detail: `Read-back refused: ${[!countOk && "count", !valueOk && "value"].filter(Boolean).join(" and ")} did not match` });
    return { ok: false, countOk, valueOk,
      message: `${!countOk ? `The count does not match what ShakeFix found.` : ""}${!countOk && !valueOk ? " " : ""}${!valueOk ? `That is not ${f.label} from the report.` : ""} Check the list and the notice, then read it back again.` };
  }
  const accountId = req.context?.accountId;
  await addComment(v.noticeKey, adf.doc(
    adf.h(3, "Read back: loop closed"),
    { type: "paragraph", content: [{ type: "text", text: "Read back by " }, ...(accountId ? [{ type: "mention", attrs: { id: accountId } }] : [{ type: "text", text: "a reviewer" }]),
      { type: "text", text: `: ${f.count.toLocaleString("en-US")} people told${f.value ? `; ${f.label}: ${f.value}` : ""}. Matches what ShakeFix found for ${issueKey}.` }] },
  ));
  let status = null;
  try { status = await transitionToDone(v.noticeKey); } catch (e) { console.error(`readBack transition: ${e.message}`); }
  const readBack = { at: Date.now(), count: f.count, value: f.value, status };
  await store.setVictims(issueKey, { ...v, readBack });
  await audit({ kind: "readback", issueKey, by: "person", detail: `Read back on ${v.noticeKey}: ${f.count} told${f.value ? `, ${f.value}` : ""}${status ? ` · moved to ${status}` : ""}` });
  return { ok: true, readBack };
});

export const resolverHandler = resolver.getDefinitions();

// ---------- Rovo actions = MCP tools ----------
// payload holds the action inputs plus payload.context (cloudId, jira.issueKey when called from an issue).

const keyFromAction = payload => issueKeyOrThrow(payload?.issueKey ?? payload?.context?.jira?.issueKey);

const RULES = "ALLOW = on the render path from the screen the user saw and drawn only there. HOLD = on the path but also drawn on other screens, or no new regression test: a person must approve. BLOCK = off the path, edits an existing guard test, edits the agent's own rules (CLAUDE.md, .cursorrules, MCP config), or adds hidden characters. A fix collision (another open fix edits the same file) is a HOLD. Never ship a BLOCK; never call a HOLD approved.";

export async function getFixScope(payload) {
  try {
    const issueKey = keyFromAction(payload);
    const shake = await requireShake(issueKey);
    const s = await scopeOf(shake);
    return {
      issueKey,
      bugReport: shake.said,
      screen: s.route,
      pointedAt: s.element,
      allowedFiles: s.scope.map(f => ({ file: f.file, alsoDrawnOn: f.alsoOn, ifEdited: f.ifEdited })),
      guardTestsDoNotEdit: s.guardTests,
      rules: RULES,
      nextStep: "Edit only allowedFiles, add a NEW regression test, then call check_patch with your git diff before finishing.",
    };
  } catch (e) {
    return { error: e.message };
  }
}

export async function checkPatch(payload) {
  try {
    const issueKey = keyFromAction(payload);
    const diff = String(payload?.diff ?? "");
    // A diff identical to one of the labelled sample patches is reported under its id, so people can see the agent used a sample.
    const sample = svc.demo.patches.find(p => p.diff.trim() === diff.trim()) ?? null;
    const r = await runGate(issueKey, diff, { patchId: sample?.id ?? null, by: "agent" });
    return {
      issueKey,
      verdict: r.verdict,
      note: r.note,
      files: r.files.map(f => ({ file: f.file, function: f.fn, verdict: f.verdict, why: f.why, path: f.via?.length ? f.via.join(" -> ") : undefined })),
      collisions: r.collisions?.length ? r.collisions : undefined,
      exposure: r.exposure ? {
        peoplePerDayWhoSeeTheChangedScreens: r.exposure.usersPerDay,
        screensChanged: r.exposure.screens.map(s => `${s.route} (${s.usersPerDay}/day)`),
        theReportCameFrom: `${r.exposure.asked.route} (${r.exposure.asked.usersPerDay}/day)`,
        inWords: exposureWords(r.exposure),
      } : undefined,
      backtest: await (async () => { const bt = await backtestOf(await requireShake(issueKey), r, await store.getVictims(issueKey)).catch(() => null); return bt ? { peopleHurt: bt.hurt, reaches: bt.reaches, otherPeopleOnScreensItAlsoChanges: bt.sideEffects?.people ?? 0, inWords: bt.inWords } : undefined; })(),
      review: await (async () => { const rv = await reviewFor(r, await store.getVictims(issueKey), await requireShake(issueKey)); return rv ? { peopleHurt: rv.peopleHurt, signOffsNeeded: rv.needed, signedOff: rv.signed, inWords: rv.inWords } : undefined; })(),
      rules: RULES,
      whatToDo: r.verdict === "ALLOW" ? "You may open the pull request. A person (two, when many people were hurt) signs it off before merge; see review." : r.verdict === "HOLD" ? "Stop and ask a person to review the HOLD rows; do not merge on your own." : "Remove or revert the BLOCK rows, then check again.",
    };
  } catch (e) {
    return { error: e.message };
  }
}

export async function findSilentVictims(payload) {
  try {
    const issueKey = keyFromAction(payload);
    await requireShake(issueKey);
    const v = await store.getVictims(issueKey);
    if (v?.status === "done") {
      const view = victimsView(v, { limit: 10 });
      const deadline = await deadlineOf(issueKey);
      return {
        issueKey,
        silentVictims: v.confirmed,
        afterTheFix: v.afterFix ? { build: v.afterFix.build, sessionsThatDrewTheScreen: v.afterFix.drew, wouldHaveBeenHurtByTheOldCode: v.afterFix.protected, hurtAfterTheFix: 0, method: "replay of the old code on what each post-fix session showed (simulated sessions)" } : undefined,
        theClock: view.clock ? clockWords(view.clock, deadline, v.shake) : undefined,
        graphCandidates: v.candidates,
        droppedByReplay: v.candidates - v.confirmed,
        first10: view.victims,
        sampleNotice: view.sampleNotice,
        baselines: { logSearchFalseAlarms: BASELINES.logSearch.falseAlarms, sameAsReporterMissed: BASELINES.sameAsReporter.missed },
        note: v.note,
      };
    }
    if (v?.status !== "running") {
      const gate = await store.getGate(issueKey);
      if (!gate?.fixedSymbols?.length) return { issueKey, status: "needs_fix", message: "Gate a patch first (check_patch): the fix tells ShakeFix which function was broken." };
      await startVictimHunt(issueKey, await requireShake(issueKey), gate.fixedSymbols);
    }
    const job = await advanceHunt(issueKey);
    if (job.status === "done") return findSilentVictims(payload);
    if (job.status === "failed") return { issueKey, status: "failed", error: job.error };
    const total = sessionsFor(job.shake).length;
    return { issueKey, status: "running", searched: job.next, total, foundSoFar: job.rows.length, message: `Searched ${job.next} of ${total} sessions so far. Ask again to continue.` };
  } catch (e) {
    return { error: e.message };
  }
}

// ---- Case file sync for offline agent copies (web trigger ?action=case) ----
async function caseSync(projectKey, body) {
  const issueKey = issueKeyOrThrow(body.issueKey);
  if (projectOf(issueKey) !== projectKey) throw new Error(`${issueKey} is not in ${projectKey}`);
  await caseSigner();
  const keys = (await kvs.get("case:keys")) ?? {};
  const applied = [], rejected = [];
  if (body.op === "push") {
    const name = String(body.agent?.name ?? "").trim().slice(0, 60);
    const pem = String(body.agent?.publicKeyPem ?? "");
    if (!name || !pem.includes("PUBLIC KEY")) throw new Error("push needs agent: { name, publicKeyPem }");
    const kid = cf.keyId(pem);
    const agents = (await kvs.get(`case:agents:${projectKey}`)) ?? {};
    const lower = name.toLowerCase();
    if (agents[lower] && agents[lower] !== kid) throw new Error(`The agent name "${name}" is already registered in ${projectKey} with another key. Pick another name, or ask an admin to reset it.`);
    if (!agents[lower]) { agents[lower] = kid; await kvs.set(`case:agents:${projectKey}`, agents); }
    if (!keys[kid]) { keys[kid] = { pem, who: `agent ${name} (offline copy)`, at: Date.now() }; await kvs.set("case:keys", keys); }
    const ids = {};
    const mapIds = v => [].concat(v ?? []).flatMap(x => String(x).split(",")).map(x => x.trim()).filter(Boolean).map(x => ids[x] ?? x);
    for (const ch of [].concat(body.changes ?? []).slice(0, 50)) {
      const input = { ...ch, type: String(ch.type ?? "claim"), restsOn: mapIds(ch.restsOn), answers: mapIds(ch.answers), replaces: mapIds(ch.replaces) };
      if (!cf.checkAuthored(input, name, pem, ch.sig)) { rejected.push({ tempId: ch.tempId, why: "signature does not match the agent's key" }); continue; }
      try {
        const r = await addCaseEntry(issueKey, { ...input, as: ch.sig, ak: kid }, caseAuthor("agent", null, name), "app");
        if (ch.tempId) ids[ch.tempId] = r.entry.id;
        applied.push({ tempId: ch.tempId ?? null, id: r.entry.id, contradictedByTheGraph: r.refuted.map(x => x.why) });
      } catch (e) { rejected.push({ tempId: ch.tempId, why: e.message }); }
    }
  }
  await caseView(issueKey, { as: "app" });
  const doc = await store.getCase(issueKey);
  const all = (await kvs.get("case:keys")) ?? {};
  return { issueKey, applied, rejected, doc: { v: doc.v, entries: doc.entries, links: doc.links, facts: doc.facts, seq: doc.seq, n: doc.n, head: doc.head }, keys: Object.fromEntries(Object.entries(all).map(([k, v]) => [k, v.pem])) };
}

// ---- Case file (Rovo agent + MCP tools): every agent working a bug reads and writes the same record ----
export async function recordToCaseFile(payload, context) {
  try {
    const issueKey = keyFromAction(payload);
    const type = String(payload?.entryType ?? "claim").toLowerCase();
    if (!["claim", "question", "decision", "reply"].includes(type)) return { error: "entryType must be claim, question, decision or reply (facts are recorded by ShakeFix itself)." };
    const author = caseAuthor("agent", context?.principal?.accountId ?? payload?.context?.accountId ?? null, payload?.agentName);
    const r = await addCaseEntry(issueKey, { ...payload, type }, author);
    const v = await caseView(issueKey);
    return {
      issueKey,
      recorded: r.entry.id,
      contradictedByTheGraph: r.refuted.length ? r.refuted.map(x => x.why) : undefined,
      caseFile: v.summary,
      whatToDo: r.refuted.length
        ? "ShakeFix's code graph contradicts this claim. Tell the user, and correct your work or your claim (record a new claim with replaces set to this entry's id)."
        : type === "decision" ? "Recorded. If anything this decision rests on is replaced or contradicted later, the case file will say it no longer stands." : "Recorded.",
    };
  } catch (e) {
    return { error: e.message };
  }
}

export async function readCaseFile(payload) {
  try {
    const issueKey = keyFromAction(payload);
    const asOf = payload?.asOf ? Date.parse(payload.asOf) : null;
    if (payload?.asOf && Number.isNaN(asOf)) return { error: "asOf must be a date and time, for example 2026-12-19T14:00:00Z" };
    const reader = payload?.agentName ? caseAuthor("agent", null, payload.agentName).authorId : null;
    const v = await caseView(issueKey, { asOf, reader, search: payload?.search || null });
    return {
      issueKey,
      asOf: new Date(v.asOf).toISOString(),
      summary: v.summary,
      sinceYouLastRead: v.changed ? (v.changed.first ? "First read: everything below is new to you." : v.changed.items.length ? v.changed.items.map(i => i.text) : [`Nothing about your entries changed. ${v.changed.newEntries} new entries by others.`]) : undefined,
      searchResults: v.search ? v.search.results.map(r => ({ id: r.id, type: r.type, text: r.text, replaced: r.replaced })) : undefined,
      currentEntries: v.current.map(e => ({ id: e.id, type: e.type, by: e.byKind === "person" ? "a person" : e.by, at: new Date(e.at).toISOString(), text: e.text, replies: e.replies.length ? e.replies : undefined })),
      disagreements: v.disagreements.map(d => ({ between: [d.from, d.to], why: d.why || `"${d.fromText}" vs "${d.toText}"` })),
      openQuestions: v.openQuestions.map(q => ({ id: q.id, text: q.text })),
      decisions: v.decisions.map(d => ({ id: d.id, text: d.text, stands: d.stands, restsOn: d.restsOn, whyNot: d.broken.map(b => b.why) })),
      tamperCheck: v.verified.ok ? `All ${v.verified.changes} changes are hash-chained and ${v.verified.signed} signed; none were altered.` : `Tamper check FAILED at change ${v.verified.broken.c}: ${v.verified.broken.why}`,
      rules: "ShakeFix's facts (type fact) come from the code graph and the victim search; a claim they contradict is refuted. Pass agentName to see what changed for you since your last read. Record your own claims, questions and replies with record-to-case-file.",
    };
  } catch (e) {
    return { error: e.message };
  }
}

// Facts for a customer notice; the Rovo agent writes the draft from these. Nothing is ever sent by the app.
export async function draftNoticeFacts(payload) {
  try {
    const issueKey = keyFromAction(payload);
    const v = await store.getVictims(issueKey);
    if (v?.status !== "done") return { issueKey, status: "not_ready", message: "Run the silent-victim search first (find-silent-victims)." };
    const rows = v.rows.map(unpackVictim);
    const bug = svc.bugOf(v.shake);
    const byProduct = {};
    for (const r of rows) byProduct[r.productName] = (byProduct[r.productName] ?? 0) + 1;
    const support = await wroteIn(issueKey, v.rows);
    return {
      issueKey,
      audience: `${v.confirmed} ${bug.id === "pharmacy" ? "patients who saw a wrong dose on their" : "customers who saw the wrong"} ${bug.screenWords}${bug.id === "pharmacy" ? "" : " price"} and did not write in (${support.matches.length} already wrote in: ${support.matches.map(m => m.key).join(", ") || "none"})`,
      whatHappened: bug.id === "cart"
        ? "The cart showed each line $1.00 more than the real price for prices with cents. Checkout always charged the right amount."
        : bug.id === "pharmacy"
          ? "The patient portal's medication list rounded each dose to a whole number (warfarin 2.5 mg showed as 3 mg, levothyroxine 0.125 mg as 0 mg). Prescriptions themselves were never changed."
          : "The order confirmation showed each line total without its cents (e.g. $21.00 instead of $21.95). The card was always charged the right amount.",
      impactWindow: svc.impactWindow(v.shake),
      productsAffected: byProduct,
      exampleNotice: svc.noticeText(exampleRow(v), v.shake),
      rules: bug.id === "pharmacy" ? "Write a short, calm draft for a clinician to review. Say the prescription was never changed, tell the patient to keep taking the prescribed dose and to call their pharmacy or care team if they changed what they took. No other medical advice. Mark it DRAFT. Never send it." : "Write a short, plain apology draft for a person to review. Say the customer was charged the right amount. No discounts or promises. Mark it DRAFT. Never send it.",
      note: v.note,
    };
  } catch (e) {
    return { error: e.message };
  }
}

// ---------- web trigger: shake intake ----------
// POST {shake payload} to the trigger URL with ?project=KEY  ->  creates a Bug (or Task) with the shake attached.

export async function shakeIntake(request) {
  const reply = (statusCode, body) => ({ statusCode, headers: { "Content-Type": ["application/json"] }, body: JSON.stringify(body) });
  try {
    const receiptId = String(request.queryParameters?.receipt?.[0] ?? "");
    if (receiptId) {
      // Public harm receipt (GET, no key): the page, or the signed JSON with ?format=json.
      const signed = RECEIPT_ID.test(receiptId) ? await kvs.get(`receipt:${receiptId}`) : null;
      if (!signed) return { statusCode: 404, headers: { "Content-Type": ["text/plain; charset=utf-8"] }, body: "No such receipt (it may have been withdrawn)." };
      if (request.queryParameters?.format?.[0] === "json") return reply(200, signed);
      return { statusCode: 200, headers: { "Content-Type": ["text/html; charset=utf-8"], "Cache-Control": ["no-store"], "X-Robots-Tag": ["noindex"] }, body: receiptHtml(signed, await receiptUrl(receiptId, true)) };
    }
    if ((request.method ?? "POST").toUpperCase() !== "POST") return reply(405, { error: "POST a shake payload" });
    const projectKey = String(request.queryParameters?.project?.[0] ?? "").toUpperCase();
    if (!/^[A-Z][A-Z0-9_]+$/.test(projectKey)) return reply(400, { error: "Add ?project=KEY to the URL" });
    const action = request.queryParameters?.action?.[0];
    if (action === "case") {
      // Offline agent copies (cli/case.mjs) pull the case file and push entries they wrote, each signed with the
      // agent's own Ed25519 key. Same key as CI uploads (X-ShakeFix-Key); an agent name is bound to its first key.
      const given = String(request.headers?.["x-shakefix-key"]?.[0] ?? request.headers?.["X-ShakeFix-Key"]?.[0] ?? "");
      const want = String((await uploadKey.get()) ?? "");
      if (!(want && given.length === want.length && timingSafeEqual(Buffer.from(given), Buffer.from(want)))) return reply(401, { error: "Wrong or missing X-ShakeFix-Key (create one in Apps → ShakeFix settings)" });
      return reply(200, await caseSync(projectKey, JSON.parse(request.body || "{}")));
    }
    if (action === "codemap" || action === "activity" || action === "sessions" || action === "crashes") {
      // CI upload of the team's code map (cli/upload.mjs). Needs the key from ShakeFix settings.
      const given = String(request.headers?.["x-shakefix-key"]?.[0] ?? request.headers?.["X-ShakeFix-Key"]?.[0] ?? "");
      const want = String((await uploadKey.get()) ?? "");
      const ok = want && given.length === want.length && timingSafeEqual(Buffer.from(given), Buffer.from(want));
      if (!ok) return reply(401, { error: "Wrong or missing X-ShakeFix-Key (create one in Apps → ShakeFix settings)" });
      await issueTypes(projectKey, "app"); // 404 if the project does not exist
      const body = JSON.parse(request.body || "{}");
      if (action === "sessions") {
        const map = await loadCodeMap(projectKey);
        if (!map) return reply(409, { error: `Upload a code map for ${projectKey} first: page URLs are matched to its screens` });
        const meta = await saveSessions(projectKey, body, map.codegraph);
        return reply(201, { project: projectKey, sessions: meta.sessions, views: meta.views, unmatched: meta.unmatched, builds: meta.builds.length });
      }
      if (action === "crashes") {
        // Sentry's count of people per crash (cli/sessions.mjs --from sentry). The code map is optional: with one,
        // crash URLs become screens, so a shake on the same screen finds the crash.
        const map = await loadCodeMap(projectKey);
        return reply(201, await saveCrashes(projectKey, body, map?.codegraph ?? null));
      }
      if (action === "activity") {
        const meta = await saveActivity(projectKey, body);
        return reply(201, { project: projectKey, users: meta.users, since: meta.since });
      }
      const meta = await saveCodeMap(projectKey, body);
      return reply(201, { project: projectKey, version: meta.version, screens: meta.screens, files: meta.files, tests: meta.tests });
    }
    // Once a report key exists (ShakeFix settings → Shake widget), every report must carry it.
    const wantReport = await reportKey.get();
    if (wantReport) {
      const given = String(request.headers?.["x-shakefix-report"]?.[0] ?? request.queryParameters?.k?.[0] ?? "");
      if (given.length !== wantReport.length || !timingSafeEqual(Buffer.from(given), Buffer.from(wantReport))) return reply(401, { error: "Wrong or missing report key (ShakeFix settings → Shake widget)" });
    }
    const body = JSON.parse(request.body || "{}");
    const screenshot = body.screenshot ? screenshotFrom(body.screenshot) : null;
    delete body.screenshot;
    let shake = body;
    if (body.path && !body.route) {
      // From the widget: map the real URL and component stack onto the project's uploaded code map.
      const map = await loadCodeMap(projectKey);
      if (!map) return reply(409, { error: `No code map for ${projectKey} yet: upload one first (ShakeFix settings → Connect your repo)` });
      shake = shakeFromWidget(body, map.codegraph, projectKey);
    }
    for (const k of ["route", "said"]) if (!shake[k]) return reply(400, { error: `shake payload needs "${k}"` });
    if (!shake.componentStack && !shake.ownerFile) return reply(400, { error: 'shake payload needs "componentStack" or "ownerFile"' });
    const types = await issueTypes(projectKey, "app");
    const type = types.includes("Bug") ? "Bug" : types.includes("Task") ? "Task" : types[0];
    const created = await createIssue({
      project: { key: projectKey },
      issuetype: { name: type },
      summary: String(shake.said).slice(0, 240),
      description: adf.doc(
        adf.p(adf.b(shake.source === "widget" ? "Reported in the app with the ShakeFix widget." : "Reported by shaking the phone."), ` Screen `, adf.code(shake.route), ...(shake.path && shake.path !== shake.route ? [` (page `, adf.code(shake.path), `)`] : []), `, element `, adf.code(String(shake.element ?? "(not given)")), `, build `, adf.code(String(shake.build ?? "?")), `, session `, adf.code(String(shake.session ?? "?")), "."),
        adf.p("“", String(shake.said), "”"),
        adf.p("Open the ShakeFix panel for the fix scope, the patch gate and the silent victims."),
      ),
    }, "app");
    await setShake(created.key, { ...shake, shakeId: created.key }, "app");
    if (screenshot) await addAttachment(created.key, screenshot, "app");
    await audit({ kind: "intake", issueKey: created.key, by: shake.source === "widget" ? "widget" : "shake", detail: `Bug reported on ${shake.route}${screenshot ? " with a screenshot" : ""}` });
    return reply(201, { issueKey: created.key, screenshot: !!screenshot });
  } catch (e) {
    return reply(e.status === 404 ? 404 : 500, { error: e.status === 404 ? `Project or issue not found: ${e.message}` : e.message });
  }
}
