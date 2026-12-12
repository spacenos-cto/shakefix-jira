// Teamwork Graph (TWG) context for "who to call". Read-only, always as the signed-in user (TWG has no app-identity
// reads), with curated queries only (no raw Cypher). Every call is named <company>_<operation> as TWG requires.
// TWG reports some failures as HTTP 200 with `errors` or as empty lists, so every answer carries `notes` and the
// panel says "incomplete" instead of "nobody".
import * as apiNs from "@forge/api";

const pick = (ns, name) => ns[name] ?? ns.default?.[name];
const asUser = () => pick(apiNs, "asUser")();

export const userAri = accountId => `ari:cloud:identity::user/${accountId}`;
export const issueAri = (cloudId, issueId) => `ari:cloud:jira:${cloudId}:issue/${issueId}`;

async function twg(cloudId, operationName, query, variables, notes) {
  try {
    const res = await asUser().requestTeamworkGraph(query, variables, operationName, null, { "X-Query-Context": `ari:cloud:platform::site/${cloudId}` });
    const json = await res.json();
    if (json.errors?.length) notes.push(`${operationName}: ${json.errors[0].message.slice(0, 140)}`);
    return json.data ?? null;
  } catch (e) {
    notes.push(`${operationName}: ${e.message.slice(0, 140)}`);
    return null;
  }
}
const nodes = conn => (conn?.edges ?? []).map(e => e?.node).filter(Boolean);

const Q_TEAMS = `query shakefix_userTeams($u: ID!) {
  atlassianUserInTeams(userId: $u, first: 5) { edges { node { ... on AtlassianTeam { id displayName profileUrl } } } }
}`;
const Q_MEMBERS = `query shakefix_teamMembers($t: ID!) {
  atlassianTeamMembers(teamAri: $t, first: 10) { edges { node { ... on AtlassianUser { accountId name } } } }
}`;
const Q_WORK = `query shakefix_userWork($u: ID!) {
  atlassianUserWorkItems(userId: $u, roles: [ASSIGNED, UPDATED], since: "P30D", first: 25) {
    edges { node { ... on JiraWorkItem { key summary status { name statusCategory { key } } } } }
  }
}`;
const Q_ISSUE = `query shakefix_bugContext($w: ID!) {
  related: jiraWorkItemHierarchy(id: $w, first: 10) { edges { node { ... on JiraWorkItem { key summary status { name } } } } }
  dev: jiraWorkItemDevelopmentArtifacts(id: $w, first: 10) {
    edges { node { __typename ... on ExternalPullRequest { title url status displayId author { name } } } }
  }
}`;

// One person: their teams (with teammates as backups) and how much open work they carry right now.
async function person(cloudId, accountId, notes) {
  const [t, w] = await Promise.all([
    twg(cloudId, "shakefix_userTeams", Q_TEAMS, { u: userAri(accountId) }, notes),
    twg(cloudId, "shakefix_userWork", Q_WORK, { u: userAri(accountId) }, notes),
  ]);
  const teams = nodes(t?.atlassianUserInTeams).map(x => ({ id: x.id, name: x.displayName, url: x.profileUrl }));
  const backups = [];
  if (teams[0]) {
    const m = await twg(cloudId, "shakefix_teamMembers", Q_MEMBERS, { t: teams[0].id }, notes);
    for (const u of nodes(m?.atlassianTeamMembers)) if (u.accountId && u.accountId !== accountId) backups.push({ accountId: u.accountId, name: u.name });
  }
  const work = nodes(w?.atlassianUserWorkItems);
  const open = work.filter(x => x.status?.statusCategory?.key !== "done");
  return { accountId, teams, backups: backups.slice(0, 3), openCount: open.length, open: open.slice(0, 3).map(x => ({ key: x.key, summary: x.summary, status: x.status?.name })) };
}

// Context for the bug and for each owner ShakeFix would call. owners: [{accountId, name}] (deduplicated).
export async function teamworkContext({ cloudId, issueId, owners }) {
  const notes = [];
  if (!cloudId) return { available: false, notes: ["No site id in this context."] };
  const [bug, ...people] = await Promise.all([
    twg(cloudId, "shakefix_bugContext", Q_ISSUE, { w: issueAri(cloudId, issueId) }, notes),
    ...owners.map(o => person(cloudId, o.accountId, notes)),
  ]);
  const pullRequests = nodes(bug?.dev).filter(n => n.__typename === "ExternalPullRequest")
    .map(p => ({ title: p.title, url: p.url, status: p.status, id: p.displayId, author: p.author?.name ?? null }));
  return {
    available: true,
    source: "Teamwork Graph (curated queries, read as you)",
    related: nodes(bug?.related).map(x => ({ key: x.key, summary: x.summary, status: x.status?.name })),
    pullRequests,
    people: people.map((p, i) => ({ ...p, name: owners[i].name })),
    notes,
  };
}
