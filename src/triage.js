// Triage queue + dashboard numbers for every bug that carries a shake.
// The ranking is a fixed, readable rule (below), not an AI: severity first, then people not yet told,
// then fixes waiting on a person. Every number comes from the same stored gate and victim results the
// issue panel shows.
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
  return { step: "done", text: v.noticeKey ? `Notice task ${v.noticeKey}` : "Nobody else saw it" };
}

// issues: [{ key, fields: { summary, status, created }, properties: { "shakefix-shake": shake } }]
// load(key) -> { gate, victims } from storage
export async function triage(issues, load) {
  const shaken = issues.filter(i => i.properties?.["shakefix-shake"]);
  const rows = await Promise.all(shaken.map(async i => {
    const shake = i.properties["shakefix-shake"];
    const { gate, victims: v } = await load(i.key);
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
      next: nextStep(gate, v, audience), created: i.fields?.created ?? "",
    };
  }));
  const open = rows.filter(r => !r.done);
  rows.sort((a, b) =>
    (a.done - b.done) ||
    (WEIGHT[b.severity] - WEIGHT[a.severity]) ||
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
    },
    rules: SEVERITY_RULES.map(r => ({ level: r.level, why: r.why, chip: r.chip })),
    ranking: "Severity, then people not yet told, then fixes waiting on a person, then oldest first.",
  };
}
