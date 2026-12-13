// ShakeFix Triage: a project page in Jira. Every bug that carries a shake, ranked worst first by a fixed
// rule (severity, then people not yet told, then fixes waiting on a person), with the numbers a lead needs.
import React, { useEffect, useState, useCallback } from "react";
import ForgeReconciler, {
  Box, Button, ButtonGroup, DynamicTable, Heading, Inline, Link, Lozenge, SectionMessage, Spinner, Stack, Text, xcss, EmptyState, Frame, Tag, DonutChart, StackBarChart,
} from "@forge/react";
import { invoke, events } from "@forge/bridge";
import { askShakeFix, questionFor, rovoAvailable } from "./ask.js";

const fmt = n => Number(n ?? 0).toLocaleString("en-US");
const tile = xcss({ padding: "space.150", backgroundColor: "color.background.neutral", borderRadius: "border.radius", minWidth: "160px" });
const hot = xcss({ padding: "space.150", backgroundColor: "color.background.danger", borderRadius: "border.radius", minWidth: "160px" });
const ruleCard = xcss({ padding: "space.150", borderColor: "color.border", borderWidth: "border.width", borderStyle: "solid", borderRadius: "border.radius.200", minWidth: "260px" });
const chartBox = xcss({ padding: "space.100", borderColor: "color.border", borderWidth: "border.width", borderStyle: "solid", borderRadius: "border.radius.200", width: "340px" });
const chartBoxWide = xcss({ padding: "space.100", borderColor: "color.border", borderWidth: "border.width", borderStyle: "solid", borderRadius: "border.radius.200", width: "520px" });
const SEV = { critical: "removed", high: "moved", medium: "default" };
const VERDICT = { ALLOW: "success", HOLD: "moved", BLOCK: "removed" };
const NEXT = { tell: "removed", approve: "moved", rework: "removed", gate: "new", victims: "inprogress", running: "inprogress", failed: "removed", done: "success" };

function Stat({ label, value, alarm }) {
  return (
    <Box xcss={alarm ? hot : tile}>
      <Stack space="space.050"><Text size="small">{label}</Text><Heading size="large">{value}</Heading></Stack>
    </Box>
  );
}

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

  if (error && !t) return <SectionMessage appearance={/ShakeFix Pro/.test(error) ? "discovery" : "error"} title={/ShakeFix Pro/.test(error) ? "ShakeFix Pro" : "ShakeFix could not load"}><Text>{error}</Text></SectionMessage>;
  if (!t) return <Inline space="space.100" alignBlock="center"><Spinner /><Text>Ranking every reported bug…</Text></Inline>;
  const { totals, rows } = t;

  return (
    <Stack space="space.300">
      <Stack space="space.050">
        <Heading size="medium">Every bug users reported in {t.project}, worst first</Heading>
        <Text>A fix is gated before it merges, and nobody who silently saw the bug is forgotten.</Text>
      </Stack>

      <Inline space="space.150" shouldWrap>
        <Stat label="Open shaken bugs" value={fmt(totals.open)} />
        <Stat label="People not yet told" value={fmt(totals.untold)} alarm={totals.untold > 0} />
        <Stat label="Fixes waiting on a person" value={fmt(totals.waiting)} alarm={totals.waiting > 0} />
        <Stat label="Fixes blocked" value={fmt(totals.blocked)} />
        <Stat label="People with a notice task" value={fmt(totals.told)} />
      </Inline>

      {rows.length > 0 && (
        <Inline space="space.200" shouldWrap alignBlock="start">
          <Box xcss={chartBox}>
            <DonutChart data={t.bySeverity} colorAccessor="level" valueAccessor="bugs" labelAccessor="level" title="Open bugs by severity" subtitle="fixed rule: dose > money > other" showMarkLabels height={240} />
          </Box>
          {t.people.length > 0 && (
            <Box xcss={chartBoxWide}>
              <StackBarChart data={t.people} xAccessor="bug" yAccessor="people" colorAccessor="kind" title="People who saw each bug" subtitle="told (notice task) vs not yet told" height={240} />
            </Box>
          )}
        </Inline>
      )}

      {rows.length === 0 ? (
        <EmptyState
          header="No reported bugs in this project yet"
          description="Bugs arrive from the in-app shake (web trigger), from a bug reported in the ShakeFix panel, or load the 3 demo bugs to try it now: a patient portal and a shop, both real open-source apps."
          primaryAction={<Button appearance="primary" onClick={loadDemo} isDisabled={busy}>{busy ? "Creating 3 demo bugs…" : "Load the 3 demo bugs"}</Button>}
        />
      ) : (
        <DynamicTable
          caption="Triage queue"
          head={{ cells: ["#", "Bug", "Severity", "App", "Fix gate", "Saw it, silent", "Next step", ""].map(c => ({ key: c, content: c })) }}
          rows={rows.map(r => ({
            key: r.key,
            cells: [
              { key: "n", content: <Text weight="bold">{r.rank}</Text> },
              { key: "b", content: <Stack space="space.0"><Link href={`/browse/${r.key}`}>{r.key}</Link><Text size="small">{r.summary}</Text></Stack> },
              { key: "s", content: <Stack space="space.0"><Lozenge appearance={SEV[r.severity]} isBold>{r.severity}</Lozenge><Text size="small">{r.severityWhy}</Text></Stack> },
              { key: "a", content: <Text size="small">{r.app}</Text> },
              { key: "g", content: r.verdict ? <Lozenge appearance={VERDICT[r.verdict]} isBold>{r.verdict}</Lozenge> : <Text size="small">not checked</Text> },
              { key: "v", content: r.victims == null ? <Text size="small">{r.victimStatus === "running" ? "searching…" : "–"}</Text> : <Text weight="bold">{fmt(r.victims)} {r.audience}</Text> },
              { key: "x", content: r.noticeKey ? <Link href={`/browse/${r.noticeKey}`}>{r.next.text}</Link> : <Lozenge appearance={NEXT[r.next.step] ?? "default"}>{r.next.text}</Lozenge> },
              { key: "m", content: <ButtonGroup><Button appearance={(mapKey ?? rows[0]?.key) === r.key ? "primary" : "default"} onClick={() => showMap(r.key)}>Map</Button>{hasRovo && <Button appearance="subtle" onClick={() => askShakeFix(questionFor(r.key, r.next.step))}>Ask</Button>}</ButtonGroup> },
            ],
          }))}
        />
      )}

      {rows.length > 0 && <Frame resource="map" />}

      {made && <SectionMessage appearance="success" title={made.made.length ? `Created ${made.made.join(", ")}` : "The demo bugs are already here"}><Text>Open one. On a new issue, click the apps button next to the title (View app actions) → ShakeFix once; then follow the panel's tabs: scope, gate a fix, silent victims, who to call.</Text></SectionMessage>}
      {error && <SectionMessage appearance="error" title="Something went wrong"><Text>{error}</Text></SectionMessage>}

      <Stack space="space.050">
        <Heading size="small">How the queue is ranked (a fixed rule, not an AI)</Heading>
        <Inline space="space.100" shouldWrap>
          {t.rules.map(r => (
            <Box key={r.level} xcss={ruleCard}>
              <Stack space="space.050">
                <Text size="small" color="color.text.subtlest">SEVERITY RULE</Text>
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
        {rows.length > 0 && <ButtonGroup><Button appearance="subtle" onClick={load}>Refresh</Button><Button appearance="subtle" onClick={loadDemo} isDisabled={busy}>Load the demo bugs</Button></ButtonGroup>}
      </Stack>
    </Stack>
  );
}

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
