// Review weight = people hurt. A fix for a bug that hurt many people needs more than one person to sign it off.
// Fixed, readable rule (no AI): a critical bug, or 100+ people hurt (the threshold is an Autopilot policy), needs 2
// sign-offs from 2 different people; otherwise 1. Until the victim search has run, the count is not known yet.
// Shared by the Jira app (panel, Rovo/MCP, lifecycle) and the Bitbucket merge check (PR approvals).
export const DEFAULT_TWO_AT = 100;

export function reviewNeeded({ peopleHurt = null, severity = null, twoAt = DEFAULT_TWO_AT }) {
  const n = x => Number(x).toLocaleString("en-US");
  if (severity === "critical") return { needed: 2, why: peopleHurt == null ? "a critical bug (a wrong dose): 2 people sign off" : `a critical bug (a wrong dose) that hurt ${n(peopleHurt)} people: 2 people sign off` };
  if (peopleHurt == null) return { needed: null, why: "the number of people hurt is counted after the victim search" };
  if (peopleHurt >= twoAt) return { needed: 2, why: `${n(peopleHurt)} people were hurt (${n(twoAt)} or more): 2 people sign off` };
  return { needed: 1, why: peopleHurt === 0 ? "nobody else was hurt: 1 person signs off" : `${n(peopleHurt)} people were hurt (fewer than ${n(twoAt)}): 1 person signs off` };
}

// signOffs: [{ accountId, at }] (Jira) or the number of approvals (Bitbucket).
export function reviewOf({ peopleHurt = null, severity = null, twoAt = DEFAULT_TWO_AT, signOffs = [] }) {
  const r = reviewNeeded({ peopleHurt, severity, twoAt });
  const signed = Array.isArray(signOffs) ? new Set(signOffs.map(s => s.accountId)).size : Number(signOffs) || 0;
  const done = r.needed != null && signed >= r.needed;
  const inWords = r.needed == null
    ? `Sign-offs: decided after the victim search (${r.why}).`
    : `${signed} of ${r.needed} sign-off${r.needed === 1 ? "" : "s"} (${r.why}).`;
  return { peopleHurt, needed: r.needed, signed, done, why: r.why, inWords };
}
