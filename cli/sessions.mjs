#!/usr/bin/env node
// Send your app's sessions to ShakeFix for Jira, so "who else saw the bug?" works on your own app.
//   node cli/sessions.mjs --file views.csv --builds builds.csv --project SHOP --url <web trigger URL> --key <upload key>
// views.csv: page views exported from your analytics (PostHog, Segment, GA4, your logs), one row per view:
//   session,user,at,path,build
//   s_81f2,u_00231,2026-12-13T15:09:00Z,/health-record/medications,5.2.19+dose-in-list
// builds.csv: your releases in any order:
//   id,deployedAt
//   5.2.19+dose-in-list,2026-12-13T14:00:00Z
// ShakeFix maps each URL to a screen of your uploaded code map and keeps only session id, user id, build, first time
// seen and the screens opened. Send internal user ids, not emails (the upload refuses emails). --dry-run sends nothing.
// Straight from an analytics export instead of a CSV (see cli/adapters.mjs for the shapes read):
//   node cli/sessions.mjs --from posthog --file events.json   (PostHog events export, $pageview events)
//   node cli/sessions.mjs --from otel    --file traces.json   (OTLP/JSON traces with url + session attributes)
//   node cli/sessions.mjs --from sentry  --file events.json   (Sentry events: request.url, release, user.id, replay id)
//   node cli/sessions.mjs --from sentry  --file issues.json   (Sentry issues list: only the crash counts, no page views)
// With --from sentry, ShakeFix also sends how many people each crash hit (Sentry's own userCount from an issues list,
// or distinct user ids counted here from error events), so a crash bug in Jira shows its count. User ids stay here.
// Without --builds, each build's first sighting in the export is taken as its deploy time.
import { readFileSync } from "node:fs";
import { ADAPTERS, buildsFromViews, crashesFromSentry } from "./adapters.mjs";

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => {
  if (a.startsWith("--")) acc.push([a.slice(2), all[i + 1] && !all[i + 1].startsWith("--") ? all[i + 1] : true]);
  return acc;
}, []));
const url = args.url ?? process.env.SHAKEFIX_URL;
const key = args.key ?? process.env.SHAKEFIX_KEY;
const project = String(args.project ?? process.env.SHAKEFIX_PROJECT ?? "").toUpperCase();

function csv(file, need) {
  const [head, ...lines] = readFileSync(file, "utf8").split(/\r?\n/).filter(l => l.trim());
  const cols = head.split(",").map(c => c.trim());
  for (const n of need) if (!cols.includes(n)) { console.error(`${file}: the first line must name the columns ${need.join(",")}`); process.exit(2); }
  return lines.map(l => { const c = l.split(","); return Object.fromEntries(cols.map((n, i) => [n, (c[i] ?? "").trim()])); });
}
if (!args.file) { console.error("Need --file views.csv (session,user,at,path,build), or --from posthog|otel|sentry --file export.json"); process.exit(2); }
if (args.from && !ADAPTERS[args.from]) { console.error(`--from must be one of ${Object.keys(ADAPTERS).join(", ")}`); process.exit(2); }
const text = readFileSync(args.file, "utf8");
const views = args.from ? ADAPTERS[args.from](text, { buildProp: args["build-prop"] ?? null }) : csv(args.file, ["session", "user", "at", "path", "build"]);
const crashes = args.from === "sentry" ? crashesFromSentry(text) : [];
if (args.from && !views.length && !crashes.length) { console.error(`No page views${args.from === "sentry" ? " or crashes" : ""} found in ${args.file} for --from ${args.from} (see cli/adapters.mjs for the fields read).`); process.exit(1); }
const builds = args.builds ? csv(args.builds, ["id", "deployedAt"]) : args.from ? buildsFromViews(views) : [];
if (views.length) console.log(`ShakeFix sessions: ${views.length} page views, ${new Set(views.map(v => v.session)).size} sessions, ${builds.length} builds`);
if (crashes.length) {
  console.log(`ShakeFix crashes: ${crashes.length} Sentry issues, ${crashes.reduce((n, c) => n + c.users, 0)} people in all (${crashes.some(c => c.counted === "sentry") ? "Sentry's own count" : "distinct user ids in the events"})`);
  for (const c of crashes.slice(0, 5)) console.log(`  ${c.shortId ?? c.id}  ${c.users} people, ${c.events} events  ${c.title.slice(0, 70)}`);
}
if (args["dry-run"]) process.exit(0);
if (!url || !key || !/^[A-Z][A-Z0-9_]+$/.test(project)) {
  console.error("Need --url, --key and --project (or SHAKEFIX_URL, SHAKEFIX_KEY, SHAKEFIX_PROJECT). Get them in Jira: Apps → ShakeFix settings → Connect your repo.");
  process.exit(2);
}
async function send(action, body) {
  const target = new URL(url);
  target.searchParams.set("project", project);
  target.searchParams.set("action", action);
  const res = await fetch(target, { method: "POST", headers: { "Content-Type": "application/json", "X-ShakeFix-Key": key }, body: JSON.stringify(body) });
  console.log(action, res.status, await res.text());
  return res.ok;
}
let ok = true;
if (views.length) ok = (await send("sessions", { views, builds })) && ok;
if (crashes.length) ok = (await send("crashes", { crashes })) && ok;
process.exit(ok ? 0 : 1);
