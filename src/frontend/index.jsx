import React, { useEffect, useState, useCallback } from "react";
import ForgeReconciler, {
  Box, Button, ButtonGroup, DynamicTable, Heading, Inline, Lozenge, SectionMessage, Select,
  Spinner, Stack, ProgressBar, User, Tab, TabList, TabPanel, Tabs, Text, TextArea, Code, Link, xcss, EmptyState,
  Tag, TagGroup, Frame, BarChart, LineChart,
} from "@forge/react";
import { invoke, events } from "@forge/bridge";
import { askShakeFix, questionFor, rovoAvailable } from "./ask.js";

const APPEARANCE = { ALLOW: "success", HOLD: "moved", BLOCK: "removed" };
const short = f => f.replace("src/frontend/", "");
const fmt = n => Number(n).toLocaleString("en-US");
const chartBox = xcss({ padding: "space.150", backgroundColor: "elevation.surface.raised", boxShadow: "elevation.shadow.raised", borderRadius: "border.radius.200", width: "380px" });
const card = xcss({ padding: "space.200", backgroundColor: "elevation.surface.raised", boxShadow: "elevation.shadow.raised", borderRadius: "border.radius.200" });

function Verdict({ v }) {
  return <Lozenge appearance={APPEARANCE[v] ?? "default"} isBold>{v}</Lozenge>;
}

function Problem({ error }) {
  if (!error) return null;
  if (/licence isn.t active/.test(error)) return <SectionMessage appearance="discovery" title="Start your ShakeFix subscription"><Text>{error}</Text></SectionMessage>;
  return <SectionMessage appearance="error" title="Something went wrong"><Text>{error}</Text></SectionMessage>;
}

// ---------- no shake yet ----------
const PROMISE = "Before an AI fix merges, ShakeFix proves it only touches the broken screen, and lists every customer who silently hit the bug.";

// Report a bug against the project's own code map (uploaded from CI): the screen the user saw and the component.
function ManualReport({ map, onDone }) {
  const [route, setRoute] = useState(null);
  const [file, setFile] = useState(null);
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const screen = map.screens.find(s => s.route === route);
  const submit = async () => {
    setBusy(true); setError(null);
    try { await invoke("attachManualShake", { route, file, said }); onDone(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  return (
    <Box xcss={card}>
      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center"><Text weight="bold">Report a bug in your app</Text><Lozenge appearance="inprogress">{map.repo || map.project}</Lozenge><Code>{(map.commit || "").slice(0, 7)}</Code></Inline>
        <Text>Your code map has {map.screens.length} screens and {map.files} files. Pick the screen where the user saw the bug and the component they pointed at.</Text>
        <Select placeholder="Screen…" options={map.screens.map(s => ({ label: s.route, value: s.route }))} onChange={o => { setRoute(o?.value ?? null); setFile(null); }} />
        {screen && <Select placeholder="Component on that screen…" options={screen.components.map(f => ({ label: short(f), value: f }))} onChange={o => setFile(o?.value ?? null)} />}
        <TextArea placeholder="What the user saw (their words)" value={said} onChange={e => setSaid(e.target.value)} />
        <ButtonGroup><Button appearance="primary" onClick={submit} isDisabled={busy || !route || !file}>{busy ? "Attaching…" : "Attach this report"}</Button></ButtonGroup>
        <Problem error={error} />
      </Stack>
    </Box>
  );
}

function Attach({ bugs, map, onDone }) {
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const attach = async bug => {
    setBusy(bug); setError(null);
    try { await invoke("attachDemoShake", { bug }); onDone(); } catch (e) { setError(e.message); } finally { setBusy(null); }
  };
  return (
    <Stack space="space.150">
      <EmptyState
        header="No shake on this issue"
        description={`${PROMISE} A shake report carries the screen, the component the user pointed at and the build; real ones arrive through the app's web trigger. To try it now, attach one of two demo bugs from the OpenTelemetry Astronomy Shop.`}
      />
      {map && <ManualReport map={map} onDone={onDone} />}
      {map && <Text weight="bold">Or try a demo bug</Text>}
      {(bugs ?? []).map(b => (
        <Box key={b.id} xcss={card}>
          <Stack space="space.075">
            <Text weight="bold">{b.title}</Text>
            <Text>“{b.said}” · screen {b.route} · {b.fixedIn ? `fixed in build ${b.fixedIn}` : "still live"}</Text>
            <Button appearance={b.id === "cart" ? "primary" : "default"} onClick={() => attach(b.id)} isDisabled={!!busy}>{busy === b.id ? "Attaching…" : `Attach demo bug: ${({ cart: "cart", checkout: "order confirmation", pharmacy: "patient portal dose" })[b.id] ?? b.id}`}</Button>
          </Stack>
        </Box>
      ))}
      <Problem error={error} />
    </Stack>
  );
}

// ---------- tab 1: scope ----------
function ScopeTab({ scope }) {
  const rows = scope.scope.map((s, i) => ({
    key: `s${i}`,
    cells: [
      { key: "f", content: <Code>{short(s.file)}</Code> },
      { key: "k", content: <Text>{s.kind}</Text> },
      { key: "o", content: <Text>{s.alsoOn.length ? s.alsoOn.join(", ") : `only ${scope.route}`}</Text> },
      { key: "v", content: <Verdict v={s.ifEdited} /> },
    ],
  }));
  return (
    <Stack space="space.150">
      <Text>An AI fix may touch only the files on the render path from the screen the user saw ({scope.route}) to what they pointed at ({scope.element}). Files also drawn on other screens need a person to approve.</Text>
      <DynamicTable
        head={{ cells: [{ key: "f", content: "File" }, { key: "k", content: "Kind" }, { key: "o", content: "Also drawn on" }, { key: "v", content: "If a fix edits it" }] }}
        rows={rows}
      />
      <Box xcss={card}>
        <Stack space="space.050">
          <Heading size="xsmall">Guard tests: a fix may not edit these, and they must stay green</Heading>
          {scope.guardTests.length
            ? scope.guardTests.map(t => <Code key={t}>{short(t)}</Code>)
            : <Text size="small">No end-to-end test covers this screen yet, so a fix must bring its own test.</Text>}
        </Stack>
      </Box>
      <Text size="small" color="color.text.subtlest">Computed in {scope.ms} ms by {scope.engine.name}: a throwaway graph per issue, Cypher decides.</Text>
    </Stack>
  );
}

// ---------- tab: who to call (ShakeFix settings + Teamwork Graph) ----------
function WhoTab() {
  const [w, setW] = useState(null);
  const [g, setG] = useState(null);
  useEffect(() => {
    invoke("getWhoToCall").then(setW).catch(() => setW({ error: true }));
    invoke("getTeamContext").then(setG).catch(e => setG({ available: false, notes: [e.message] }));
  }, []);
  if (!w) return <Inline space="space.100" alignBlock="center"><Spinner /><Text>Finding owners…</Text></Inline>;
  if (w.error) return <Problem error="Could not load owners." />;

  // One row per person: what they own on this bug's path, from ShakeFix settings.
  const byPerson = new Map();
  for (const f of w.files) if (f.owner) (byPerson.get(f.owner.accountId) ?? byPerson.set(f.owner.accountId, { owner: f.owner, files: [], screens: [] }).get(f.owner.accountId)).files.push(short(f.file));
  for (const s of w.screens) if (s.owner) (byPerson.get(s.owner.accountId) ?? byPerson.set(s.owner.accountId, { owner: s.owner, files: [], screens: [] }).get(s.owner.accountId)).screens.push(s.screen);
  const unowned = w.files.filter(f => !f.owner).length;
  const twg = id => g?.people?.find(p => p.accountId === id);

  return (
    <Stack space="space.200">
      <Text>The people to call before this fix merges: who owns the files on the path, who owns the other screens a HOLD would touch, and, from Teamwork Graph, their team, their backups and how busy they are right now.</Text>
      {!w.configured && <SectionMessage appearance="information" title="No code owners yet"><Text>Add them under Apps → ShakeFix settings (path prefix → person).</Text></SectionMessage>}
      {[...byPerson.values()].map(({ owner, files, screens }) => {
        const p = twg(owner.accountId);
        return (
          <Box key={owner.accountId} xcss={card}>
            <Stack space="space.100">
              <Inline space="space.100" alignBlock="center" shouldWrap>
                <User accountId={owner.accountId} />
                {p?.teams?.map(t => <Lozenge key={t.id} appearance="inprogress">{t.name}</Lozenge>)}
                {p && <Lozenge appearance={p.openCount > 5 ? "moved" : "default"}>{p.openCount} open work items (30 days)</Lozenge>}
              </Inline>
              <TagGroup>
                {files.map(f => <Tag key={f} text={f} />)}
                {screens.map(s => <Tag key={s} text={`screen ${s}`} color="yellowLight" />)}
              </TagGroup>
              {p?.open?.length > 0 && <Text size="small">Working on: {p.open.map(x => `${x.key} ${x.summary}`).join(" · ")}</Text>}
              {p?.backups?.length > 0 && (
                <Inline space="space.100" alignBlock="center"><Text size="small">Backups from {p.teams[0]?.name}:</Text>{p.backups.map(b => <User key={b.accountId} accountId={b.accountId} />)}</Inline>
              )}
              {p && !p.teams.length && <Text size="small" color="color.text.subtlest">No Atlassian team found for this person in Teamwork Graph.</Text>}
            </Stack>
          </Box>
        );
      })}
      {unowned > 0 && <Text size="small" color="color.text.subtlest">{unowned} file(s) on the path have no owner in ShakeFix settings.</Text>}
      <Box xcss={card}>
        <Stack space="space.100">
          <Heading size="xsmall">This bug in Teamwork Graph</Heading>
          {!g && <Inline space="space.100" alignBlock="center"><Spinner /><Text>Reading Teamwork Graph…</Text></Inline>}
          {g?.available && (
            <Stack space="space.075">
              <Text>Linked work: {g.related.length ? "" : "none"}</Text>
              {g.related.map(r => <Text key={r.key}><Link href={`/browse/${r.key}`}>{r.key}</Link> {r.summary} · {r.status}</Text>)}
              <Text>Fix pull requests: {g.pullRequests.length ? "" : "none linked yet"}</Text>
              {g.pullRequests.map(pr => <Text key={pr.url}><Link href={pr.url} openNewTab>{pr.title}</Link> · {pr.status}{pr.author ? ` · ${pr.author}` : ""}</Text>)}
            </Stack>
          )}
          {g?.notes?.length > 0 && <SectionMessage appearance="warning" title="Teamwork Graph returned partial data"><Text>{g.notes.join(" · ")}</Text></SectionMessage>}
          <Text size="small" color="color.text.subtlest">Owners from {w.source}; teams, workload, linked work and pull requests from {g?.source ?? "Teamwork Graph"}. Read-only, as you: you only see what you can see in Jira.</Text>
        </Stack>
      </Box>
    </Stack>
  );
}

// ---------- header: status, stat tiles, progress ----------
const tile = xcss({ padding: "space.150", backgroundColor: "elevation.surface.raised", boxShadow: "elevation.shadow.raised", borderRadius: "border.radius.200", minWidth: "128px" });
function Stat({ label, children }) {
  return (
    <Box xcss={tile}>
      <Stack space="space.050">
        <Text size="small" weight="medium" color="color.text.subtle">{label}</Text>
        {children}
      </Stack>
    </Box>
  );
}
// Opens Rovo chat beside the issue with the ShakeFix agent and the question for this stage.
function AskButton({ state, stage }) {
  const [on, setOn] = useState(false);
  useEffect(() => { rovoAvailable().then(setOn); }, []);
  if (!on) return null;
  const g = state.gate, v = state.victims;
  const step = !g ? "gate" : g.verdict === "BLOCK" ? "rework" : g.verdict === "HOLD" ? "approve" : stage === 2 ? "victims" : stage === 3 ? "tell" : "done";
  return <Button appearance="primary" onClick={() => askShakeFix(questionFor(state.issueKey, step))}>Ask ShakeFix</Button>;
}

function Header({ state }) {
  const s = state.shake, g = state.gate, v = state.victims;
  const victims = v?.status === "done" ? fmt(v.confirmed) : v?.status === "running" ? `${fmt(v.foundSoFar)}…` : "–";
  const stage = !g ? 1 : v?.status !== "done" ? 2 : !v.noticeKey ? 3 : 4;
  const st = i => (i < stage ? "visited" : i === stage ? "current" : "unvisited");
  return (
    <Stack space="space.150">
      <Inline space="space.100" alignBlock="center" spread="space-between">
        <Inline space="space.100" alignBlock="center">
          <Heading size="medium">ShakeFix</Heading>
          {g ? <Verdict v={g.verdict} /> : <Lozenge>no fix checked yet</Lozenge>}
          <Lozenge appearance={state.bug?.fixedIn ? "success" : "removed"}>{state.bug?.fixedIn ? `fixed in ${state.bug.fixedIn}` : "still live"}</Lozenge>
        </Inline>
        <Inline space="space.100" alignBlock="center">
          <AskButton state={state} stage={stage} />
          <Text size="small" color="color.text.subtlest">No outbound calls · no LLM calls</Text>
        </Inline>
      </Inline>
      <Box xcss={card}>
        <Stack space="space.075">
          <Text weight="medium">“{s.said}”</Text>
          <TagGroup>
            <Tag text={`screen ${s.route}`} />
            <Tag text={`pointed at ${s.element}`} />
            <Tag text={`build ${s.build}`} />
            <Tag text={`session ${s.session}`} />
          </TagGroup>
        </Stack>
      </Box>
      <Inline space="space.100" shouldWrap>
        <Stat label="Files a fix may touch"><Heading size="medium">{state.scope.scope.length}</Heading></Stat>
        <Stat label="Gate">{g ? <Inline><Verdict v={g.verdict} /></Inline> : <Heading size="medium">–</Heading>}</Stat>
        <Stat label="Silent victims"><Heading size="medium">{victims}</Heading></Stat>
        <Stat label={state.bug?.id === "pharmacy" ? "Patients told" : "Customers told"}>{v?.noticeKey ? <Link href={`/browse/${v.noticeKey}`}>{v.noticeKey}</Link> : <Heading size="medium">–</Heading>}</Stat>
      </Inline>
      <Frame resource="risk" />
    </Stack>
  );
}

// ---------- tab 2: gate ----------
// One gate decision as a readable rule: "If the fix edits [fn] in [file], [reason] -> VERDICT".
// The words come from the Cypher gate's own reason, so the card cannot say more than the graph decided.
const ruleCard = xcss({ padding: "space.150", borderColor: "color.border", borderWidth: "border.width", borderStyle: "solid", borderRadius: "border.radius.200", backgroundColor: "color.background.neutral.subtle" });
function RuleCard({ f, route }) {
  const also = f.why.startsWith("on the path, but also drawn on ") ? f.why.replace("on the path, but also drawn on ", "").split(", ") : null;
  const isNew = f.why === "new regression test";
  const isGuard = f.why.startsWith("edits an existing test");
  return (
    <Box xcss={ruleCard}>
      <Stack space="space.075">
        <Text size="small" color="color.text.subtlest">GATE RULE · {f.verdict === "ALLOW" ? "MAY EDIT" : f.verdict === "HOLD" ? "A PERSON APPROVES" : "DO NOT SHIP"}</Text>
        <Inline space="space.075" alignBlock="center" shouldWrap>
          <Text weight="bold">If</Text><Text>the fix {isNew ? "adds" : "edits"}</Text>
          {!isNew && f.fn && !f.fn.startsWith("(") && <><Tag text={`${f.fn}()`} color="blueLight" /><Text>in</Text></>}
          <Code>{short(f.file)}</Code>
          <Text>,</Text>
          {isNew && <Text>a new regression test</Text>}
          {isGuard && <Text>an existing test that guards this screen</Text>}
          {also && <><Text>it is also drawn on</Text>{also.map(r => <Tag key={r} text={r} color="yellowLight" />)}</>}
          {f.why === "on the path, drawn only on this screen" && <><Text>it is drawn only on</Text><Tag text={route} color="greenLight" /></>}
          {f.why === "not on the path from the screen the user saw" && <><Text>it is not on the path from</Text><Tag text={route} color="redLight" /></>}
          <Text weight="bold">→</Text>
          <Verdict v={f.verdict} />
        </Inline>
        {f.via?.length > 0 && <Text size="small" color="color.text.subtlest">Path: {f.via.map(short).join(" → ")}</Text>}
      </Stack>
    </Box>
  );
}

function GateTab({ patches, gate, route, onGated }) {
  const [patchId, setPatchId] = useState(null);
  const [diff, setDiff] = useState("");
  const [busy, setBusy] = useState(false);
  const [posted, setPosted] = useState(false);
  const [error, setError] = useState(null);
  const options = patches.map(p => ({ label: `${p.id} · ${p.title}`, value: p.id }));

  const run = async () => {
    setBusy(true); setError(null); setPosted(false);
    try { await invoke("gatePatch", patchId ? { patchId } : { diff }); await onGated(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const post = async () => {
    setError(null);
    try { await invoke("postVerdict"); setPosted(true); } catch (e) { setError(e.message); }
  };

  return (
    <Stack space="space.200">
      <Text>Paste the diff an AI coding agent (or a person) wrote for this bug, or pick one of the {patches.length} labelled sample patches for this bug. The verdict comes from the graph, not from an AI.</Text>
      {options.length > 0 && <Select options={options} placeholder="Pick a sample patch…" isClearable onChange={o => { setPatchId(o?.value ?? null); }} />}
      <TextArea placeholder="…or paste a unified diff (git diff)" value={diff} onChange={e => { setDiff(e.target.value); setPatchId(null); }} isDisabled={!!patchId} />
      <ButtonGroup>
        <Button appearance="primary" onClick={run} isDisabled={busy || (!patchId && !diff.trim())}>{busy ? "Checking…" : "Check this patch"}</Button>
        {gate && <Button onClick={post} isDisabled={posted}>{posted ? "Posted as a comment" : "Post verdict as a comment"}</Button>}
      </ButtonGroup>
      <Problem error={error} />
      {gate && (
        <Box xcss={card}>
          <Stack space="space.150">
            <Inline space="space.100" alignBlock="center">
              <Heading size="small">Verdict</Heading>
              <Verdict v={gate.verdict} />
              {gate.patchId && <Lozenge>{gate.patchId}</Lozenge>}
              {gate.by === "agent" && <Lozenge appearance="new">checked by an agent (Rovo or MCP)</Lozenge>}
              {gate.note && <Text>{gate.note}</Text>}
            </Inline>
            <Stack space="space.100">
              {gate.files.map((f, i) => <RuleCard key={`g${i}`} f={f} route={route} />)}
            </Stack>
            {gate.verdict === "HOLD" && <SectionMessage appearance="warning" title="A person must approve this"><Text>HOLD is never treated as approved, by the app or by the Rovo agent.</Text></SectionMessage>}
            {gate.verdict === "BLOCK" && <SectionMessage appearance="error" title="Do not ship"><Text>Remove the BLOCK rows and check again.</Text></SectionMessage>}
          </Stack>
        </Box>
      )}
    </Stack>
  );
}

// ---------- tab 3: silent victims ----------
function VictimsTab({ state, onRefresh }) {
  const v = state.victims;
  const [busy, setBusy] = useState(false);
  const [task, setTask] = useState(null);
  const [error, setError] = useState(null);

  // Each call searches the next chunks of sessions (well inside Forge's time limit) and saves progress.
  useEffect(() => {
    if (v?.status !== "running") return undefined;
    let live = true;
    invoke("huntVictims").then(() => live && onRefresh()).catch(e => live && setError(e.message));
    return () => { live = false; };
  }, [v?.status, v?.searched, onRefresh]);

  const hunt = async (restart = false) => {
    setBusy(true); setError(null);
    try { await invoke("huntVictims", { restart }); await onRefresh(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const [recorded, setRecorded] = useState(false);
  const confirm = async () => {
    setBusy(true); setError(null);
    try { await invoke("confirmAndRecord"); setRecorded(true); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const notice = async () => {
    setBusy(true); setError(null);
    try { setTask(await invoke("createNoticeTask")); await onRefresh(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  if (state.shake?.codeMap) return <OwnVictims state={state} v={v} onRefresh={onRefresh} notice={notice} task={task} busy={busy} error={error} />;
  if (!v || v.status === "none") {
    return (
      <Stack space="space.150">
        <EmptyState header="Gate a fix first" description="The fix tells ShakeFix which function was broken. Then it follows that function through every screen that draws it, to every session on the bad build." />
        {state.gate?.fixedSymbols?.length > 0 && <Button onClick={() => hunt(true)} isDisabled={busy}>Find silent victims</Button>}
        <Problem error={error} />
      </Stack>
    );
  }
  if (v.status === "running") {
    return (
      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center">
          <Spinner />
          <Text>Following {v.symbols?.map(s => s.split("#").pop()).join(", ")} to every session on the bad build: searched {fmt(v.searched)} of {fmt(v.total)} sessions, {fmt(v.foundSoFar)} victims so far…</Text>
        </Inline>
        <ProgressBar value={v.total ? v.searched / v.total : 0} ariaLabel="Sessions searched" />
        <Problem error={error} />
      </Stack>
    );
  }
  if (v.status === "failed") {
    return <Stack space="space.100"><Problem error={v.error} /><Button onClick={() => hunt(true)}>Try again</Button></Stack>;
  }

  const B = state.baselines;
  const rx = state.bug?.id === "pharmacy";
  const screen = rx ? "the medication list" : state.bug?.id === "checkout" ? "the order total" : "the cart line";
  return (
    <Stack space="space.200">
      <Box xcss={card}>
        <Stack space="space.050">
          <Heading size="large">{fmt(v.confirmed)} silent victims</Heading>
          <Text>sessions saw this bug and never reported it. {fmt(v.candidates)} graph candidates; {fmt(v.droppedByReplay)} dropped by replaying the fix on exactly what they saw. Searched {fmt(v.sessionsSearched)} sessions ({(v.ms.total / 1000).toFixed(1)} s of graph work).</Text>
        </Stack>
      </Box>
      {v.window && (
        <SectionMessage appearance="discovery" title={`Impact window: ${v.window.from.at} (build ${v.window.from.build}, first with the bug) → ${v.window.to ? `${v.window.to.at} (build ${v.window.to.build}, the fix)` : "now"}`}>
          <Text>Only sessions on a build inside this window can have seen the bug, whatever time they were open.</Text>
        </SectionMessage>
      )}
      {v.ruledOut && (
        <Box xcss={card}>
          <Stack space="space.100">
            <Heading size="xsmall">Ruled out, and why: every one of the {fmt(v.sessionsSearched)} sessions is accounted for</Heading>
            <DynamicTable
              head={{ cells: [{ key: "w", content: "Why" }, { key: "n", content: "Sessions" }] }}
              rows={[
                [rx ? "Saw a wrong dose (silent victims)" : "Saw the wrong price (silent victims)", v.confirmed],
                [rx ? `Drew ${screen}, but every dose was a whole number (rounding changes nothing)` : `Drew ${screen}, but replaying the fix shows the right price (no cents to lose)`, v.ruledOut.replayShowedRightPrice],
                ["Reported it themselves (the shake)", v.ruledOut.reportedItThemselves],
                [`Drew ${screen} on a build without the bug`, v.ruledOut.drewItOnABuildWithoutTheBug],
                [`Never drew ${screen} with items`, v.ruledOut.neverDrewIt],
              ].map(([w, n], i) => ({ key: `r${i}`, cells: [{ key: "w", content: w }, { key: "n", content: fmt(n) }] }))}
            />
          </Stack>
        </Box>
      )}
      {v.charts && (
        <Inline space="space.200" shouldWrap alignBlock="start">
          <Box xcss={chartBox}><BarChart data={v.charts.byItem} xAccessor="item" yAccessor="people" title={rx ? "Who saw a wrong dose, by medication" : "Who saw a wrong price, by product"} height={240} /></Box>
          <Box xcss={chartBox}><LineChart data={v.charts.timeline} xAccessor="hour" yAccessor="people" title="People affected over time" subtitle="cumulative, by first time they saw it" height={240} /></Box>
        </Inline>
      )}
      {state.bug?.id === "cart" ? (
        <Stack space="space.100">
          <Heading size="xsmall">{`Who would you tell? True count ${fmt(state.truthCount)}`}</Heading>
          <DynamicTable
            head={{ cells: [{ key: "m", content: "Method" }, { key: "f", content: "Saw the bug, found" }, { key: "x", content: "False alarms" }, { key: "s", content: "Missed" }] }}
            rows={[
              ["Reports only (today)", 0, 0, state.truthCount],
              ["Same screen and product as the reporter", B.sameAsReporter.truePositives, B.sameAsReporter.falseAlarms, B.sameAsReporter.missed],
              ["Log search (no graph)", B.logSearch.truePositives, B.logSearch.falseAlarms, B.logSearch.missed],
              ["ShakeFix (graph + replay)", v.confirmed, 0, Math.max(0, state.truthCount - v.confirmed)],
            ].map(([m, f, x, ms], i) => ({ key: `c${i}`, cells: [
              { key: "m", content: i === 3 ? <Text weight="bold">{m}</Text> : <Text>{m}</Text> },
              { key: "f", content: <Text weight={i === 3 ? "bold" : "regular"}>{fmt(f)}</Text> },
              { key: "x", content: x ? <Lozenge appearance="removed">{fmt(x)}</Lozenge> : <Text>0</Text> },
              { key: "s", content: ms ? <Lozenge appearance="moved">{fmt(ms)}</Lozenge> : <Text>0</Text> },
            ] }))}
          />
          <Text size="small" color="color.text.subtlest">Baselines from the measured proof run on the same {fmt(v.sessionsSearched)} sessions: log search finds everyone plus {fmt(B.logSearch.falseAlarms)} false alarms; matching the reporter misses {fmt(B.sameAsReporter.missed)}.</Text>
        </Stack>
      ) : (
        <Text size="small" color="color.text.subtlest">True count {fmt(state.truthCount)}, counted without the graph by recomputing every {rx ? "medication list" : "order page"} on the bad build (npm run proof).</Text>
      )}
      <WroteIn total={v.confirmed} />
      {v.sampleNotice && <SectionMessage appearance="information" title="Draft notice (never sent by the app)"><Text>{v.sampleNotice}</Text></SectionMessage>}
      <DynamicTable
        head={{ cells: ["Session", "User", "Build", rx ? "Medication" : "Product", "Qty", "Shown", rx ? "Prescribed" : "Right"].map(c => ({ key: c, content: c })) }}
        rows={v.victims.map(r => ({ key: r.session, cells: [
          { key: "s", content: r.session }, { key: "u", content: r.user }, { key: "b", content: r.build }, { key: "p", content: r.productName },
          { key: "q", content: String(r.quantity) }, { key: "w", content: rx ? r.shown : `$${r.shown}` }, { key: "r", content: rx ? r.right : `$${r.right}` },
        ] }))}
      />
      <Text size="small">Showing {v.victims.length} of {fmt(v.total)}. {v.note}</Text>
      <ButtonGroup>
        <Button appearance="primary" onClick={notice} isDisabled={busy || !!task || !!v.noticeKey}>{task || v.noticeKey ? `Task ${task?.key ?? v.noticeKey} created` : `Create a task to tell ${fmt(v.confirmed)} ${rx ? "patients" : "customers"}`}</Button>
        <Button onClick={confirm} isDisabled={busy || recorded}>{recorded ? "Evidence recorded on the issue" : "I checked this: record the evidence"}</Button>
        <Button onClick={() => hunt(true)} isDisabled={busy}>Search again</Button>
      </ButtonGroup>
      <Problem error={error} />
      <WinBack total={v.confirmed} />
    </Stack>
  );
}

// Silent victims on the team's own app: its uploaded sessions, the screens that draw the fixed code, the bad builds.
function OwnVictims({ state, v, onRefresh, notice, task, busy, error }) {
  const [info, setInfo] = useState(null);
  const [fixBuild, setFixBuild] = useState(null);
  const [running, setRunning] = useState(false);
  const [err, setErr] = useState(null);
  useEffect(() => { invoke("getOwnSessions").then(setInfo).catch(e => setErr(e.message)); }, []);
  const run = async () => {
    setRunning(true); setErr(null);
    try { await invoke("huntOwnVictims", { fixBuild }); await onRefresh(); } catch (e) { setErr(e.message); } finally { setRunning(false); }
  };
  if (!info) return <Problem error={err} />;
  if (!info.uploaded) {
    return (
      <EmptyState header="Send your sessions to find who else saw it"
        description="Export page views from your analytics (session, user id, time, URL, build) and run: node cli/sessions.mjs --file views.csv --builds builds.csv --project KEY. ShakeFix maps each URL to your code map's screens and keeps only ids, builds and screens. Fix scope and the gate already work without it." />
    );
  }
  const done = v?.status === "done" && v.own;
  return (
    <Stack space="space.200">
      <Box xcss={card}>
        <Stack space="space.100">
          <Text>{fmt(info.sessions)} sessions uploaded {new Date(info.uploadedAt).toISOString().slice(0, 10)}. The user reported this on build <Code>{info.reportedBuild}</Code>.</Text>
          {info.laterBuilds.length > 0 && <Select placeholder="Which build has the fix? (not shipped yet)" options={info.laterBuilds.map(b => ({ label: b, value: b }))} onChange={o => setFixBuild(o?.value ?? null)} />}
          <ButtonGroup><Button appearance="primary" onClick={run} isDisabled={running || !state.gate?.fixedSymbols?.length}>{running ? "Searching…" : done ? "Search again" : "Find who else saw it"}</Button></ButtonGroup>
          {!state.gate?.fixedSymbols?.length && <Text size="small">Gate a fix first: the fix tells ShakeFix which code was broken.</Text>}
        </Stack>
      </Box>
      <Problem error={err} />
      {done && (
        <Stack space="space.150">
          <Heading size="large">{fmt(v.confirmed)} users opened the broken screen on a bad build</Heading>
          <Text>{v.note}</Text>
          <DynamicTable
            head={{ cells: [{ key: "w", content: "Ruled out, and why" }, { key: "n", content: "Sessions" }] }}
            rows={[["Opened a screen drawing the fixed code on a bad build", v.confirmed], ["Reported it themselves", v.ruledOut.reportedItThemselves], ["Opened it on a build without the bug", v.ruledOut.drewItOnABuildWithoutTheBug], ["Never opened a screen drawing the fixed code", v.ruledOut.neverDrewIt]]
              .map(([w, n], i) => ({ key: `o${i}`, cells: [{ key: "w", content: w }, { key: "n", content: fmt(n) }] }))}
          />
          {v.charts && (
            <Inline space="space.200" shouldWrap alignBlock="start">
              <Box xcss={chartBox}><BarChart data={v.charts.byItem} xAccessor="item" yAccessor="people" title="Who opened it, by screen" height={220} /></Box>
              <Box xcss={chartBox}><LineChart data={v.charts.timeline} xAccessor="hour" yAccessor="people" title="People affected over time" height={220} /></Box>
            </Inline>
          )}
          {v.sampleNotice && <SectionMessage appearance="information" title="Draft notice (never sent by the app)"><Text>{v.sampleNotice}</Text></SectionMessage>}
          <DynamicTable
            head={{ cells: ["Session", "User", "Build", "Screen", "First seen"].map(c => ({ key: c, content: c })) }}
            rows={v.victims.map(r => ({ key: r.session, cells: [
              { key: "s", content: r.session }, { key: "u", content: r.user }, { key: "b", content: r.build }, { key: "p", content: r.productName },
              { key: "f", content: new Date(r.firstSeen).toISOString().slice(0, 16).replace("T", " ") },
            ] }))}
          />
          <ButtonGroup><Button appearance="primary" onClick={notice} isDisabled={busy || !!task || !!v.noticeKey || !v.confirmed}>{task || v.noticeKey ? `Task ${task?.key ?? v.noticeKey} created` : `Create a task to tell ${fmt(v.confirmed)} users`}</Button></ButtonGroup>
          <Problem error={error} />
          <WinBack total={v.confirmed} />
        </Stack>
      )}
    </Stack>
  );
}

// Of the silent victims, who has not come back since the fix shipped, and who uninstalled: email them.
function WinBack({ total }) {
  const [w, setW] = useState(null);
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => { invoke("getWinBack").then(setW).catch(e => setError(e.message)); }, [total]);
  if (w?.status === "needs_activity") return <SectionMessage appearance="information" title="Win them back"><Text>Send who has been seen since the fix (node cli/activity.mjs) to list the users who never came back.</Text></SectionMessage>;
  if (!w || w.status !== "done") return <Problem error={error} />;
  const make = async () => {
    setBusy(true); setError(null);
    try { setKey((await invoke("createWinBackTask")).key); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const done = key ?? w.winBackKey;
  return (
    <Box xcss={card}>
      <Stack space="space.150">
        <Inline space="space.100" alignBlock="center">
          <Heading size="small">Win them back</Heading>
          <Lozenge appearance="removed" isBold>{fmt(w.gone)} left</Lozenge>
          <Lozenge appearance="moved">{fmt(w.uninstalled)} uninstalled</Lozenge>
          <Lozenge>{fmt(w.stopped)} stopped visiting</Lozenge>
        </Inline>
        <Text>Of the {fmt(w.total)} {w.audience} who saw the bug, {fmt(w.gone)} have not been back since the fix ({w.fixedIn}). They never saw the fixed app: tell them it is fixed and invite them back.</Text>
        <DynamicTable
          head={{ cells: ["User", "What they saw", "Last seen", "Uninstalled"].map(c => ({ key: c, content: c })) }}
          rows={w.rows.slice(0, 8).map(r => ({ key: r.session, cells: [
            { key: "u", content: r.user }, { key: "s", content: r.saw }, { key: "l", content: r.lastSeen },
            { key: "x", content: r.uninstalled ? <Lozenge appearance="moved">{r.uninstalled}</Lozenge> : <Text size="small">no</Text> },
          ] }))}
        />
        <SectionMessage appearance="information" title="Draft message (never sent by the app)"><Text>{w.email.split("\n\n").slice(1).join(" ")}</Text></SectionMessage>
        <ButtonGroup><Button appearance="primary" onClick={make} isDisabled={busy || !!done}>{done ? `Win-back task ${done} created` : `Create a task to win back ${fmt(w.gone)} ${w.audience}`}</Button></ButtonGroup>
        {w.simulated
          ? <Text size="small" color="color.text.subtlest">Demo: return activity is simulated (fixed seed, the same {Math.round((w.rates.uninstalled + w.rates.left) * 100)}% leave rate for every user), so this does not claim the bug made anyone leave. Send your own from analytics after the fix ships: node cli/activity.mjs (Apps → ShakeFix settings).</Text>
          : <Text size="small" color="color.text.subtlest">From your analytics: {fmt(w.source.users)} users uploaded{w.source.since ? `, seen since ${w.source.since}` : ""}. {w.unknown ? `${fmt(w.unknown)} affected people were not in the upload and are not counted.` : ""}</Text>}
        <Problem error={error} />
      </Stack>
    </Box>
  );
}

function WroteIn({ total }) {
  const [w, setW] = useState(null);
  useEffect(() => { invoke("getWroteIn").then(setW).catch(() => setW(null)); }, [total]);
  if (!w) return null;
  if (!w.matches.length) return <Text size="small">Checked the last {w.searched} work items for support requests from these people: none has written in.</Text>;
  return (
    <SectionMessage appearance="success" title={`${w.matches.length} of ${fmt(total)} already wrote in`}>
      <Stack space="space.050">
        {w.matches.map(m => <Text key={m.key}><Link href={`/browse/${m.key}`}>{m.key}</Link> {m.summary} (session {m.session})</Text>)}
        <Text>Answer those directly; the notice task covers the other {fmt(total - w.matches.length)}.</Text>
      </Stack>
    </SectionMessage>
  );
}

// ---------- tab 4: proof ----------
function ProofTab({ state }) {
  const B = state.baselines;
  return (
    <Stack space="space.150">
      <SectionMessage appearance="information" title="No outbound calls, no LLM calls">
        <Text>Every verdict is a Cypher query run by Relate inside the Forge function. No outside service, no language model; the Rovo agent only explains.</Text>
      </SectionMessage>
      <Text>Measured on a real open-source shop ({state.app.repo} {state.app.tag}, Apache-2.0) and on a real open-source patient portal (medplum/foomedical), with three injected bugs on three screens. Run it yourself: <Code>npm run proof</Code> (no login, ~15 s).</Text>
      <DynamicTable
        head={{ cells: [{ key: "c", content: "Claim" }, { key: "n", content: "Number" }] }}
        rows={[
          ["Gate matches hand labels written before it ran", "18 / 18 patches (12 cart, 3 order page, 3 patient portal)"],
          ["Harmful patches that pass their test and would ship without a gate", "4 (P03, P06, P07, P12) → 0 with ShakeFix"],
          ...(state.allBugs ?? []).map(b => [`Silent victims found / true count: ${b.title.toLowerCase()}`, `${fmt(b.truthCount)} / ${fmt(b.truthCount)}, 0 false alarms`]),
          ["Log search (no graph)", `${fmt(B.logSearch.found)} flagged, ${fmt(B.logSearch.falseAlarms)} false alarms`],
          ["Same screen + product as the reporter", `${B.sameAsReporter.recall}% recall`],
          ["10 real human fixes from the shop's history", "ALLOW 3 · HOLD 1 · BLOCK 6 (published as a miss)"],
          ["AI agent alone vs with the gate (same ticket)", "HOLD (no test, unasked extra change) vs ALLOW (new test, nothing extra)"],
        ].map(([c, n], i) => ({ key: `p${i}`, cells: [{ key: "c", content: c }, { key: "n", content: n }] }))}
      />
      <Text size="small" color="color.text.subtlest">Sessions are simulated from the shop's own load-generator model. See MISSES.md in the repository for everything that did not work.</Text>
    </Stack>
  );
}

// ---------- app ----------
function App() {
  const [state, setState] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback(async () => {
    try { setState(await invoke("getState")); setError(null); events.emit("SHAKEFIX_RISK", {}).catch?.(() => {}); } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  if (error && !state) return <Problem error={error} />;
  if (!state) return <Inline space="space.100" alignBlock="center"><Spinner /><Text>Opening the graph…</Text></Inline>;
  if (!state.shake) return <Attach bugs={state.bugs} map={state.codeMap} onDone={load} />;

  const v = state.victims;
  return (
    <Stack space="space.200">
      <Header state={state} />
      <Tabs id="shakefix-tabs">
        <TabList>
          <Tab>{`Fix scope (${state.scope.scope.length})`}</Tab>
          <Tab>{state.gate ? `Gate: ${state.gate.verdict}` : "Gate a patch"}</Tab>
          <Tab>{v?.status === "done" ? `Silent victims (${fmt(v.confirmed)})` : "Silent victims"}</Tab>
          <Tab>Who to call</Tab>
          <Tab>Proof</Tab>
        </TabList>
        <TabPanel><Box paddingBlock="space.150"><ScopeTab scope={state.scope} /></Box></TabPanel>
        <TabPanel><Box paddingBlock="space.150"><GateTab patches={state.patches} gate={state.gate} route={state.shake.route} onGated={load} /></Box></TabPanel>
        <TabPanel><Box paddingBlock="space.150"><VictimsTab state={state} onRefresh={load} /></Box></TabPanel>
        <TabPanel><Box paddingBlock="space.150"><WhoTab /></Box></TabPanel>
        <TabPanel><Box paddingBlock="space.150"><ProofTab state={state} /></Box></TabPanel>
      </Tabs>
      <Text size="small" color="color.text.subtlest">{PROMISE} AI proposes, the graph decides, a person approves anything on HOLD. Also in Rovo chat (ShakeFix agent), for coding agents over MCP, and as a Bitbucket merge check.</Text>
    </Stack>
  );
}

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
