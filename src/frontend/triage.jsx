// ShakeFix Triage: a project page in Jira. Every bug that carries a shake, ranked worst first by a fixed
// rule (severity, then people not yet told, then fixes waiting on a person), with the numbers a lead needs.
// Layout v2: masthead → "do this next" spotlight → 5 stat tiles → queue → map + pipeline (frame) → charts → the rule.
import React, { useEffect, useState, useCallback } from "react";
import ForgeReconciler, {
  Box, Button, ButtonGroup, DynamicTable, Icon, Inline, Link, Lozenge, SectionMessage, Spinner, Stack, Text, xcss, EmptyState, Frame, Tag, DonutChart, StackBarChart,
} from "@forge/react";
import { invoke, events } from "@forge/bridge";
import { askShakeFix, questionFor, rovoAvailable } from "./ask.js";
import { Badge, Card, Kicker, PageHeader, Panel, Section, Spotlight, Stat, StatRow, Verdict, SEV, fmt } from "./ui.jsx";

const NEXT = { tell: "removed", approve: "moved", rework: "removed", gate: "new", victims: "inprogress", running: "inprogress", failed: "removed", done: "success" };
const NEXT_TONE = { tell: "danger", approve: "warning", rework: "danger", failed: "danger", gate: "brand", victims: "discovery", running: "discovery", done: "success" };
const NEXT_ICON = { tell: "error", approve: "warning", rework: "cross-circle", failed: "error", gate: "search", victims: "people-group", running: "refresh", done: "check-circle" };
const ruleBox = xcss({ minWidth: "280px", flexGrow: 1, flexBasis: "0" });

// First run: what ShakeFix finds in the last 90 days of this project's bugs (src/scan.js). Cached for 6 hours.
function Scan() {
  const [sc, setSc] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const run = useCallback(async (rescan = false) => {
    setBusy(true); setError(null);
    try { setSc(await invoke("getScan", { rescan })); } catch (e) { setError(e.message); } finally { setBusy(false); }
  }, []);
  useEffect(() => { run(false); }, [run]);
  if (error) return <SectionMessage appearance="warning" title="The 90-day scan did not run"><Text>{error}</Text></SectionMessage>;
  if (!sc) return <Inline space="space.100" alignBlock="center"><Spinner size="small" /><Text>Scanning the last 90 days of bugs…</Text></Inline>;
  const open = sc.rows.filter(r => !r.done);
  return (
    <Card accent="danger" kicker={`YOUR JIRA · LAST 90 DAYS${sc.simulated ? " · DEMO SESSIONS (SIMULATED)" : ""}`}
      actions={<Button iconBefore="refresh" appearance="subtle" isDisabled={busy} onClick={() => run(true)}>{busy ? "Scanning…" : "Scan again"}</Button>}>
      <Stack space="space.150">
        <StatRow>
          <Stat label="Bugs placed on a screen" value={fmt(sc.matched)} sub={`of ${fmt(sc.scanned)} issues`} />
          <Stat label="People who never told you" value={fmt(sc.people)} look="alarm" sub="opened a broken screen while the bug was live" />
          <Stat label="Still open" value={fmt(sc.open)} look={sc.open ? "warn" : "good"} sub="bugs" />
        </StatRow>
        {open.length > 0 && (
          <DynamicTable
            head={{ cells: [{ key: "k", content: "Bug" }, { key: "s", content: "Screen" }, { key: "p", content: "People" }, { key: "h", content: "Confirmed" }] }}
            rows={open.slice(0, 5).map(r => ({ key: r.key, cells: [
              { key: "k", content: <Link href={`/browse/${r.key}`}>{`${r.key} · ${r.summary.slice(0, 60)}`}</Link> },
              { key: "s", content: <Text>{r.route}</Text> },
              { key: "p", content: <Text weight="bold">{fmt(r.people)}</Text> },
              { key: "h", content: <Text>{r.hunted == null ? "not searched yet" : `${fmt(r.hunted)} saw it wrong`}</Text> },
            ] }))}
          />
        )}
        <Text size="small" color="color.text.subtlest">{`${sc.how}${sc.unmatched.length ? ` ${sc.unmatched.length} issues could not be placed on a screen (no page path, or no code map and sessions for their app: upload them in ShakeFix settings).` : ""} People are counted once across bugs.`}</Text>
      </Stack>
    </Card>
  );
}

// Bugs nobody filed (src/unfiled.js): screens where far more visits stop right after a new build, with no issue about them.
function Unfiled() {
  const [u, setU] = useState(null);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback(() => invoke("getUnfiled").then(setU).catch(e => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  const file = async f => {
    setBusy(`${f.route}|${f.build}`); setError(null);
    try { await invoke("fileUnfiled", { route: f.route, build: f.build }); await load(); } catch (e) { setError(e.message); } finally { setBusy(null); }
  };
  if (!u && !error) return null;
  const open = u?.findings.filter(f => !f.filedAs) ?? [];
  return (
    <Card accent={open.length ? "danger" : "neutral"} kicker={`BUGS NOBODY FILED${u?.simulated ? " · DEMO SESSIONS (SIMULATED)" : ""}`}>
      <Stack space="space.150">
        {error && <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>}
        {u && !u.source && <Text>Upload your sessions (Apps → ShakeFix settings → Connect your repo, then cli/sessions.mjs --from posthog|otel|sentry) and ShakeFix looks for screens where visits suddenly stop after a release that nobody reported.</Text>}
        {u?.needsReupload && <Text>Your sessions were uploaded before ShakeFix kept the screen each visit ended on. Upload them again to look for bugs nobody filed.</Text>}
        {u?.source && !u.needsReupload && (open.length
          ? <Text weight="bold">{`${open.length} screen${open.length === 1 ? "" : "s"} where visits suddenly stop after a release, and no issue is about ${open.length === 1 ? "it" : "them"}.`}</Text>
          : <Text weight="bold">{`No unexplained drop-off: ${fmt(u.checked)} screen-and-release pairs checked in ${u.source}.`}</Text>)}
        {u?.findings.map(f => (
          <Panel key={`${f.route}|${f.build}`} accent={f.filedAs ? "neutral" : "danger"}>
            <Stack space="space.075">
              <Inline space="space.100" alignBlock="center" shouldWrap><Text weight="bold">{f.route}</Text><Lozenge appearance={f.filedAs ? "default" : "removed"}>{f.filedAs ? `filed: ${f.filedAs.join(", ")}` : "nobody filed it"}</Lozenge></Inline>
              <Text>{f.inWords}</Text>
              {!f.filedAs && <Button appearance="primary" isDisabled={!!busy} onClick={() => file(f)}>{busy === `${f.route}|${f.build}` ? "Opening…" : "Open a bug for it"}</Button>}
            </Stack>
          </Panel>
        ))}
        {u && <Text size="small" color="color.text.subtlest">{`Rule: for every screen and every two releases in a row, the share of visits that ended on that screen. Flagged when it rises by ${u.rule.minRise * 100}+ points, with ${u.rule.minSessions}+ sessions on each release and z ≥ ${u.rule.minZ}. A drop-off is a symptom, not a diagnosis. Counted on the sessions, no AI.`}</Text>}
      </Stack>
    </Card>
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

  if (error && !t) return <SectionMessage appearance={/licence isn.t active/.test(error) ? "discovery" : "error"} title={/licence isn.t active/.test(error) ? "Start your ShakeFix subscription" : "ShakeFix could not load"}><Text>{error}</Text></SectionMessage>;
  if (!t) return <Inline space="space.100" alignBlock="center"><Spinner /><Text>Ranking every reported bug…</Text></Inline>;
  const { totals, rows } = t;
  const top = rows.find(r => r.next.step !== "done" && !r.noticeKey) ?? rows[0]; // first bug that still needs a person
  const neck = t.pipeline?.bottleneck;
  const activeMap = mapKey ?? rows[0]?.key;

  return (
    <Stack space="space.300">
      <PageHeader
        eyebrow={`SHAKEFIX TRIAGE · ${t.project}`}
        title={`Every reported bug in ${t.project}, worst first`}
        description="Each fix is gated before it merges, and nobody who silently saw the bug is forgotten."
        actions={rows.length > 0 && <ButtonGroup><Button iconBefore="refresh" onClick={load}>Refresh</Button><Button appearance="subtle" onClick={loadDemo} isDisabled={busy}>Load the demo bugs</Button></ButtonGroup>}
      />

      <Scan key={made?.made?.length ? `demo-${made.made.join()}` : "first"} />
      <Unfiled />

      {top && (
        <Spotlight
          tone={NEXT_TONE[top.next.step] ?? "brand"}
          icon={NEXT_ICON[top.next.step] ?? "lightbulb"}
          kicker={`DO THIS NEXT · #${top.rank} IN THE QUEUE · ${top.severity.toUpperCase()}`}
          title={`${top.key}: ${top.next.text}`}
          body={neck ? `${top.summary} · Pipeline bottleneck: ${neck.action}` : top.summary}
          aside={<Inline space="space.150" alignBlock="center">{top.verdict && <Verdict v={top.verdict} />}<Link href={`/browse/${top.key}`}>{`Open ${top.key}`}</Link></Inline>}
          action={
            <ButtonGroup>
              <Button appearance="primary" onClick={() => showMap(top.key)}>Show its blast radius</Button>
              {hasRovo && <Button onClick={() => askShakeFix(questionFor(top.key, top.next.step))}>Ask ShakeFix</Button>}
            </ButtonGroup>
          }
        />
      )}

      <StatRow>
        <Stat label="Open reported bugs" value={fmt(totals.open)} sub="carry a shake or a report" look="brand" icon="issues" />
        <Stat label="People not yet told" value={fmt(totals.untold)} sub={`${fmt(totals.told)} already have a notice task`} look={totals.untold > 0 ? "alarm" : "good"} />
        <Stat label="Still hurting people" value={totals.perHourLive ? `${fmt(totals.perHourLive)}/hour` : "0/hour"} sub={totals.perHourLive ? `live bugs · a week's wait = +${fmt(totals.ifWaitsAWeek)} people` : "no live bug with a count yet"} look={totals.perHourLive > 0 ? "alarm" : "neutral"} icon="stopwatch" />
        <Stat label="Fixes waiting on a person" value={fmt(totals.waiting)} sub="HOLD: a person approves" look={totals.waiting > 0 ? "warn" : "neutral"} icon={totals.waiting > 0 ? undefined : "person"} />
        <Stat label="Fixes blocked" value={fmt(totals.blocked)} sub="missed the reported screen" icon="cross-circle" />
      </StatRow>

      {rows.length === 0 ? (
        <Card>
          <EmptyState
            header="No reported bugs in this project yet"
            description="Bugs arrive from the shake widget in your app, from a bug reported in the ShakeFix panel, or load the 3 demo bugs to try it now: a patient portal and a shop, both real open-source apps."
            primaryAction={<Button appearance="primary" onClick={loadDemo} isDisabled={busy}>{busy ? "Creating 3 demo bugs…" : "Load the 3 demo bugs"}</Button>}
          />
        </Card>
      ) : (
        <Card
          kicker="QUEUE"
          title="Triage queue"
          description="Ranked by severity, then people per hour still seeing it, then people not yet told, then fixes waiting on a person, then oldest first"
          actions={<Lozenge appearance="inprogress">{`${rows.length} open`}</Lozenge>}
        >
          <DynamicTable
            head={{ cells: ["#", "Bug", "Severity", "App", "Fix gate", "Saw it, silent", "Per hour", "Next step", ""].map(c => ({ key: c, content: c })) }}
            rows={rows.map(r => ({
              key: r.key,
              cells: [
                { key: "n", content: <Text weight="bold" color={r.rank === 1 ? "color.text.brand" : "color.text.subtle"}>{String(r.rank).padStart(2, "0")}</Text> },
                { key: "b", content: <Stack space="space.025"><Link href={`/browse/${r.key}`}>{r.key}</Link><Text size="small">{r.summary}</Text></Stack> },
                { key: "s", content: <Stack space="space.050" alignInline="start"><Badge appearance={SEV[r.severity]}>{r.severity}</Badge><Text size="small" color="color.text.subtle">{r.severityWhy}</Text></Stack> },
                { key: "a", content: <Text size="small">{r.app}</Text> },
                { key: "g", content: r.verdict ? <Verdict v={r.verdict} /> : <Text size="small" color="color.text.subtlest">not checked</Text> },
                { key: "v", content: r.victims == null ? <Text size="small" color="color.text.subtlest">{r.victimStatus === "running" ? "searching…" : "–"}</Text> : <Stack space="space.0"><Text weight="bold">{fmt(r.victims)}</Text><Text size="small" color="color.text.subtle">{r.audience}</Text></Stack> },
                { key: "h", content: r.perHour == null ? <Text size="small" color="color.text.subtlest">–</Text> : <Stack space="space.0"><Text weight="bold" color={r.live ? "color.text.danger" : "color.text"}>{fmt(r.perHour)}</Text><Text size="small" color="color.text.subtle">{r.live ? "still live" : "while live"}</Text></Stack> },
                { key: "x", content: r.noticeKey ? <Inline space="space.050" alignBlock="center"><Icon glyph="check-circle" label="" size="small" /><Link href={`/browse/${r.noticeKey}`}>{r.next.text}</Link></Inline> : <Badge appearance={NEXT[r.next.step] ?? "default"} bold={false}>{r.next.text}</Badge> },
                { key: "m", content: <ButtonGroup><Button spacing="compact" appearance={activeMap === r.key ? "primary" : "default"} onClick={() => showMap(r.key)}>{activeMap === r.key ? "On map" : "Map"}</Button>{hasRovo && <Button spacing="compact" appearance="subtle" onClick={() => askShakeFix(questionFor(r.key, r.next.step))}>Ask</Button>}</ButtonGroup> },
              ],
            }))}
          />
        </Card>
      )}

      {rows.length > 0 && (
        <Section kicker="BLAST RADIUS" title={`What a fix for ${activeMap} can reach`} note="From the screen the user saw, along the render path, to every other screen that draws the same code. Pick any row's Map button to switch bug.">
          <Frame resource="map" />
        </Section>
      )}

      {rows.length > 0 && (
        <Inline space="space.200" shouldWrap alignBlock="stretch">
          <Card kicker="MIX" title="Open bugs by severity" description="Fixed rule: a wrong dose, then a wrong amount, then other wrong info">
            <DonutChart data={t.bySeverity} colorAccessor="level" valueAccessor="bugs" labelAccessor="level" showMarkLabels height={240} width={400} />
          </Card>
          {t.people.length > 0 && (
            <Card kicker="REACH" title="People who saw each bug" description="Covered by a notice task vs not yet told">
              <StackBarChart data={t.people} xAccessor="bug" yAccessor="people" colorAccessor="kind" height={220} width={520} />
            </Card>
          )}
        </Inline>
      )}

      {made && <SectionMessage appearance="success" title={made.made.length ? `Created ${made.made.join(", ")}` : "The demo bugs are already here"}><Text>Open one. On a new issue, click the apps button next to the title (View app actions) → ShakeFix once; then follow the panel's tabs: scope, gate a fix, silent victims, who to call.</Text></SectionMessage>}
      {error && <SectionMessage appearance="error" title="Something went wrong"><Text>{error}</Text></SectionMessage>}

      <Section kicker="THE RULE" title="How the queue is ranked" note="A fixed rule you can read, not an AI">
        <Inline space="space.150" shouldWrap alignBlock="stretch">
          {t.rules.map(r => (
            <Box key={r.level} xcss={ruleBox}>
              <Panel accent={r.level === "critical" ? "danger" : r.level === "high" ? "warning" : "neutral"}>
                <Stack space="space.100">
                  <Kicker>SEVERITY RULE</Kicker>
                  <Inline space="space.075" alignBlock="center" shouldWrap>
                    <Text weight="bold">If</Text><Text>the bug shows</Text><Tag text={r.chip} color={r.level === "critical" ? "redLight" : r.level === "high" ? "yellowLight" : "greyLight"} />
                    <Text weight="bold">→</Text><Lozenge appearance={SEV[r.level]} isBold>{r.level}</Lozenge>
                  </Inline>
                </Stack>
              </Panel>
            </Box>
          ))}
        </Inline>
        <Panel>
          <Inline space="space.075" alignBlock="center" shouldWrap>
            <Text weight="bold">Then rank by</Text><Tag text="1 · severity" color="blueLight" /><Text color="color.text.subtlest">›</Text><Tag text="2 · people per hour still seeing it" color="redLight" /><Text color="color.text.subtlest">›</Text><Tag text="3 · people not yet told" color="blueLight" /><Text color="color.text.subtlest">›</Text><Tag text="4 · fixes waiting on a person" color="blueLight" /><Text color="color.text.subtlest">›</Text><Tag text="5 · oldest first" color="blueLight" />
          </Inline>
        </Panel>
      </Section>
    </Stack>
  );
}

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
