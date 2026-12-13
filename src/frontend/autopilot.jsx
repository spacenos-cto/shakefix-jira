// ShakeFix Autopilot: the control centre a release manager or compliance lead opens. What ShakeFix does on its own,
// the guardrails it can never cross, SLA deadlines for telling the people affected, and an audit log of every action.
// v2 layout: masthead → SLA spotlight (only if something is breached / at risk) → tiles → guardrails | policies → SLA → charts → audit.
import React, { useEffect, useState, useCallback } from "react";
import ForgeReconciler, {
  Box, Button, DynamicTable, Icon, Inline, Link, Lozenge, SectionMessage, Spinner, Stack, Text, Textfield, Toggle,
  Label, BarChart, Tag, DonutChart, xcss,
} from "@forge/react";
import { invoke } from "@forge/bridge";
import { Badge, Card, PageHeader, Panel, Spotlight, Stat, StatRow } from "./ui.jsx";

const fmt = n => (n == null ? "–" : Number(n).toLocaleString("en-US"));
const SLA = { met: "success", "on track": "inprogress", "at risk": "moved", breached: "removed", "not started": "default" };
const SLA_ICON = { met: "check-circle", "on track": "refresh", "at risk": "warning", breached: "error", "not started": "info" };
const SEV = { critical: "removed", high: "moved", medium: "default" };
const BY = { autopilot: "new", agent: "discovery", person: "default", widget: "inprogress", shake: "inprogress" };
const when = t => new Date(t).toISOString().slice(0, 16).replace("T", " ");
const half = xcss({ flexGrow: 1, flexBasis: "0", minWidth: "320px" });
const slaField = xcss({ minWidth: "140px", flexGrow: 1, flexBasis: "0" });

function Policies({ policy, canEdit, onSaved }) {
  const [p, setP] = useState(policy);
  const [msg, setMsg] = useState(null);
  const [error, setError] = useState(null);
  const save = async () => {
    setError(null); setMsg(null);
    try { setP(await invoke("saveAutopilot", p)); setMsg("Saved. Every change is written to the audit log."); onSaved(); } catch (e) { setError(e.message); }
  };
  const sla = k => <Textfield name={`sla-${k}`} defaultValue={String(p.sla[k])} isDisabled={!canEdit} onChange={e => setP({ ...p, sla: { ...p.sla, [k]: e.target.value } })} />;
  return (
    <Card kicker="YOU DECIDE" title="Autopilot policies" description="What ShakeFix may do on its own. Every change is written to the audit log."
      actions={!canEdit && <Inline space="space.050" alignBlock="center"><Icon glyph="lock" label="" size="small" /><Text size="small" color="color.text.subtle">Admins only</Text></Inline>}>
      <Stack space="space.200">
        <Panel>
          <Inline space="space.100" alignBlock="center"><Toggle id="autoHunt" isChecked={p.autoHunt} isDisabled={!canEdit} onChange={() => setP({ ...p, autoHunt: !p.autoHunt })} /><Label labelFor="autoHunt">When a fix is allowed, find everyone who saw the bug automatically</Label></Inline>
        </Panel>
        <Panel>
          <Inline space="space.100" alignBlock="center"><Toggle id="autoNotice" isChecked={p.autoNoticeCritical} isDisabled={!canEdit} onChange={() => setP({ ...p, autoNoticeCritical: !p.autoNoticeCritical })} /><Label labelFor="autoNotice">For critical bugs, draft the notice task as soon as the people are found (never sent)</Label></Inline>
        </Panel>
        <Stack space="space.025"><Text weight="bold">SLA deadlines (hours)</Text><Text size="small" color="color.text.subtle">Time to cover the people affected with a notice task, from the moment they are found</Text></Stack>
        <Inline space="space.150" shouldWrap>
          {[["critical", "removed"], ["high", "moved"], ["medium", "default"]].map(([k, a]) => (
            <Box key={k} xcss={slaField}><Stack space="space.050" alignInline="start"><Badge appearance={a}>{k}</Badge>{sla(k)}</Stack></Box>
          ))}
        </Inline>
        {canEdit ? <Inline><Button appearance="primary" onClick={save}>Save policies</Button></Inline> : <Text size="small">Only Jira administrators can change policies.</Text>}
        {msg && <SectionMessage appearance="success"><Text>{msg}</Text></SectionMessage>}
        {error && <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>}
      </Stack>
    </Card>
  );
}

function App() {
  const [a, setA] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback(() => invoke("getAutopilot").then(setA).catch(e => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  if (error && !a) return <SectionMessage appearance={/licence isn.t active/.test(error) ? "discovery" : "error"} title={/licence isn.t active/.test(error) ? "Start your ShakeFix subscription" : "Autopilot could not load"}><Text>{error}</Text></SectionMessage>;
  if (!a) return <Inline space="space.100" alignBlock="center"><Spinner /><Text>Loading the control centre…</Text></Inline>;
  const m = a.metrics;
  const slaCounts = ["met", "on track", "at risk", "breached"].map(state => ({ state, bugs: a.sla.filter(x => x.state === state).length })).filter(x => x.bugs);
  const urgent = a.sla.find(x => x.state === "breached") ?? a.sla.find(x => x.state === "at risk");
  return (
    <Stack space="space.300">
      <PageHeader
        eyebrow="SHAKEFIX AUTOPILOT · ALL PROJECTS · LAST 90 DAYS"
        title="Your release control centre"
        description="What ShakeFix does on its own, the guardrails it never crosses, your deadlines for telling the people affected, and a record of every action."
        actions={<Button iconBefore="refresh" onClick={load}>Refresh</Button>}
      />

      {urgent && (
        <Spotlight
          tone={urgent.state === "breached" ? "danger" : "warning"}
          icon={SLA_ICON[urgent.state]}
          kicker={`SLA ${urgent.state.toUpperCase()} · ${urgent.severity.toUpperCase()}`}
          title={`${urgent.key}: ${fmt(urgent.victims)} people still to be covered by a notice`}
          body={`${urgent.summary} · ${urgent.hours ? `${urgent.hours} h · ` : ""}${urgent.detail}`}
          action={<Link href={`/browse/${urgent.key}`}>{`Open ${urgent.key}`}</Link>}
        />
      )}

      <StatRow>
        <Stat look="brand" icon="dashboard" label="Actions this week" value={fmt(m.actions)} sub={`${fmt(m.automatic)} by Autopilot`} />
        <Stat icon="cross-circle" label="Risky AI edits stopped" value={fmt(m.blocked)} sub="BLOCK or HOLD this week" />
        <Stat icon="people-group" label="People found" value={fmt(m.found)} sub={`${fmt(m.told)} covered by a notice`} />
        <Stat label="SLA breached" value={fmt(m.breached)} sub={`${fmt(m.atRisk)} at risk`} look={m.breached ? "alarm" : "good"} />
        <Stat icon="recent" label="Median found → notice" value={m.medianHoursToTell == null ? "–" : `${m.medianHoursToTell} h`} sub="time to cover the people affected" />
      </StatRow>

      <Inline space="space.200" shouldWrap alignBlock="start">
        <Box xcss={half}>
          <Card kicker="LOCKED" title="Guardrails" description="Always on. No setting, admin or agent can turn these off." accent="success">
            <Stack space="space.100">
              {a.guardrails.map(g => (
                <Panel key={g}>
                  <Inline space="space.100" alignBlock="center"><Icon glyph="lock" label="Locked" size="small" /><Text>{g}</Text></Inline>
                </Panel>
              ))}
            </Stack>
          </Card>
        </Box>
        <Box xcss={half}><Policies policy={a.policy} canEdit={a.canEdit} onSaved={load} /></Box>
      </Inline>

      <Card kicker="DEADLINES" title="SLA: telling the people affected" description="Each open bug with people found, its deadline and status">
        <DynamicTable
          head={{ cells: ["Bug", "Severity", "People", "Deadline", "Status"].map(c => ({ key: c, content: c })) }}
          rows={a.sla.map(x => ({ key: x.key, cells: [
            { key: "b", content: <Stack space="space.0"><Link href={`/browse/${x.key}`}>{x.key}</Link><Text size="small">{x.summary}</Text></Stack> },
            { key: "s", content: <Badge appearance={SEV[x.severity]}>{x.severity}</Badge> },
            { key: "p", content: <Text weight="bold">{fmt(x.victims)}</Text> },
            { key: "d", content: <Text size="small">{x.hours ? `${x.hours} h · ${x.detail}` : x.detail}</Text> },
            { key: "t", content: <Inline space="space.050" alignBlock="center"><Icon glyph={SLA_ICON[x.state] ?? "info"} label="" size="small" /><Badge appearance={SLA[x.state]}>{x.state}</Badge></Inline> },
          ] }))}
        />
      </Card>

      <Inline space="space.200" shouldWrap alignBlock="stretch">
        {slaCounts.length > 0 && <Card kicker="HEALTH" title="SLA status of open bugs" description="Met, on track, at risk or breached"><DonutChart data={slaCounts} colorAccessor="state" valueAccessor="bugs" labelAccessor="state" showMarkLabels height={220} width={320} /></Card>}
        <Card kicker="ACTIVITY" title="Actions this week" description="By kind: gate, hunt, notice, report, intake"><BarChart data={a.byKind} xAccessor="kind" yAccessor="actions" height={220} width={480} /></Card>
      </Inline>

      <Card kicker="RECORD" title="Audit log" description="Every automatic, agent and person action ShakeFix took: newest first, last 300 kept"
        actions={<Lozenge>{`${a.log.length} entries`}</Lozenge>}>
        <DynamicTable
          rowsPerPage={15}
          head={{ cells: ["When (UTC)", "Who", "What", "Issue", "Detail"].map(c => ({ key: c, content: c })) }}
          rows={a.log.map((e, i) => ({ key: `e${i}`, cells: [
            { key: "w", content: <Text size="small" color="color.text.subtle">{when(e.at)}</Text> },
            { key: "b", content: <Badge appearance={BY[e.by] ?? "default"} bold={false}>{e.by}</Badge> },
            { key: "k", content: <Tag text={e.kind} /> },
            { key: "i", content: e.issueKey ? <Link href={`/browse/${e.issueKey}`}>{e.issueKey}</Link> : <Text>–</Text> },
            { key: "d", content: <Text size="small">{e.detail}</Text> },
          ] }))}
          emptyView={<Text>No actions yet. Report a bug or check a fix and it appears here.</Text>}
        />
      </Card>
    </Stack>
  );
}

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
