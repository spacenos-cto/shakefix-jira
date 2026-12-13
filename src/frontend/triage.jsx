// ShakeFix Triage: a project page in Jira. Every bug that carries a shake, ranked worst first by a fixed
// rule (severity, then people not yet told, then fixes waiting on a person), with the numbers a lead needs.
import React, { useEffect, useState, useCallback } from "react";
import ForgeReconciler, {
  Box, Button, ButtonGroup, DynamicTable, Inline, Link, Lozenge, SectionMessage, Spinner, Stack, Text, xcss, EmptyState, Frame, Tag, DonutChart, StackBarChart,
} from "@forge/react";
import { invoke, events } from "@forge/bridge";
import { askShakeFix, questionFor, rovoAvailable } from "./ask.js";
import { Badge, Card, PageHeader, Section, Stat, StatRow, SEV, VERDICT, fmt } from "./ui.jsx";

const ruleCard = xcss({ padding: "space.150", backgroundColor: "color.background.neutral.subtle", borderColor: "color.border", borderWidth: "border.width", borderStyle: "solid", borderRadius: "border.radius.200", minWidth: "260px" });
const NEXT = { tell: "removed", approve: "moved", rework: "removed", gate: "new", victims: "inprogress", running: "inprogress", failed: "removed", done: "success" };

function App() {
  const [t, setT] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState(null);
  const [mapKey, setMapKey] = useState(null);
  const [hasRovo, setHasRovo] = useState(false);
  useEffect(() => { rovoAvailable().then(setHasRovo); }, []);
  const showMap = key => { setMapKey(key); events.emit("SHAKEFIX_MAP", { key }); };
  const load = useCallback(() => invoke("getTriage").then(setT).catch(e => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);

  const loadDemo = async () => {
    setBusy(true); setError(null);
    try { const r = await invoke("loadDemoBugs"); setMade(r); await load(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  if (error && !t) return <SectionMessage appearance={/licence isn.t active/.test(error) ? "discovery" : "error"} title={/licence isn.t active/.test(error) ? "Start your ShakeFix subscription" : "ShakeFix could not load"}><Text>{error}</Text></SectionMessage>;
  if (!t) return <Inline space="space.100" alignBlock="center"><Spinner /><Text>Ranking every reported bug…</Text></Inline>;
  const { totals, rows } = t;

  return (
    <Stack space="space.300">
      <PageHeader
        title={`Every reported bug in ${t.project}, worst first`}
        description="Each fix is gated before it merges, and nobody who silently saw the bug is forgotten."
        actions={rows.length > 0 && <ButtonGroup><Button onClick={load}>Refresh</Button><Button appearance="subtle" onClick={loadDemo} isDisabled={busy}>Load the demo bugs</Button></ButtonGroup>}
      />

      <StatRow>
        <Stat label="Open reported bugs" value={fmt(totals.open)} sub="carry a shake or a report" look="brand" />
        <Stat label="People not yet told" value={fmt(totals.untold)} sub="saw a bug, no notice yet" look={totals.untold > 0 ? "alarm" : "good"} />
        <Stat label="Fixes waiting on a person" value={fmt(totals.waiting)} sub="HOLD: a person approves" look={totals.waiting > 0 ? "warn" : "neutral"} />
        <Stat label="Fixes blocked" value={fmt(totals.blocked)} sub="missed the reported screen" />
        <Stat label="People with a notice task" value={fmt(totals.told)} sub="drafted for review"  />
      </StatRow>

      {rows.length > 0 && (
        <Inline space="space.200" shouldWrap alignBlock="stretch">
          <Card title="Open bugs by severity" description="Fixed rule: a wrong dose, then a wrong amount, then other wrong info">
            <DonutChart data={t.bySeverity} colorAccessor="level" valueAccessor="bugs" labelAccessor="level" showMarkLabels height={220} width={320} />
          </Card>
          {t.people.length > 0 && (
            <Card title="People who saw each bug" description="Covered by a notice task vs not yet told">
              <StackBarChart data={t.people} xAccessor="bug" yAccessor="people" colorAccessor="kind" height={220} width={520} />
            </Card>
          )}
        </Inline>
      )}

      {rows.length === 0 ? (
        <Card>
          <EmptyState
            header="No reported bugs in this project yet"
            description="Bugs arrive from the shake widget in your app, from a bug reported in the ShakeFix panel, or load the 3 demo bugs to try it now: a patient portal and a shop, both real open-source apps."
            primaryAction={<Button appearance="primary" onClick={loadDemo} isDisabled={busy}>{busy ? "Creating 3 demo bugs…" : "Load the 3 demo bugs"}</Button>}
          />
        </Card>
      ) : (
        <Card title="Triage queue" description="Ranked by severity, then people not yet told, then fixes waiting on a person, then oldest first">
          <DynamicTable
            head={{ cells: ["#", "Bug", "Severity", "App", "Fix gate", "Saw it, silent", "Next step", ""].map(c => ({ key: c, content: c })) }}
            rows={rows.map(r => ({
              key: r.key,
              cells: [
                { key: "n", content: <Text weight="bold">{r.rank}</Text> },
                { key: "b", content: <Stack space="space.025"><Link href={`/browse/${r.key}`}>{r.key}</Link><Text size="small">{r.summary}</Text></Stack> },
                { key: "s", content: <Stack space="space.050" alignInline="start"><Badge appearance={SEV[r.severity]}>{r.severity}</Badge><Text size="small" color="color.text.subtle">{r.severityWhy}</Text></Stack> },
                { key: "a", content: <Text size="small">{r.app}</Text> },
                { key: "g", content: r.verdict ? <Badge appearance={VERDICT[r.verdict]}>{r.verdict}</Badge> : <Text size="small" color="color.text.subtlest">not checked</Text> },
                { key: "v", content: r.victims == null ? <Text size="small" color="color.text.subtlest">{r.victimStatus === "running" ? "searching…" : "–"}</Text> : <Text weight="bold">{fmt(r.victims)} {r.audience}</Text> },
                { key: "x", content: r.noticeKey ? <Link href={`/browse/${r.noticeKey}`}>{r.next.text}</Link> : <Badge appearance={NEXT[r.next.step] ?? "default"} bold={false}>{r.next.text}</Badge> },
                { key: "m", content: <ButtonGroup><Button spacing="compact" appearance={(mapKey ?? rows[0]?.key) === r.key ? "primary" : "default"} onClick={() => showMap(r.key)}>Map</Button>{hasRovo && <Button spacing="compact" appearance="subtle" onClick={() => askShakeFix(questionFor(r.key, r.next.step))}>Ask</Button>}</ButtonGroup> },
              ],
            }))}
          />
        </Card>
      )}

      {rows.length > 0 && <Frame resource="map" />}

      {made && <SectionMessage appearance="success" title={made.made.length ? `Created ${made.made.join(", ")}` : "The demo bugs are already here"}><Text>Open one. On a new issue, click the apps button next to the title (View app actions) → ShakeFix once; then follow the panel's tabs: scope, gate a fix, silent victims, who to call.</Text></SectionMessage>}
      {error && <SectionMessage appearance="error" title="Something went wrong"><Text>{error}</Text></SectionMessage>}

      <Section title="How the queue is ranked" note="A fixed rule you can read, not an AI">
        <Inline space="space.150" shouldWrap>
          {t.rules.map(r => (
            <Box key={r.level} xcss={ruleCard}>
              <Stack space="space.075">
                <Text size="small" weight="bold" color="color.text.subtlest">SEVERITY RULE</Text>
                <Inline space="space.075" alignBlock="center" shouldWrap>
                  <Text weight="bold">If</Text><Text>the bug shows</Text><Tag text={r.chip} color={r.level === "critical" ? "redLight" : r.level === "high" ? "yellowLight" : "greyLight"} />
                  <Text weight="bold">→</Text><Lozenge appearance={SEV[r.level]} isBold>{r.level}</Lozenge>
                </Inline>
              </Stack>
            </Box>
          ))}
        </Inline>
        <Inline space="space.075" alignBlock="center" shouldWrap>
          <Text weight="bold">Then</Text><Text>rank by</Text><Tag text="severity" /><Text>→</Text><Tag text="people not yet told" /><Text>→</Text><Tag text="fixes waiting on a person" /><Text>→</Text><Tag text="oldest first" />
        </Inline>
      </Section>
    </Stack>
  );
}

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
