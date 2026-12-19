// Triage queue + dashboard numbers for every bug that carries a shake.
// The ranking is a fixed, readable rule (below), not an AI: severity first, then how fast the bug is still hurting
// people (the clock: people per hour while its bad build is live), then people not yet told, then fixes waiting on
// a person. Every number comes from the same stored gate and victim results the issue panel shows.
import * as svc from "./shakefix/service.js";

// Severity rules, as data. First match wins. Demo bugs match by their replay rule; a team's own bug
// (reported against its uploaded code map) matches by the screen route.
export const SEVERITY_RULES = [
  { level: "critical", chip: "a wrong dose", why: "Wrong medication dose shown to patients", rule: "roundDose", route: /medic|dose|prescri|pharm/i },
  { level: "high", chip: "a wrong amount", why: "Wrong amount of money shown", rule: ["ceil", "dropCents"], route: /cart|checkout|order|price|pay|bill/i },
  { level: "medium", chip: "other wrong info", why: "Wrong information on a screen", rule: null, route: /.*/ },
];
const WEIGHT = { critical: 3, high: 2, medium: 1 };

export function severityOf(shake) {
  const rule = shake?.codeMap ? null : svc.bugOf(shake).rule;
  for (const r of SEVERITY_RULES) {
    const byRule = rule && r.rule && [].concat(r.rule).includes(rule);
    const byRoute = !rule && r.route.test(shake?.route ?? "");
    if (byRule || byRoute) return { level: r.level, why: r.why };
  }
  return { level: "medium", why: SEVERITY_RULES.at(-1).why };
}

// What a person should do next on this bug.
function nextStep(gate, v, audience) {
  if (!gate) return { step: "gate", text: "Check the AI fix" };
  if (gate.verdict === "BLOCK") return { step: "rework", text: "Fix blocked: rework it" };
  if (gate.verdict === "HOLD") return { step: "approve", text: "A person must approve the fix" };
  if (!v || v.status === "none") return { step: "victims", text: "Find who else saw it" };
  if (v.status === "running") return { step: "running", text: "Finding who else saw it…" };
  if (v.status === "failed") return { step: "failed", text: "Victim search stopped: see the issue" };
  if (!v.noticeKey && v.confirmed > 0) return { step: "tell", text: `Tell ${v.confirmed.toLocaleString("en-US")} ${audience}` };
  if (v.noticeKey && !v.readBack && v.confirmed > 0) return { step: "readback", text: `Read back ${v.noticeKey}: confirm ${v.confirmed.toLocaleString("en-US")} told` };
  return { step: "done", text: v.noticeKey ? `Notice task ${v.noticeKey}` : "Nobody else saw it" };
}

// issues: [{ key, fields: { summary, status, created }, properties: { "shakefix-shake": shake } }]
// load(key) -> { gate, victims } from storage
// Where open bugs stand, stage by stage, and the stage holding the most of them (the bottleneck to clear first).
function pipelineOf(open) {
  const stages = [
    { key: "reported", label: "Reported", bugs: open.length, people: null },
    { key: "gated", label: "Fix checked", bugs: open.filter(r => r.verdict).length },
    { key: "allowed", label: "Fix allowed", bugs: open.filter(r => r.verdict === "ALLOW").length },
    { key: "found", label: "Who saw it found", bugs: open.filter(r => r.victims != null).length, people: open.reduce((n, r) => n + (r.victims ?? 0), 0) },
    { key: "told", label: "People told", bugs: open.filter(r => r.noticeKey).length, people: open.reduce((n, r) => n + (r.noticeKey ? r.victims ?? 0 : 0), 0) },
  ];
  const waiting = [
    { stage: "gated", bugs: open.filter(r => !r.verdict).length, action: "Check the AI fix on these bugs" },
    { stage: "allowed", bugs: open.filter(r => r.verdict && r.verdict !== "ALLOW").length, action: "A person approves or reworks these fixes" },
    { stage: "found", bugs: open.filter(r => r.verdict === "ALLOW" && r.victims == null).length, action: "Find who else saw these bugs" },
    { stage: "told", bugs: open.filter(r => r.victims && !r.noticeKey).length, action: `Create notice tasks: ${open.reduce((n, r) => n + r.untold, 0).toLocaleString("en-US")} people are waiting` },
  ];
  const bottleneck = waiting.filter(w => w.bugs).sort((a, b) => b.bugs - a.bugs || (b.stage === "told") - (a.stage === "told"))[0] ?? null;
  return { stages, waiting, bottleneck };
}

export async function triage(issues, load) {
  const shaken = issues.filter(i => i.properties?.["shakefix-shake"]);
  const rows = await Promise.all(shaken.map(async i => {
    const shake = i.properties["shakefix-shake"];
    const { gate, victims: v, clock = null } = await load(i.key);
    const rx = !shake.codeMap && svc.bugOf(shake).pack === "pharmacy";
    const audience = rx ? "patients" : "customers";
    const sev = severityOf(shake);
    const done = i.fields?.status?.statusCategory?.key === "done";
    const confirmed = v?.status === "done" ? v.confirmed : null;
    const untold = confirmed && !v.noticeKey ? confirmed : 0;
    return {
      key: i.key, summary: i.fields?.summary ?? "", status: i.fields?.status?.name ?? "", done,
      said: shake.said ?? "", route: shake.route ?? "", app: shake.codeMap ? (shake.repo || "your app") : (svc.bugOf(shake).pack === "pharmacy" ? "Patient portal (Foo Medical)" : "Shop (Astronomy Shop)"),
      severity: sev.level, severityWhy: sev.why, verdict: gate?.verdict ?? null, patchId: gate?.patchId ?? null,
      victims: confirmed, victimStatus: v?.status ?? "none", untold, audience, noticeKey: v?.noticeKey ?? null,
      // the clock: people per hour while the bad build was live; still ticking while the bug is live
      perHour: clock?.perHour ?? null, live: clock?.live ?? null, ifWaitsAWeek: clock?.ifWaitsAWeek ?? null,
      stillHurting: clock?.live ? clock.perHour : 0,
      next: nextStep(gate, v, audience), created: i.fields?.created ?? "",
      foundAt: v?.status === "done" ? v.finishedAt ?? null : null, noticeAt: v?.noticeAt ?? null, gateBy: gate?.by ?? null,
    };
  }));
  const open = rows.filter(r => !r.done);
  rows.sort((a, b) =>
    (a.done - b.done) ||
    (WEIGHT[b.severity] - WEIGHT[a.severity]) ||
    (b.stillHurting - a.stillHurting) ||
    (b.untold - a.untold) ||
    ((b.verdict === "HOLD") - (a.verdict === "HOLD")) ||
    String(a.created).localeCompare(String(b.created)));
  rows.forEach((r, n) => { r.rank = n + 1; });
  return {
    rows,
    totals: {
      open: open.length,
      untold: open.reduce((n, r) => n + r.untold, 0),
      told: rows.reduce((n, r) => n + (r.noticeKey ? r.victims ?? 0 : 0), 0),
      waiting: open.filter(r => r.verdict === "HOLD").length,
      blocked: open.filter(r => r.verdict === "BLOCK").length,
      critical: open.filter(r => r.severity === "critical").length,
      // the clock across the queue: people per hour still being hurt by live bugs, and the week's cost if nothing ships
      perHourLive: Math.round(open.reduce((s, r) => s + (r.stillHurting ?? 0), 0) * 10) / 10,
      ifWaitsAWeek: open.reduce((s, r) => s + (r.live ? r.ifWaitsAWeek ?? 0 : 0), 0),
    },
    pipeline: pipelineOf(open),
    bySeverity: ["critical", "high", "medium"].map(level => ({ level, bugs: open.filter(r => r.severity === level).length })).filter(x => x.bugs),
    people: open.filter(r => r.victims != null).map(r => [{ bug: r.key, kind: "told", people: r.victims - r.untold }, { bug: r.key, kind: "not yet told", people: r.untold }]).flat(),
    rules: SEVERITY_RULES.map(r => ({ level: r.level, why: r.why, chip: r.chip })),
    ranking: "Severity, then people per hour still seeing it (live bugs first), then people not yet told, then fixes waiting on a person, then oldest first.",
  };
}
