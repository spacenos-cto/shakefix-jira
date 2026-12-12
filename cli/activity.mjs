#!/usr/bin/env node
// Send return activity to ShakeFix for Jira, for "Win them back", after a fix ships.
//   node cli/activity.mjs --file activity.csv --project SHOP --since "2026-12-14 16:29" --url <web trigger URL> --key <upload key>
// activity.csv, from your analytics (one row per user you have data for):
//   user,seenSinceFix,uninstalled,lastSeen
//   u00231,false,true,2026-12-13 15:09
// Send internal user ids only: no names or emails (the upload refuses anything that looks like an email).
// --dry-run prints the counts and sends nothing.
import { readFileSync } from "node:fs";

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => {
  if (a.startsWith("--")) acc.push([a.slice(2), all[i + 1] && !all[i + 1].startsWith("--") ? all[i + 1] : true]);
  return acc;
}, []));
const url = args.url ?? process.env.SHAKEFIX_URL;
const key = args.key ?? process.env.SHAKEFIX_KEY;
const project = String(args.project ?? process.env.SHAKEFIX_PROJECT ?? "").toUpperCase();
if (!args.file) { console.error("Need --file activity.csv (user,seenSinceFix,uninstalled,lastSeen)"); process.exit(2); }

const truthy = v => /^(1|true|yes|y)$/i.test(String(v ?? "").trim());
const [head, ...lines] = readFileSync(args.file, "utf8").split(/\r?\n/).filter(l => l.trim());
const cols = head.split(",").map(c => c.trim());
const at = name => cols.indexOf(name);
if (at("user") < 0) { console.error("The first line must name the columns: user,seenSinceFix,uninstalled,lastSeen"); process.exit(2); }
const users = lines.map(l => {
  const c = l.split(",");
  return { user: c[at("user")]?.trim(), seenSinceFix: truthy(c[at("seenSinceFix")]), uninstalled: truthy(c[at("uninstalled")]), lastSeen: c[at("lastSeen")]?.trim() ?? "" };
});
const gone = users.filter(u => !u.seenSinceFix || u.uninstalled).length;
console.log(`ShakeFix activity: ${users.length} users, ${gone} not seen since the fix or uninstalled`);
if (args["dry-run"]) process.exit(0);
if (!url || !key || !/^[A-Z][A-Z0-9_]+$/.test(project)) {
  console.error("Need --url, --key and --project (or SHAKEFIX_URL, SHAKEFIX_KEY, SHAKEFIX_PROJECT). Get them in Jira: Apps → ShakeFix settings → Connect your repo.");
  process.exit(2);
}
const target = new URL(url);
target.searchParams.set("project", project);
target.searchParams.set("action", "activity");
const res = await fetch(target, { method: "POST", headers: { "Content-Type": "application/json", "X-ShakeFix-Key": key }, body: JSON.stringify({ since: args.since ?? "", users }) });
console.log(res.status, await res.text());
process.exit(res.ok ? 0 : 1);
