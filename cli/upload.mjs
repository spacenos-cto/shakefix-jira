#!/usr/bin/env node
// shakefix-connect: scan your Next.js / React TypeScript app into a code map and upload it to ShakeFix for Jira.
//   node cli/upload.mjs --repo . --project SHOP --url <ShakeFix web trigger URL> --key <upload key>
//   (or SHAKEFIX_URL / SHAKEFIX_KEY / SHAKEFIX_PROJECT in the environment; --dry-run prints the map summary only)
// The scan is static analysis with the TypeScript compiler (cli/scan.mjs): no code leaves your CI except the map of
// file names, component names, line ranges, routes and test ids. No source code is uploaded.
import { execSync } from "node:child_process";
import { scanApp } from "./scan.mjs";

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => {
  if (a.startsWith("--")) acc.push([a.slice(2), all[i + 1] && !all[i + 1].startsWith("--") ? all[i + 1] : true]);
  return acc;
}, []));
const repo = args.repo ?? process.env.GITHUB_WORKSPACE ?? ".";
const url = args.url ?? process.env.SHAKEFIX_URL;
const key = args.key ?? process.env.SHAKEFIX_KEY;
const project = String(args.project ?? process.env.SHAKEFIX_PROJECT ?? "").toUpperCase();
const git = cmd => { try { return execSync(`git ${cmd}`, { cwd: repo, stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { return ""; } };

const t0 = Date.now();
const { codegraph, appRoot } = scanApp({ repoRoot: repo, appRoot: args.app ? `${repo}/${args.app}` : undefined });
const n = codegraph.nodes;
const summary = { appRoot, screens: n.Screen.length, files: n.File.length, components: n.File.filter(f => f.kind === "component").length,
  tests: n.Test.length, functions: n.Symbol.length, bytes: JSON.stringify(codegraph).length, ms: Date.now() - t0 };
console.log(`ShakeFix code map: ${summary.screens} screens, ${summary.components} components, ${summary.tests} tests, ${summary.functions} functions (${Math.round(summary.bytes / 1024)} KB, ${summary.ms} ms)`);
for (const s of n.Screen) console.log(`  screen ${s.route}  ←  ${s.file}`);
if (args["dry-run"]) process.exit(0);
if (!url || !key || !/^[A-Z][A-Z0-9_]+$/.test(project)) {
  console.error("Need --url, --key and --project (or SHAKEFIX_URL, SHAKEFIX_KEY, SHAKEFIX_PROJECT). Get them in Jira: Apps → ShakeFix settings → Connect your repo.");
  process.exit(2);
}
const target = new URL(url);
target.searchParams.set("project", project);
target.searchParams.set("action", "codemap");
const res = await fetch(target, {
  method: "POST",
  headers: { "Content-Type": "application/json", "X-ShakeFix-Key": key },
  body: JSON.stringify({ codegraph, appRoot, repo: process.env.GITHUB_REPOSITORY ?? git("config --get remote.origin.url"), commit: process.env.GITHUB_SHA ?? git("rev-parse HEAD") }),
});
const text = await res.text();
console.log(res.status, text);
process.exit(res.ok ? 0 : 1);
