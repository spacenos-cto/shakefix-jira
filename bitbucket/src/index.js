// ShakeFix merge check for Bitbucket Cloud.
// On every push to a pull request (and again on merge) it runs the SAME scope gate as ShakeFix for Jira:
//   1. the Jira issue key comes from the PR title or branch (e.g. "KAN-1: fix cart line"),
//   2. the shake travels with the branch as .shakefix/<KEY>.json (written when the bug is triaged),
//   3. the PR diff is gated by Relate + Cypher: ALLOW passes; HOLD and BLOCK fail with the reason and the code path.
// PRs that name no shaken bug are not gated (the check passes and says so).
import * as apiNs from "@forge/api";
import * as svc from "./shakefix/service.js";
import { reviewOf } from "./shakefix/review.js";

const pick = (ns, name) => ns[name] ?? ns.default?.[name];
const asApp = () => pick(apiNs, "asApp")();
const route = (...a) => pick(apiNs, "route")(...a);

const KEY = /\b([A-Z][A-Z0-9_]+-\d+)\b/;
const short = f => f.replace(/^src\/frontend\//, "");

async function bb(r, { text = false } = {}) {
  const res = await asApp().requestBitbucket(r, { headers: { Accept: text ? "text/plain" : "application/json" } });
  const body = await res.text();
  if (!res.ok) {
    const e = new Error(`Bitbucket ${res.status}: ${body.slice(0, 200)}`);
    e.status = res.status;
    throw e;
  }
  return text ? body : JSON.parse(body);
}

// Pure: turn a gate result into the merge check's answer (tested offline in test/check.mjs).
// review: from reviewOf() with the PR's approvals; null when the shake file carries no people count.
export function toCheckResult(issueKey, gate, review = null) {
  const lines = gate.files.map(f => `${f.verdict} ${short(f.file)} (${f.fn}): ${f.why}${f.via?.length ? ` · path ${f.via.map(short).join(" → ")}` : ""}`);
  const head = gate.verdict === "ALLOW"
    ? `ShakeFix ALLOW for ${issueKey}: every change is on the path from the screen the user saw, plus a new regression test.`
    : gate.verdict === "HOLD"
      ? `ShakeFix HOLD for ${issueKey}: a person must approve. ${gate.note ?? "Some files are also drawn on other screens."}`
      : `ShakeFix BLOCK for ${issueKey}: remove the BLOCK changes and push again.`;
  const waiting = gate.verdict === "ALLOW" && review?.needed && !review.done;
  const reviewLine = review?.needed ? `Review weight: ${review.signed} of ${review.needed} approval${review.needed === 1 ? "" : "s"} (${review.why}).` : null;
  return { success: gate.verdict === "ALLOW" && !waiting, message: [waiting ? `ShakeFix waits for approvals on ${issueKey}: ${reviewLine}` : head, ...(waiting ? [head] : reviewLine ? [reviewLine] : []), ...lines].join("\n").slice(0, 1500) };
}

export async function run(event) {
  try {
    const ws = event?.workspace?.uuid, repo = event?.repository?.uuid, id = event?.pullrequest?.id;
    if (!ws || !repo || !id) return { success: true, message: "ShakeFix: no pull request in this event, nothing to gate." };
    const pr = await bb(route`/2.0/repositories/${ws}/${repo}/pullrequests/${id}`);
    const issueKey = (pr.title.match(KEY) ?? pr.source?.branch?.name?.toUpperCase().match(KEY) ?? [])[1];
    if (!issueKey) return { success: true, message: "ShakeFix: this pull request names no Jira bug (e.g. KAN-1 in the title), so it is not gated." };
    let shake;
    try {
      shake = await bb(route`/2.0/repositories/${ws}/${repo}/src/${pr.source.commit.hash}/.shakefix/${issueKey}.json`);
    } catch (e) {
      if (e.status === 404) return { success: true, message: `ShakeFix: no shake file .shakefix/${issueKey}.json on this branch, so ${issueKey} is not gated.` };
      throw e;
    }
    const diff = await bb(route`/2.0/repositories/${ws}/${repo}/pullrequests/${id}/diff`, { text: true });
    const gate = svc.checkPatch({ ...shake, shakeId: issueKey }, diff);
    console.log(`PR ${id} ${issueKey}: ${gate.verdict} in ${gate.ms} ms`);
    // Review weight = people hurt: the shake file can carry peopleHurt (and severity); approvals come from the PR.
    const approvals = (pr.participants ?? []).filter(p => p.approved).length;
    const review = shake.peopleHurt != null || shake.severity ? reviewOf({ peopleHurt: shake.peopleHurt ?? null, severity: shake.severity ?? null, signOffs: approvals }) : null;
    return toCheckResult(issueKey, gate, review);
  } catch (e) {
    console.error(`merge check failed: ${e.message}`);
    // Fail closed: if the gate cannot run, a person has to look.
    return { success: false, message: `ShakeFix could not check this pull request (${e.message.slice(0, 200)}). Ask a person to review it.` };
  }
}
