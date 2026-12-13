// ShakeFix Autopilot: the control centre a release manager or compliance lead opens. What ShakeFix does on its own,
// the guardrails it can never cross, SLA deadlines for telling the people affected, and an audit log of every action.
import React, { useEffect, useState, useCallback } from "react";
import ForgeReconciler, {
  Box, Button, ButtonGroup, DynamicTable, Heading, Inline, Link, Lozenge, SectionMessage, Spinner, Stack, Text, Textfield, Toggle,
  Label, xcss, BarChart, Tag, DonutChart,
} from "@forge/react";
import { invoke } from "@forge/bridge";

const fmt = n => (n == null ? "–" : Number(n).toLocaleString("en-US"));
const card = xcss({ padding: "space.200", borderColor: "color.border", borderWidth: "border.width", borderStyle: "solid", borderRadius: "border.radius.200", backgroundColor: "elevation.surface.raised" });
const tile = xcss({ padding: "space.150", backgroundColor: "color.background.neutral", borderRadius: "border.radius.200", minWidth: "170px" });
const alarm = xcss({ padding: "space.150", backgroundColor: "color.background.danger", borderRadius: "border.radius.200", minWidth: "170px" });
const good = xcss({ padding: "space.150", backgroundColor: "color.background.success", borderRadius: "border.radius.200", minWidth: "170px" });
const SLA = { met: "success", "on track": "inprogress", "at risk": "moved", breached: "removed", "not started": "default" };
const SEV = { critical: "removed", high: "moved", medium: "default" };
const BY = { autopilot: "new", agent: "discovery", person: "default", widget: "inprogress", shake: "inprogress" };
const when = t => new Date(t).toISOString().slice(0, 16).replace("T", " ");

function Stat({ label, value, sub, look }) {
  return (
    <Box xcss={look === "alarm" ? alarm : look === "good" ? good : tile}>
      <Stack space="space.050"><Text size="small">{label}</Text><Heading size="large">{value}</Heading>{sub && <Text size="small" color="color.text.subtlest">{sub}</Text>}</Stack>
    </Box>
  );
}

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
    <Box xcss={card}>
      <Stack space="space.150">
        <Heading size="small">Autopilot policies</Heading>
        <Inline space="space.100" alignBlock="center"><Toggle id="autoHunt" isChecked={p.autoHunt} isDisabled={!canEdit} onChange={() => setP({ ...p, autoHunt: !p.autoHunt })} /><Label labelFor="autoHunt">When a fix is allowed, find everyone who saw the bug automatically</Label></Inline>
        <Inline space="space.100" alignBlock="center"><Toggle id="autoNotice" isChecked={p.autoNoticeCritical} isDisabled={!canEdit} onChange={() => setP({ ...p, autoNoticeCritical: !p.autoNoticeCritical })} /><Label labelFor="autoNotice">For critical bugs, draft the notice task as soon as the people are found (never sent)</Label></Inline>
        <Text weight="bold">SLA: hours to cover the people affected with a notice task, from the moment they are found</Text>
        <Inline space="space.150" shouldWrap>
          <Stack space="space.050"><Lozenge appearance="removed" isBold>critical</Lozenge>{sla("critical")}</Stack>
          <Stack space="space.050"><Lozenge appearance="moved" isBold>high</Lozenge>{sla("high")}</Stack>
          <Stack space="space.050"><Lozenge isBold>medium</Lozenge>{sla("medium")}</Stack>
        </Inline>
        {canEdit ? <ButtonGroup><Button appearance="primary" onClick={save}>Save policies</Button></ButtonGroup> : <Text size="small">Only Jira administrators can change policies.</Text>}
        {msg && <SectionMessage appearance="success"><Text>{msg}</Text></SectionMessage>}
        {error && <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>}
      </Stack>
    </Box>
  );
}

function App() {
  const [a, setA] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback(() => invoke("getAutopilot").then(setA).catch(e => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  if (error && !a) return <SectionMessage appearance={/ShakeFix Pro/.test(error) ? "discovery" : "error"} title={/ShakeFix Pro/.test(error) ? "ShakeFix Pro" : "Autopilot could not load"}><Text>{error}</Text></SectionMessage>;
  if (!a) return <Inline space="space.100" alignBlock="center"><Spinner /><Text>Loading the control centre…</Text></Inline>;
  const m = a.metrics;
  const slaCounts = ["met", "on track", "at risk", "breached"].map(state => ({ state, bugs: a.sla.filter(x => x.state === state).length })).filter(x => x.bugs);
  return (
    <Stack space="space.300">
      <Stack space="space.050">
        <Heading size="medium">Your release control centre</Heading>
        <Text>What ShakeFix does on its own, the guardrails it never crosses, your deadlines for telling the people affected, and a record of every action. Across all projects, last 90 days.</Text>
      </Stack>

      <Inline space="space.150" shouldWrap>
        <Stat label="Actions this week" value={fmt(m.actions)} sub={`${fmt(m.automatic)} by Autopilot`} />
        <Stat label="Risky AI edits stopped" value={fmt(m.blocked)} sub="BLOCK or HOLD this week" look={m.blocked ? "good" : undefined} />
        <Stat label="People found" value={fmt(m.found)} sub={`${fmt(m.told)} covered by a notice`} />
        <Stat label="SLA breached" value={fmt(m.breached)} sub={`${fmt(m.atRisk)} at risk`} look={m.breached ? "alarm" : "good"} />
        <Stat label="Median found → notice" value={m.medianHoursToTell == null ? "–" : `${m.medianHoursToTell} h`} sub="time to cover the people affected" />
      </Inline>

      <Inline space="space.200" shouldWrap alignBlock="start">
        <Box xcss={card}><Stack space="space.100">
          <Heading size="small">Guardrails (always on)</Heading>
          {a.guardrails.map(g => <Inline key={g} space="space.100" alignBlock="center"><Lozenge appearance="success" isBold>locked</Lozenge><Text>{g}</Text></Inline>)}
        </Stack></Box>
        <Policies policy={a.policy} canEdit={a.canEdit} onSaved={load} />
      </Inline>

      <Inline space="space.200" shouldWrap alignBlock="start">
        {slaCounts.length > 0 && <Box xcss={card}><DonutChart data={slaCounts} colorAccessor="state" valueAccessor="bugs" labelAccessor="state" title="SLA status of open bugs" showMarkLabels height={240} /></Box>}
        <Box xcss={card}><BarChart data={a.byKind} xAccessor="kind" yAccessor="actions" title="Actions this week, by kind" height={240} /></Box>
      </Inline>

      <Stack space="space.100">
        <Heading size="medium">SLA: telling the people affected</Heading>
        <DynamicTable
          head={{ cells: ["Bug", "Severity", "People", "Deadline", "Status"].map(c => ({ key: c, content: c })) }}
          rows={a.sla.map(x => ({ key: x.key, cells: [
            { key: "b", content: <Stack space="space.0"><Link href={`/browse/${x.key}`}>{x.key}</Link><Text size="small">{x.summary}</Text></Stack> },
            { key: "s", content: <Lozenge appearance={SEV[x.severity]} isBold>{x.severity}</Lozenge> },
            { key: "p", content: <Text>{fmt(x.victims)}</Text> },
            { key: "d", content: <Text size="small">{x.hours ? `${x.hours} h · ${x.detail}` : x.detail}</Text> },
            { key: "t", content: <Lozenge appearance={SLA[x.state]} isBold>{x.state}</Lozenge> },
          ] }))}
        />
      </Stack>

      <Stack space="space.100">
        <Heading size="medium">Audit log</Heading>
        <Text size="small" color="color.text.subtlest">Every automatic, agent and person action ShakeFix took: newest first, last 300 kept.</Text>
        <DynamicTable
          head={{ cells: ["When (UTC)", "Who", "What", "Issue", "Detail"].map(c => ({ key: c, content: c })) }}
          rows={a.log.map((e, i) => ({ key: `e${i}`, cells: [
            { key: "w", content: <Text size="small">{when(e.at)}</Text> },
            { key: "b", content: <Lozenge appearance={BY[e.by] ?? "default"}>{e.by}</Lozenge> },
            { key: "k", content: <Tag text={e.kind} /> },
            { key: "i", content: e.issueKey ? <Link href={`/browse/${e.issueKey}`}>{e.issueKey}</Link> : <Text>–</Text> },
            { key: "d", content: <Text size="small">{e.detail}</Text> },
          ] }))}
          emptyView={<Text>No actions yet. Report a bug or check a fix and it appears here.</Text>}
        />
      </Stack>
    </Stack>
  );
}

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
