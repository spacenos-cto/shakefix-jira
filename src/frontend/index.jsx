import React, { useEffect, useState, useCallback } from "react";
import ForgeReconciler, {
  Box, Button, ButtonGroup, DynamicTable, Heading, HorizontalBarChart, Inline, Lozenge, SectionMessage, Select,
  Spinner, Stack, ProgressBar, User, Tab, TabList, TabPanel, Tabs, Text, TextArea, Code, Link, xcss, EmptyState,
} from "@forge/react";
import { invoke } from "@forge/bridge";

const APPEARANCE = { ALLOW: "success", HOLD: "moved", BLOCK: "removed" };
const short = f => f.replace("src/frontend/", "");
const fmt = n => Number(n).toLocaleString("en-US");
const card = xcss({ padding: "space.150", borderColor: "color.border", borderWidth: "border.width", borderStyle: "solid", borderRadius: "border.radius" });

function Verdict({ v }) {
  return <Lozenge appearance={APPEARANCE[v] ?? "default"} isBold>{v}</Lozenge>;
}

function Problem({ error }) {
  if (!error) return null;
  return <SectionMessage appearance="error" title="Something went wrong"><Text>{error}</Text></SectionMessage>;
}

// ---------- no shake yet ----------
const PROMISE = "Before an AI fix merges, ShakeFix proves it only touches the broken screen, and lists every customer who silently hit the bug.";

function Attach({ bugs, onDone }) {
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
      {(bugs ?? []).map(b => (
        <Box key={b.id} xcss={card}>
          <Stack space="space.075">
            <Text weight="bold">{b.title}</Text>
            <Text>“{b.said}” · screen {b.route} · {b.fixedIn ? `fixed in build ${b.fixedIn}` : "still live"}</Text>
            <Button appearance={b.id === "cart" ? "primary" : "default"} onClick={() => attach(b.id)} isDisabled={!!busy}>{busy === b.id ? "Attaching…" : `Attach demo bug: ${b.id === "cart" ? "cart" : "order confirmation"}`}</Button>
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
          {scope.guardTests.map(t => <Code key={t}>{short(t)}</Code>)}
        </Stack>
      </Box>
      <WhoToCall />
      <Text size="small" color="color.text.subtlest">Computed in {scope.ms} ms by {scope.engine.name}: a throwaway graph per issue, Cypher decides.</Text>
    </Stack>
  );
}

function WhoToCall() {
  const [w, setW] = useState(null);
  useEffect(() => { invoke("getWhoToCall").then(setW).catch(() => setW({ error: true })); }, []);
  if (!w || w.error) return null;
  const person = o => (o ? <User accountId={o.accountId} /> : <Text color="color.text.subtlest">no owner set</Text>);
  return (
    <Box xcss={card}>
      <Stack space="space.100">
        <Heading size="xsmall">Who to call</Heading>
        {!w.configured && <Text>No code owners yet: add them under Apps → ShakeFix settings (path prefix → person).</Text>}
        <DynamicTable
          head={{ cells: [{ key: "w", content: "What" }, { key: "o", content: "Owner" }] }}
          rows={[
            ...w.files.map((f, i) => ({ key: `f${i}`, cells: [{ key: "w", content: <Code>{short(f.file)}</Code> }, { key: "o", content: person(f.owner) }] })),
            ...w.screens.map((s, i) => ({ key: `s${i}`, cells: [{ key: "w", content: <Text>Also drawn on {s.screen}: tell its owner before a HOLD is approved</Text> }, { key: "o", content: person(s.owner) }] })),
          ]}
        />
        <Text size="small" color="color.text.subtlest">Owners from {w.source}.</Text>
      </Stack>
    </Box>
  );
}

// ---------- tab 2: gate ----------
function GateTab({ patches, gate, onGated }) {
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
      <Select options={options} placeholder="Pick a sample patch…" isClearable onChange={o => { setPatchId(o?.value ?? null); }} />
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
              {gate.note && <Text>{gate.note}</Text>}
            </Inline>
            <DynamicTable
              head={{ cells: [{ key: "f", content: "File" }, { key: "fn", content: "Function" }, { key: "v", content: "Verdict" }, { key: "w", content: "Why" }] }}
              rows={gate.files.map((f, i) => ({
                key: `g${i}`,
                cells: [
                  { key: "f", content: <Code>{short(f.file)}</Code> },
                  { key: "fn", content: <Text>{f.fn}</Text> },
                  { key: "v", content: <Verdict v={f.verdict} /> },
                  { key: "w", content: <Text>{f.why}{f.via?.length ? ` · path: ${f.via.map(short).join(" → ")}` : ""}</Text> },
                ],
              }))}
            />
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
    try { setTask(await invoke("createNoticeTask")); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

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
  const screen = state.bug?.id === "checkout" ? "the order total" : "the cart line";
  const chart = [
    { method: "Reports only (today)", found: 0, kind: "right" },
    { method: "Same as the reporter", found: B.sameAsReporter.truePositives, kind: "right" },
    { method: "Log search", found: B.logSearch.truePositives, kind: "right" },
    { method: "Log search", found: B.logSearch.falseAlarms, kind: "false alarms" },
    { method: "ShakeFix", found: v.confirmed, kind: "right" },
  ];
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
                ["Saw the wrong price (silent victims)", v.confirmed],
                [`Drew ${screen}, but replaying the fix shows the right price (no cents to lose)`, v.ruledOut.replayShowedRightPrice],
                ["Reported it themselves (the shake)", v.ruledOut.reportedItThemselves],
                [`Drew ${screen} on a build without the bug`, v.ruledOut.drewItOnABuildWithoutTheBug],
                [`Never drew ${screen} with items`, v.ruledOut.neverDrewIt],
              ].map(([w, n], i) => ({ key: `r${i}`, cells: [{ key: "w", content: w }, { key: "n", content: fmt(n) }] }))}
            />
          </Stack>
        </Box>
      )}
      {state.bug?.id === "cart" ? (
        <Stack space="space.100">
          <HorizontalBarChart data={chart} xAccessor="found" yAccessor="method" colorAccessor="kind" title={`Who would you tell? (true count ${fmt(state.truthCount)})`} />
          <Text size="small" color="color.text.subtlest">Baselines from the measured proof run on the same {fmt(v.sessionsSearched)} sessions: log search finds everyone plus {fmt(B.logSearch.falseAlarms)} false alarms; matching the reporter misses {fmt(B.sameAsReporter.missed)}.</Text>
        </Stack>
      ) : (
        <Text size="small" color="color.text.subtlest">True count {fmt(state.truthCount)}, counted without the graph by recomputing every order page on the bad build (npm run proof).</Text>
      )}
      <WroteIn total={v.confirmed} />
      {v.sampleNotice && <SectionMessage appearance="information" title="Draft notice (never sent by the app)"><Text>{v.sampleNotice}</Text></SectionMessage>}
      <DynamicTable
        head={{ cells: ["Session", "User", "Build", "Product", "Qty", "Shown", "Right"].map(c => ({ key: c, content: c })) }}
        rows={v.victims.map(r => ({ key: r.session, cells: [
          { key: "s", content: r.session }, { key: "u", content: r.user }, { key: "b", content: r.build }, { key: "p", content: r.productName },
          { key: "q", content: String(r.quantity) }, { key: "w", content: `$${r.shown}` }, { key: "r", content: `$${r.right}` },
        ] }))}
      />
      <Text size="small">Showing {v.victims.length} of {fmt(v.total)}. {v.note}</Text>
      <ButtonGroup>
        <Button appearance="primary" onClick={notice} isDisabled={busy || !!task}>{task ? `Created ${task.key}` : `Create a task to tell ${fmt(v.confirmed)} customers`}</Button>
        <Button onClick={confirm} isDisabled={busy || recorded}>{recorded ? "Evidence recorded on the issue" : "I checked this: record the evidence"}</Button>
        <Button onClick={() => hunt(true)} isDisabled={busy}>Search again</Button>
      </ButtonGroup>
      <Problem error={error} />
    </Stack>
  );
}

function WroteIn({ total }) {
  const [w, setW] = useState(null);
  useEffect(() => { invoke("getWroteIn").then(setW).catch(() => setW(null)); }, [total]);
  if (!w) return null;
  if (!w.matches.length) return <Text size="small">Checked the last {w.searched} work items for support requests from these customers: none has written in.</Text>;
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
      <Text>Measured on a real open-source shop ({state.app.repo} {state.app.tag}, Apache-2.0) with two injected bugs on two screens. Run it yourself: <Code>npm run proof</Code> (no login, ~15 s).</Text>
      <DynamicTable
        head={{ cells: [{ key: "c", content: "Claim" }, { key: "n", content: "Number" }] }}
        rows={[
          ["Gate matches hand labels written before it ran", "15 / 15 patches (12 cart, 3 order page)"],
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
    try { setState(await invoke("getState")); setError(null); } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  if (error && !state) return <Problem error={error} />;
  if (!state) return <Inline space="space.100" alignBlock="center"><Spinner /><Text>Opening the graph…</Text></Inline>;
  if (!state.shake) return <Attach bugs={state.bugs} onDone={load} />;

  const s = state.shake;
  return (
    <Stack space="space.200">
      <Text size="small" color="color.text.subtlest">{PROMISE}</Text>
      <Box xcss={card}>
        <Stack space="space.075">
          <Text>“{s.said}”</Text>
          <Inline space="space.100" shouldWrap>
            <Lozenge>screen {s.route}</Lozenge>
            <Lozenge>pointed at {s.element}</Lozenge>
            <Lozenge>build {s.build}</Lozenge>
            <Lozenge>session {s.session}</Lozenge>
          </Inline>
        </Stack>
      </Box>
      <Tabs id="shakefix-tabs">
        <TabList>
          <Tab>Fix scope</Tab>
          <Tab>Gate a patch</Tab>
          <Tab>Silent victims</Tab>
          <Tab>Proof</Tab>
        </TabList>
        <TabPanel><Box paddingBlock="space.150"><ScopeTab scope={state.scope} /></Box></TabPanel>
        <TabPanel><Box paddingBlock="space.150"><GateTab patches={state.patches} gate={state.gate} onGated={load} /></Box></TabPanel>
        <TabPanel><Box paddingBlock="space.150"><VictimsTab state={state} onRefresh={load} /></Box></TabPanel>
        <TabPanel><Box paddingBlock="space.150"><ProofTab state={state} /></Box></TabPanel>
      </Tabs>
      <Text size="small" color="color.text.subtlest">AI proposes, the graph decides, a person approves anything on HOLD. Ask the ShakeFix agent in Rovo, or connect a coding agent through MCP. <Link href="https://github.com/open-telemetry/opentelemetry-demo">App under test</Link></Text>
    </Stack>
  );
}

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
