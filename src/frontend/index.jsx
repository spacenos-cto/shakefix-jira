import React, { useEffect, useState, useCallback } from "react";
import ForgeReconciler, {
  Box, Button, ButtonGroup, DynamicTable, Heading, Inline, Lozenge, SectionMessage, Select,
  Spinner, Stack, ProgressBar, User, Tab, TabList, TabPanel, Tabs, Text, TextArea, Code, Link, xcss, EmptyState,
  Tag, TagGroup, Frame, BarChart, LineChart, Textfield, Label, Checkbox, CodeBlock, Toggle,
} from "@forge/react";
import { invoke, events } from "@forge/bridge";
import { askShakeFix, questionFor, rovoAvailable } from "./ask.js";
import { Card, Inset, Kicker, Meta, Panel, Spotlight, Stat as Tile, StatRow, Steps, TrustNote, Verdict, verdictTone, VERDICT_WORDS } from "./ui.jsx";

// v2 issue panel: header = verdict strip + step tracker + 4 tiles + "do this next" + risk frame. Tabs keep their data.
const short = f => f.replace("src/frontend/", "");
const fmt = n => Number(n).toLocaleString("en-US");
const chartBox = xcss({ padding: "space.200", backgroundColor: "elevation.surface.raised", boxShadow: "elevation.shadow.raised", borderRadius: "radius.large", width: "380px" });
const card = xcss({ padding: "space.250", backgroundColor: "elevation.surface.raised", boxShadow: "elevation.shadow.raised", borderRadius: "radius.large" });

function Problem({ error }) {
  if (!error) return null;
  if (/licence isn.t active/.test(error)) return <SectionMessage appearance="discovery" title="Start your ShakeFix subscription"><Text>{error}</Text></SectionMessage>;
  return <SectionMessage appearance="error" title="Something went wrong"><Text>{error}</Text></SectionMessage>;
}

// ---------- no shake yet ----------
const PROMISE = "Before an AI fix merges, ShakeFix checks it only touches the broken screen, and lists the customers who silently hit the bug.";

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
        description={`${PROMISE} A shake report carries the screen, the component the user pointed at and the build; real ones arrive through the app's web trigger. To try it now, attach one of three demo bugs: two from the OpenTelemetry Astronomy Shop and one from the Foo Medical patient portal.`}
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
      <Inset><Inline spread="space-between" alignBlock="center" shouldWrap space="space.100"><Meta items={[["Computed in", `${scope.ms} ms`], ["Engine", scope.engine.name], ["Method", "a throwaway graph per issue, Cypher decides"]]} /><TrustNote /></Inline></Inset>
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
      {g?.onlyOne?.people?.length > 0 && (
        <SectionMessage appearance="warning" title="Only one person knows this code">
          <Stack space="space.075">
            {g.onlyOne.people.map(p => (
              <Stack key={p.accountId} space="space.050">
                <Inline space="space.100" alignBlock="center" shouldWrap>
                  <User accountId={p.accountId} />
                  <Text weight="medium">{`is the only reviewer for ${p.files.length} file${p.files.length === 1 ? "" : "s"} on this fix's path: ${p.reason}.`}</Text>
                </Inline>
                <TagGroup>
                  {p.files.slice(0, 4).map(f => <Tag key={f} text={f.split("/").pop()} color="yellowLight" />)}
                  {p.files.length > 4 && <Tag text={`+${p.files.length - 4} more`} />}
                </TagGroup>
              </Stack>
            ))}
            <Text size="small">If they are away, this fix waits. Name a backup on their Atlassian team before you need one.</Text>
          </Stack>
        </SectionMessage>
      )}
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

// ---------- header: verdict strip, step tracker, tiles, next step, risk frame ----------
// Opens Rovo chat beside the issue with the ShakeFix agent and the question for this stage.
function AskButton({ state, stage, appearance = "primary" }) {
  const [on, setOn] = useState(false);
  useEffect(() => { rovoAvailable().then(setOn); }, []);
  if (!on) return null;
  const g = state.gate;
  const step = !g ? "gate" : g.verdict === "BLOCK" ? "rework" : g.verdict === "HOLD" ? "approve" : stage === 2 ? "victims" : stage === 3 ? "tell" : "done";
  return <Button appearance={appearance} onClick={() => askShakeFix(questionFor(state.issueKey, step))}>Ask ShakeFix</Button>;
}

// What to do now, in one sentence, derived only from data already on screen (no new resolver).
function nextStep(state, stage) {
  const g = state.gate, v = state.victims;
  const who = state.bug?.id === "pharmacy" ? "patients" : "customers";
  if (!g) return { tone: "brand", icon: "search", title: "Check the proposed fix against the scope", body: `Paste the diff or pick a sample patch in the Fix it safely tab. Only the ${state.scope.scope.length} files on the path may change.` };
  if (g.verdict === "BLOCK") return { tone: "danger", icon: "cross-circle", title: "Do not ship this fix", body: "It edits files off the path from the screen the user saw. Remove the BLOCK rows and check again." };
  if (g.verdict === "HOLD") return { tone: "warning", icon: "warning", title: "A person must approve this fix", body: "It edits a file other screens also draw. See Who to call for the owners; HOLD is never treated as approved." };
  if (v?.status === "running") return { tone: "discovery", icon: "refresh", title: "Finding everyone who saw the bug", body: `Searched ${fmt(v.searched)} of ${fmt(v.total)} sessions so far.` };
  if (stage === 2) return { tone: "discovery", icon: "people-group", title: "Find who else saw this bug", body: "The fix is allowed. Open Silent victims to follow the broken code to every session on the bad build." };
  if (stage === 3) return { tone: "danger", icon: "error", title: `Tell ${fmt(v.confirmed)} ${who} who never reported it`, body: "Create the notice task in Silent victims. ShakeFix drafts it for a person to review; it never sends anything." };
  if (v?.noticeKey && !v.readBack && v.readBackAsk) return { tone: "warning", icon: "warning", title: `Read back ${v.noticeKey} to close the loop`, body: `In Silent victims, a person types back how many were told${v.readBackAsk.needsValue ? ` and ${v.readBackAsk.label}` : ""}. A click is not enough.` };
  return { tone: "success", icon: "check-circle", title: "Everyone affected is covered", body: v?.readBack ? `${fmt(v.readBack.count)} people told and read back on ${v.noticeKey}.` : `Notice task ${v.noticeKey} is drafted for review.` };
}

// The clock: people per hour while the bad build was (or is) live, and what waiting costs. Counted, not estimated.
function clockLine(state) {
  const c = state.victims?.clock, d = state.deadline;
  if (!c) return null;
  const who = state.bug?.id === "pharmacy" ? "patients" : "customers";
  if (c.live) {
    const until = d ? ` · until ${d.kind === "sprint" ? `${d.name} ends` : "the due date"} (${d.at.slice(0, 10)}): +${fmt(Math.round(c.perHour * d.hoursLeft))}` : "";
    return { value: `${fmt(c.perHour)}/hour`, sub: `${who} still seeing it · a week's wait = +${fmt(c.ifWaitsAWeek)}${until}`, look: "alarm", title: `${fmt(c.perHour)} ${who} an hour are still seeing this bug`, body: `${fmt(c.people)} in ${fmt(c.hours)} h so far (${c.trend}). If the fix waits a day, ${fmt(c.ifWaitsADay)} more see it; a week, ${fmt(c.ifWaitsAWeek)} more${d ? `; by ${d.kind === "sprint" ? `the end of ${d.name}` : "the due date"}, ${fmt(Math.round(c.perHour * d.hoursLeft))} more` : ""}. Counted from the victims found and the hours the bad build has been live.` };
  }
  return { value: `${fmt(c.perHour)}/hour`, sub: `${who} while the bad build was live (${fmt(c.hours)} h)`, look: "warn", title: `Every hour this fix waited cost ${fmt(c.perHour)} ${who}`, body: `${fmt(c.people)} ${who} in ${fmt(c.hours)} hours, ${c.trend}. A week's delay would have been ${fmt(c.ifWaitsAWeek)} more. Counted from the victims found and the hours the bad build was live.` };
}

function Header({ state }) {
  const s = state.shake, g = state.gate, v = state.victims;
  const victims = v?.status === "done" ? fmt(v.confirmed) : v?.status === "running" ? `${fmt(v.foundSoFar)}…` : "–";
  const ck = clockLine(state);
  const stage = !g ? 1 : v?.status !== "done" ? 2 : !v.noticeKey ? 3 : 4;
  const gateState = !g ? "current" : g.verdict === "ALLOW" ? "done" : "warn";
  const steps = [
    { label: "Scope", state: "done", note: `${state.scope.scope.length} files` },
    { label: "Gate", state: gateState, note: g ? g.verdict : null },
    { label: "Silent victims", state: stage > 2 ? "done" : stage === 2 && g?.verdict === "ALLOW" ? "current" : "todo", note: v?.status === "done" ? fmt(v.confirmed) : null },
    { label: "Tell them", state: stage > 3 ? "done" : stage === 3 ? "current" : "todo" },
  ];
  const n = nextStep(state, stage);
  return (
    <Stack space="space.200">
      <Inline space="space.100" alignBlock="center" spread="space-between" shouldWrap>
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Heading size="medium">ShakeFix</Heading>
          {g ? <Verdict v={g.verdict} withWords /> : <Lozenge>no fix checked yet</Lozenge>}
          <Lozenge appearance={state.bug?.fixedIn ? "success" : "removed"}>{state.bug?.fixedIn ? `fixed in ${state.bug.fixedIn}` : "still live"}</Lozenge>
        </Inline>
        <Inline space="space.150" alignBlock="center"><TrustNote>No outbound calls · no LLM calls</TrustNote><AskButton state={state} stage={stage} appearance="default" /></Inline>
      </Inline>

      <Steps steps={steps} />

      <Card accent="brand" kicker="THE REPORT">
        <Stack space="space.100">
          <Text weight="medium">“{s.said}”</Text>
          <TagGroup>
            <Tag text={`screen ${s.route}`} color="blueLight" />
            <Tag text={`pointed at ${s.element}`} color="purpleLight" />
            <Tag text={`build ${s.build}`} />
            <Tag text={`session ${s.session}`} />
          </TagGroup>
        </Stack>
      </Card>

      <StatRow>
        <Tile label="Files a fix may touch" value={state.scope.scope.length} icon="file" sub={`on the path from ${s.route}`} />
        <Tile label="Gate" value={g ? g.verdict : "–"} icon={g ? undefined : "search"} look={!g ? "neutral" : g.verdict === "ALLOW" ? "good" : g.verdict === "HOLD" ? "warn" : "alarm"} sub={g ? VERDICT_WORDS[g.verdict] : "no fix checked yet"} />
        <Tile label="Silent victims" value={victims} icon="people-group" look={v?.status === "done" && v.confirmed > 0 && !v.noticeKey ? "alarm" : "neutral"} sub={v?.status === "done" ? "saw it, never reported it" : "found after the gate"} />
        <Tile label="The clock" value={ck ? ck.value : "–"} icon="stopwatch" look={ck ? ck.look : "neutral"} sub={ck ? ck.sub : "people per hour, once the victims are found"} />
        <Tile label={state.bug?.id === "pharmacy" ? "Patients told" : "Customers told"} value={v?.noticeKey ? v.noticeKey : "–"} icon="email" look={v?.noticeKey ? "good" : "neutral"} sub={v?.noticeKey ? <Link href={`/browse/${v.noticeKey}`}>open the notice task</Link> : "no notice task yet"} />
      </StatRow>

      {ck && v?.clock?.live && <Card accent="danger" kicker="THE CLOCK · STILL TICKING"><Stack space="space.050"><Text weight="bold">{ck.title}</Text><Text>{ck.body}</Text></Stack></Card>}

      <Spotlight tone={n.tone} icon={n.icon} title={n.title} body={n.body} action={<AskButton state={state} stage={stage} />} />

    </Stack>
  );
}

// ---------- tab: case file ----------
// One shared record per bug for every agent and person working it. First screen: what changed for you, the summary,
// decisions, disagreements (settle in one click), open questions, entries, add one. Search, the replay picture and
// the Cypher behind each answer are one toggle away.
const when = at => `${new Date(at).toISOString().slice(5, 16).replace("T", " ")} UTC`;
const TYPE_LOOK = { fact: "success", claim: "default", decision: "new", question: "moved", reply: "inprogress" };
function Who({ e }) {
  if (e.byKind === "person" && e.accountId) return <User accountId={e.accountId} />;
  return <Text>{e.byKind === "shakefix" ? "ShakeFix (code graph)" : e.by}</Text>;
}

function AddToCase({ c, onAdded }) {
  const [type, setType] = useState("claim");
  const [text, setText] = useState("");
  const [restsOn, setRestsOn] = useState([]);
  const [answers, setAnswers] = useState(null);
  const [affected, setAffected] = useState("");
  const [safe, setSafe] = useState(false);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState(null);
  const [formKey, setFormKey] = useState(0);
  const entries = c.current.filter(e => e.type !== "question").map(e => ({ label: `${e.id} · ${e.text.slice(0, 70)}`, value: e.id }));
  const targets = [...c.openQuestions.map(q => ({ label: `${q.id} · question: ${q.text.slice(0, 64)}`, value: q.id })), ...entries];
  const add = async () => {
    setBusy(true); setRes(null);
    try {
      const r = await invoke("addToCaseFile", { type: answers && type === "claim" && !c.openQuestions.some(q => q.id === answers) ? "reply" : type, text, restsOn: type === "decision" ? restsOn : [], answers: answers ? [answers] : [], affected: type === "claim" ? affected : "", safeToMerge: type === "claim" && safe });
      setRes(r); setText(""); setRestsOn([]); setAnswers(null); setAffected(""); setSafe(false); setFormKey(k => k + 1);
      await onAdded(r.view);
    } catch (e) { setRes({ error: e.message }); } finally { setBusy(false); }
  };
  return (
    <Box xcss={card}>
      <Stack space="space.100" key={`f${formKey}`}>
        <Kicker>ADD TO THE CASE FILE</Kicker>
        <Inline space="space.100" shouldWrap>
          {[["claim", "Say what you found"], ["question", "Ask"], ["decision", "Decide"]].map(([t, label]) => <Button key={t} appearance={type === t ? "primary" : "default"} spacing="compact" onClick={() => setType(t)}>{label}</Button>)}
        </Inline>
        <Label labelFor="case-text">{type === "decision" ? "The decision, in one sentence" : type === "question" ? "The question" : "What you found, in one sentence"}</Label>
        <Textfield id="case-text" name="case-text" onChange={e => setText(e.target.value)} placeholder={type === "decision" ? "Merge the fix today" : type === "question" ? "Did anyone change what they did because of it?" : "What you found, e.g. the bug is in one component"} />
        {type === "decision" && <Select isMulti placeholder="Rests on… (what this decision depends on)" options={entries} onChange={v => setRestsOn((v ?? []).map(x => x.value))} />}
        {type === "claim" && targets.length > 0 && <Select isClearable placeholder="Answers or replies to… (optional)" options={targets} onChange={v => setAnswers(v?.value ?? null)} />}
        {type === "claim" && (
          <Inline space="space.200" alignBlock="end" shouldWrap>
            <Stack space="space.050"><Label labelFor="case-affected">People affected (optional, checked by the graph)</Label><Textfield id="case-affected" name="case-affected" onChange={e => setAffected(e.target.value)} placeholder="e.g. 12" /></Stack>
            <Checkbox label="I say the fix is safe to merge (checked against the gate)" onChange={e => setSafe(e.target.checked)} />
          </Inline>
        )}
        <ButtonGroup><Button appearance="primary" onClick={add} isDisabled={busy || !text.trim() || (type === "decision" && !restsOn.length)}>{busy ? "Recording…" : "Record it"}</Button></ButtonGroup>
        {res?.error && <SectionMessage appearance="error" title="Not recorded"><Text>{res.error}</Text></SectionMessage>}
        {res?.refuted?.length > 0 && <SectionMessage appearance="warning" title="Recorded, and the code graph contradicts it"><Stack space="space.050">{res.refuted.map((x, i) => <Text key={`r${i}`}>{x.why}</Text>)}</Stack></SectionMessage>}
        {res?.added && !res.refuted?.length && <SectionMessage appearance="success" title={`Recorded as ${res.added}`}><Text>Every agent and person working this bug now sees it.</Text></SectionMessage>}
      </Stack>
    </Box>
  );
}

// A Vine-style list: type, who, when, the entry, replies, and Withdraw for your own.
function EntryList({ list, byId, refuted, me, busy, act, open = null }) {
  if (!list.length) return null;
  return (
    <Stack space="space.100">
      {list.map(e => (
        <Box key={e.id} xcss={entryRow}>
          <Stack space="space.050">
            <Text>{e.text}</Text>
            <Inline space="space.075" alignBlock="center" shouldWrap>
              <Lozenge appearance={TYPE_LOOK[e.type] ?? "default"}>{e.type}</Lozenge>
              {refuted.has(e.id) && <Lozenge appearance="removed">refuted by the graph</Lozenge>}
              {open && (open.has(e.id) ? <Lozenge appearance="moved">open</Lozenge> : <Lozenge appearance="success">answered</Lozenge>)}
              {e.signedByAgent && <Lozenge appearance="new">signed offline</Lozenge>}
              <Who e={e} />
              <Text size="small" color="color.text.subtlest">{`· ${when(e.at)} · ${e.id}`}</Text>
              {e.replies.length > 0 && <Text size="small" color="color.text.subtle">{`· ${e.replies.length} repl${e.replies.length === 1 ? "y" : "ies"}: ${e.replies.map(r => `"${(byId[r]?.text ?? r).slice(0, 40)}"`).join(", ")}`}</Text>}
              {e.authorId && e.authorId === me && e.type !== "fact" && <Button spacing="compact" appearance="subtle" isDisabled={busy} onClick={() => act("withdrawEntry", { id: e.id })}>Withdraw</Button>}
            </Inline>
          </Stack>
        </Box>
      ))}
    </Stack>
  );
}
const searchBox = xcss({ width: "260px" });
const entryRow = xcss({ paddingBlock: "space.100", borderBottomWidth: "border.width", borderBottomStyle: "solid", borderBottomColor: "color.border" });

function CaseTab() {
  const [c, setC] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(false);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState(null);
  const load = useCallback(() => invoke("getCaseFile").then(setC).catch(e => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  if (!c) return error ? <Problem error={error} /> : <Inline space="space.100" alignBlock="center"><Spinner /><Text>Reading the case file…</Text></Inline>;
  const byId = Object.fromEntries(c.current.map(e => [e.id, e]));
  const refuted = new Set(c.disagreements.filter(d => d.fromType === "fact").map(d => d.to));
  const act = async (name, payload) => {
    setBusy(true); setError(null);
    try { const r = await invoke(name, payload); if (r?.view) setC(r.view); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const lookUp = async payload => { setFound(null); try { setFound(await invoke("getCaseFile", payload)); } catch (e) { setError(e.message); } };
  const falls = c.decisions.filter(d => !d.stands);
  const claims = [...c.current].reverse().filter(e => e.type !== "question" && e.type !== "decision");
  const questions = [...c.current].reverse().filter(e => e.type === "question");
  const news = c.changed && !c.changed.first ? c.changed.items : [];
  return (
    <Stack space="space.200">
      {news.length > 0 && (
        <SectionMessage appearance="discovery" title={`Since you last looked (${when(c.changed.since)})`}>
          <Stack space="space.050">{news.map((x, i) => <Text key={`n${i}`}>{x.text}</Text>)}{c.changed.newEntries > 0 && <Text size="small">{`${c.changed.newEntries} new entr${c.changed.newEntries === 1 ? "y" : "ies"} by others in all.`}</Text>}</Stack>
        </SectionMessage>
      )}
      <Card accent={falls.length ? "danger" : c.disagreements.length ? "warning" : "success"} kicker="CASE FILE · ONE RECORD FOR EVERYONE ON THIS BUG">
        <Stack space="space.075">
          <Text weight="medium">{c.summary}</Text>
          <Text size="small" color="color.text.subtle">Coding agents (over MCP), the Rovo agent, people here and ShakeFix all write to it. ShakeFix's facts come from the code graph, so a claim that contradicts them is marked refuted.</Text>
        </Stack>
      </Card>

      {c.live && <AddToCase c={c} onAdded={v => { if (v) setC(v); }} />}

      <Tabs id="case-tabs">
        <TabList>
          <Tab>{`Claims ${claims.length}`}</Tab>
          <Tab>{`Decisions ${c.decisions.length}${falls.length ? ` · ${falls.length} fell` : ""}`}</Tab>
          <Tab>{`Questions ${questions.length}${c.openQuestions.length ? ` · ${c.openQuestions.length} open` : ""}`}</Tab>
          <Tab>{`Conflicts ${c.disagreements.length}`}</Tab>
        </TabList>
        <TabPanel><Box paddingBlock="space.150"><EntryList list={claims} byId={byId} refuted={refuted} me={c.me} busy={busy} act={act} /></Box></TabPanel>
        <TabPanel><Box paddingBlock="space.150"><Stack space="space.100">
          {c.decisions.length === 0 && <Text color="color.text.subtle">No decisions yet. Record one with "Decide", and pick what it rests on: if any of that is replaced or contradicted later, ShakeFix says it no longer stands.</Text>}
          {c.decisions.map(d => (
            <Panel key={d.id} accent={d.stands ? "success" : "danger"}>
              <Stack space="space.075">
                <Inline space="space.100" alignBlock="center" shouldWrap>
                  <Lozenge appearance={d.stands ? "success" : "removed"} isBold>{d.stands ? "stands" : "no longer stands"}</Lozenge>
                  <Text weight="bold">{d.text}</Text>
                </Inline>
                {d.broken.map((x, k) => <Text key={`b${k}`}>{`Because ${x.why}.`}</Text>)}
                <Text size="small" color="color.text.subtlest">{`${d.id} · rests on ${d.restsOn.map(id => `${id} (${(byId[id]?.text ?? "").slice(0, 40)}…)`).join(", ") || "nothing"}`}</Text>
              </Stack>
            </Panel>
          ))}
        </Stack></Box></TabPanel>
        <TabPanel><Box paddingBlock="space.150"><Stack space="space.100">
          {questions.length === 0 && <Text color="color.text.subtle">No questions yet. Anyone, or any agent, can ask one; an answer closes it.</Text>}
          <EntryList list={questions} byId={byId} refuted={refuted} me={c.me} busy={busy} act={act} open={new Set(c.openQuestions.map(q => q.id))} />
        </Stack></Box></TabPanel>
        <TabPanel><Box paddingBlock="space.150"><Stack space="space.100">
          {c.disagreements.length === 0 && <Text color="color.text.subtle">No conflicts. When two current entries disagree (or the code graph refutes a claim), they show here for a person to settle in one click.</Text>}
          {c.disagreements.map((d, k) => (
            <Panel key={`d${k}`} accent="warning">
              <Stack space="space.075">
                <Text weight="medium">{d.why || "These two entries disagree."}</Text>
                <Text size="small">{`${d.from} (${d.fromBy}): ${d.fromText}`}</Text>
                <Text size="small">{`${d.to} (${d.toBy}): ${d.toText}`}</Text>
                <ButtonGroup>
                  <Button spacing="compact" appearance="primary" isDisabled={busy || d.toType === "fact"} onClick={() => act("settleConflict", { keep: d.from, drop: d.to })}>{`Keep ${d.from}`}</Button>
                  <Button spacing="compact" isDisabled={busy || d.fromType === "fact"} onClick={() => act("settleConflict", { keep: d.to, drop: d.from })}>{d.fromType === "fact" ? `${d.from} is a graph fact` : `Keep ${d.to}`}</Button>
                </ButtonGroup>
              </Stack>
            </Panel>
          ))}
        </Stack></Box></TabPanel>
      </Tabs>
      {c.replaced.length > 0 && <Text size="small" color="color.text.subtlest">{`Replaced, kept for the record: ${c.replaced.map(r => `${r.id} (by ${r.replacedBy})`).join(", ")}.`}</Text>}
      <Problem error={error} />

      <Inline space="space.100" alignBlock="center">
        <Toggle id="case-more" isChecked={more} onChange={() => setMore(m => !m)} label="Show more" />
        <Text size="small" color="color.text.subtle">More: search, replay any moment, and the Cypher behind each answer</Text>
      </Inline>
      {more && (
        <Stack space="space.200">
          <Box xcss={card}>
            <Stack space="space.100">
              <Kicker>SEARCH THIS CASE FILE</Kicker>
              <Inline space="space.100" alignBlock="end" shouldWrap>
                <Box xcss={searchBox}><Textfield id="case-q" name="case-q" onChange={e => setQuery(e.target.value)} placeholder="e.g. price rounding" /></Box>
                <Button onClick={() => lookUp({ search: query })} isDisabled={!query.trim()}>Search</Button>
              </Inline>
              {c.topics.length > 0 && <Inline space="space.075" shouldWrap alignBlock="center"><Text size="small">About:</Text>{c.topics.map(t => <Button key={t.topic} spacing="compact" appearance="subtle" onClick={() => lookUp({ about: t.topic })}>{`${t.topic} (${t.entries})`}</Button>)}</Inline>}
              {found?.search && (found.search.results.length ? found.search.results.map(r => <Text key={r.id}>{`${r.id}${r.replaced ? " (replaced)" : ""}: ${r.text}`}</Text>) : <Text>Nothing found.</Text>)}
              {found?.about && (
                <Stack space="space.050">
                  <Text weight="medium">{`On this bug, about ${found.about.topic}:`}</Text>
                  {found.about.entries.map(r => <Text key={r.id}>{`${r.id}${r.replaced ? " (replaced)" : ""}: ${r.text}`}</Text>)}
                  {found.elsewhere?.length > 0 && <><Text weight="medium">{`Said on other bugs about ${found.about.topic}:`}</Text>{found.elsewhere.map((x, i) => <Text key={`o${i}`}>{`${x.issue} ${x.id} (${x.type}, ${x.by}): ${x.text}`}</Text>)}</>}
                </Stack>
              )}
            </Stack>
          </Box>
          <Stack space="space.100">
            <Kicker>REPLAY: DRAG TO ANY MOMENT</Kicker>
            <Frame resource="case" />
          </Stack>
          <Stack space="space.100">
            <Kicker>THE CYPHER BEHIND EACH ANSWER (RELATE, INSIDE THIS APP)</Kicker>
            {Object.entries(c.cypher).map(([name, q]) => <Stack key={name} space="space.050"><Text weight="medium">{name}</Text><CodeBlock text={q} language="sql" showLineNumbers={false} /></Stack>)}
          </Stack>
          <Inset><Text size="small">{c.verified.ok ? `Tamper check: all ${c.verified.changes} changes are hash-chained and ${c.verified.signed} are signed (Ed25519); none were altered.` : `Tamper check FAILED at change ${c.verified.broken.c} (${c.verified.broken.id}): ${c.verified.broken.why}.`}</Text></Inset>
        </Stack>
      )}
    </Stack>
  );
}

// ---------- tab 2: gate ----------
// One gate decision as a readable rule: "If the fix edits [fn] in [file], [reason] -> VERDICT".
// The words come from the Cypher gate's own reason, so the card cannot say more than the graph decided.
function RuleCard({ f, route }) {
  const also = f.why.startsWith("on the path, but also drawn on ") ? f.why.replace("on the path, but also drawn on ", "").split(", ") : null;
  const isNew = f.why === "new regression test";
  const isGuard = f.why.startsWith("edits an existing test");
  const isAgent = f.why.startsWith("edits the coding agent's own rules");
  const hidden = f.why.match(/(\d+) invisible or text-reversing/)?.[1];
  return (
    <Panel accent={verdictTone(f.verdict)}>
      <Stack space="space.075">
        <Kicker>{`GATE RULE · ${(VERDICT_WORDS[f.verdict] ?? "").toUpperCase()}`}</Kicker>
        <Inline space="space.075" alignBlock="center" shouldWrap>
          <Text weight="bold">If</Text><Text>the fix {isNew ? "adds" : "edits"}</Text>
          {!isNew && f.fn && !f.fn.startsWith("(") && <><Tag text={`${f.fn}()`} color="blueLight" /><Text>in</Text></>}
          <Code>{short(f.file)}</Code>
          <Text>,</Text>
          {isNew && <Text>a new regression test</Text>}
          {isGuard && <Text>an existing test that guards this screen</Text>}
          {isAgent && <Text>the coding agent's own rules</Text>}
          {hidden && <><Text>{isAgent ? "and hides" : "adding"}</Text><Tag text={`${hidden} invisible character${hidden === "1" ? "" : "s"}`} color="redLight" /></>}
          {also && <><Text>it is also drawn on</Text>{also.map(r => <Tag key={r} text={r} color="yellowLight" />)}</>}
          {f.why === "on the path, drawn only on this screen" && <><Text>it is drawn only on</Text><Tag text={route} color="greenLight" /></>}
          {f.why === "not on the path from the screen the user saw" && <><Text>it is not on the path from</Text><Tag text={route} color="redLight" /></>}
          <Text weight="bold">→</Text>
          <Verdict v={f.verdict} />
        </Inline>
        {f.via?.length > 0 && <Text size="small" color="color.text.subtlest">Path: {f.via.map(short).join(" → ")}</Text>}
        {(isAgent || hidden) && <Text size="small" color="color.text.subtle">{isAgent ? "An agent rewriting its own instructions is never a bug fix: a person changes these files. " : ""}{hidden ? "Zero-width and text-reversing characters change what a reviewer reads." : ""}</Text>}
      </Stack>
    </Panel>
  );
}

// Exposure: how many people a day see the screens this patch changes, next to the one screen the report came from.
// Screens come from the code graph (the gate's own blast_radius query); people from the sessions. Nothing estimated.
function Exposure({ e }) {
  const extra = e.unasked ?? [];
  const tone = extra.some(s => s.usersPerDay > 0) ? "warning" : "success";
  return (
    <Panel accent={tone}>
      <Stack space="space.075">
        <Kicker>EXPOSURE · WHO SEES WHAT THIS PATCH CHANGES</Kicker>
        <Text weight="bold">{`${fmt(e.usersPerDay)} people a day see the ${e.screens.length} screen${e.screens.length === 1 ? "" : "s"} this patch changes.`}</Text>
        <Text>{`The report came from ${e.asked.route} (${fmt(e.asked.usersPerDay)} a day).`}</Text>
        {extra.length > 0 && (
          <Stack space="space.025">
            <Text weight="medium">{`Nobody asked about ${extra.length === 1 ? "this screen" : `these ${extra.length} screens`}:`}</Text>
            {extra.map(s => <Text key={s.route}>{`${s.route}: ${fmt(s.usersPerDay)} a day`}</Text>)}
          </Stack>
        )}
        <Text size="small" color="color.text.subtlest">{`Distinct users a day over ${fmt(e.days)} days of sessions, on every screen that draws a changed file.`}</Text>
      </Stack>
    </Panel>
  );
}

// Backtest: this patch against the people the bug already hurt (counted on the recorded sessions).
function Backtest({ b }) {
  const tone = b.reaches === 0 ? "danger" : b.sideEffects?.people ? "warning" : "success";
  return (
    <Panel accent={tone}>
      <Stack space="space.075">
        <Kicker>BACKTEST · THIS PATCH AGAINST WHO THE BUG HURT</Kicker>
        <Text weight="bold">{b.reaches === 0 ? `Reaches 0 of the ${fmt(b.hurt)} people the bug hurt` : `Reaches all ${fmt(b.hurt)} people the bug hurt`}</Text>
        <Text>{b.inWords}</Text>
      </Stack>
    </Panel>
  );
}

// Sign-offs: how many people must sign off depends on how many the bug hurt (a fixed rule, shown in words).
function SignOff({ gate, review, onSigned }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  if (!review) return null;
  const go = async () => { setBusy(true); setErr(null); try { await invoke("signOff"); await onSigned(); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  return (
    <Panel accent={review.done ? "success" : review.needed === 2 ? "warning" : "neutral"}>
      <Stack space="space.075">
        <Kicker>REVIEW WEIGHT = PEOPLE HURT</Kicker>
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Text weight="bold">{review.needed == null ? "Sign-offs: decided after the victim search" : `${review.signed} of ${review.needed} sign-off${review.needed === 1 ? "" : "s"}`}</Text>
          {review.done && <Lozenge appearance="success" isBold>signed off</Lozenge>}
          {(gate.signOffs ?? []).map(x => <User key={x.accountId} accountId={x.accountId} />)}
        </Inline>
        <Text size="small" color="color.text.subtle">{`Because ${review.why}.`}</Text>
        {review.needed != null && !review.done && <ButtonGroup><Button appearance="primary" onClick={go} isDisabled={busy}>{busy ? "Signing…" : "Sign off this fix"}</Button></ButtonGroup>}
        {err && <Text color="color.text.danger">{err}</Text>}
      </Stack>
    </Panel>
  );
}

function GateTab({ patches, gate, review, backtest, route, onGated }) {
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
        <Card accent={verdictTone(gate.verdict)} kicker="VERDICT">
          <Stack space="space.150">
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <Verdict v={gate.verdict} withWords />
              {gate.patchId && <Lozenge>{gate.patchId}</Lozenge>}
              {gate.by === "agent" && <Lozenge appearance="new">checked by an agent (Rovo or MCP)</Lozenge>}
              {gate.note && <Text>{gate.note}</Text>}
            </Inline>
            {gate.exposure && <Exposure e={gate.exposure} />}
            {backtest && <Backtest b={backtest} />}
            <SignOff gate={gate} review={review} onSigned={onGated} />
            <Stack space="space.100">
              {gate.files.map((f, i) => <RuleCard key={`g${i}`} f={f} route={route} />)}
            </Stack>
            {gate.collisions?.length > 0 && (
              <SectionMessage appearance="warning" title="Fix collision: another open fix edits the same code">
                <Stack space="space.050">
                  {gate.collisions.map(c => (
                    <Text key={c.issue}><Link href={`/browse/${c.issue}`}>{c.issue}</Link>{` also edits ${c.files.map(short).join(", ")}${c.sameFunctions?.length ? ` (same function: ${c.sameFunctions.join(", ")})` : ""}.`}</Text>
                  ))}
                  <Text>Whichever merges second changes code the first was checked against. Merge one, then gate the other again. Both stay on HOLD until a person decides.</Text>
                </Stack>
              </SectionMessage>
            )}
            {gate.verdict === "HOLD" && <SectionMessage appearance="warning" title="A person must approve this"><Text>HOLD is never treated as approved, by the app or by the Rovo agent.</Text></SectionMessage>}
            {gate.verdict === "BLOCK" && <SectionMessage appearance="error" title="Do not ship"><Text>Remove the BLOCK rows and check again.</Text></SectionMessage>}
            <TrustNote />
          </Stack>
        </Card>
      )}
    </Stack>
  );
}

// Read-back: the notice task closes only when a person types back the count and the right value. A click is not enough.
// The fields are uncontrolled: a controlled UI Kit Textfield drops keystrokes while each change round-trips.
function ReadBack({ v, onRefresh }) {
  const [count, setCount] = useState("");
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState(null);
  if (!v?.noticeKey) return null;
  if (v.readBack) {
    return (
      <SectionMessage appearance="success" title={`Loop closed: read back on ${v.noticeKey}`}>
        <Text>{`${fmt(v.readBack.count)} people told${v.readBack.value ? `; ${v.readBack.value}` : ""}. Matches what ShakeFix found.${v.readBack.status ? ` ${v.noticeKey} moved to ${v.readBack.status}.` : ""}`}</Text>
      </SectionMessage>
    );
  }
  const ask = v.readBackAsk;
  if (!ask) return null;
  const go = async () => {
    setBusy(true); setRes(null);
    try { const r = await invoke("readBack", { count, value }); setRes(r); if (r.ok) await onRefresh(); } catch (e) { setRes({ ok: false, message: e.message }); } finally { setBusy(false); }
  };
  return (
    <Box xcss={card}>
      <Stack space="space.100">
        <Kicker>READ-BACK · CLOSE THE LOOP</Kicker>
        <Text>{`Before ${v.noticeKey} closes, a person reads the facts back, the way a lab reads back a critical result: how many people were told${ask.needsValue ? ` and ${ask.label}` : ""}. A click is not enough.`}</Text>
        <Inline space="space.150" alignBlock="end" shouldWrap>
          <Stack space="space.050"><Label labelFor="rb-count">People told</Label><Textfield id="rb-count" name="rb-count" onChange={e => setCount(e.target.value)} placeholder="e.g. 1,234" /></Stack>
          {ask.needsValue && <Stack space="space.050"><Label labelFor="rb-value">{ask.label[0].toUpperCase() + ask.label.slice(1)}</Label><Textfield id="rb-value" name="rb-value" onChange={e => setValue(e.target.value)} placeholder="as written in the report" /></Stack>}
          <Button appearance="primary" onClick={go} isDisabled={busy || !count.trim() || (ask.needsValue && !value.trim())}>{busy ? "Checking…" : `Read back and close ${v.noticeKey}`}</Button>
        </Inline>
        {res && !res.ok && <SectionMessage appearance="error" title="Read-back does not match"><Text>{res.message}</Text></SectionMessage>}
      </Stack>
    </Box>
  );
}

// A public, signed page for this bug (src/shakefix/receipt.js): counts only, never names or user ids.
function Receipt({ v }) {
  const [r, setR] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => { invoke("getReceipt").then(setR).catch(e => setError(e.message)); }, []);
  if (v?.status !== "done") return null;
  const act = async name => { setBusy(true); setError(null); try { setR(await invoke(name)); } catch (e) { setError(e.message); } finally { setBusy(false); } };
  return (
    <Card accent="discovery" kicker="HARM RECEIPT · A SIGNED PAGE YOU CAN SHARE">
      <Stack space="space.100">
        <Text>{r?.published
          ? `Published ${r.publishedAt.slice(0, 16).replace("T", " ")} UTC: ${fmt(r.people)} people reached, what fixed it, who was told. Anyone with the link can check the signature in their browser.`
          : "One public page for this bug: how long it was live, how many people it reached, what fixed it, how many signed the fix off, and whether they were told. Counts only, no names or user ids. Signed with this site's key, so nobody can edit it quietly."}</Text>
        {r?.published && <Link href={r.url} openNewTab>Open the receipt</Link>}
        {r?.published && <Text size="small" color="color.text.subtlest">{`sha-256 ${r.hash.slice(0, 24)}…`}</Text>}
        <ButtonGroup>
          <Button appearance={r?.published ? "default" : "primary"} isDisabled={busy} onClick={() => act("publishReceipt")}>{busy ? "Signing…" : r?.published ? "Update the receipt" : "Publish a harm receipt"}</Button>
          {r?.published && <Button appearance="subtle" isDisabled={busy} onClick={() => act("withdrawReceipt")}>Withdraw</Button>}
        </ButtonGroup>
        {error && <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>}
      </Stack>
    </Card>
  );
}

// ---------- tab 3: silent victims ----------
function VictimsTab({ state, onRefresh }) {
  const v = state.victims;
  const [busy, setBusy] = useState(false);
  const [task, setTask] = useState(null);
  const [error, setError] = useState(null);
  const [evidence, setEvidence] = useState(false);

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
      <Card accent={v.noticeKey ? "success" : "danger"} kicker="SILENT VICTIMS · CONFIRMED BY REPLAY">
        <Stack space="space.050">
          <Heading size="xxlarge">{fmt(v.confirmed)}</Heading>
          <Text weight="medium">{rx ? "patients saw a wrong dose and never reported it." : "customers saw this bug and never reported it."}</Text>
          <Text size="small" color="color.text.subtle">{fmt(v.candidates)} graph candidates; {fmt(v.droppedByReplay)} dropped by replaying the fix on exactly what they saw. Searched {fmt(v.sessionsSearched)} sessions ({(v.ms.total / 1000).toFixed(1)} s of graph work).</Text>
        </Stack>
      </Card>
      {v.window && (
        <SectionMessage appearance="discovery" title={`Impact window: ${v.window.from.at} (build ${v.window.from.build}, first with the bug) → ${v.window.to ? `${v.window.to.at} (build ${v.window.to.build}, the fix)` : "now"}`}>
          <Text>Only sessions on a build inside this window can have seen the bug, whatever time they were open.</Text>
        </SectionMessage>
      )}
      {v.clock && (
        <Card accent={v.clock.live ? "danger" : "warning"} kicker={v.clock.live ? "THE CLOCK · STILL TICKING" : "THE CLOCK · WHAT WAITING COST"}>
          <Stack space="space.100">
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <Heading size="large">{`${fmt(v.clock.perHour)} ${rx ? "patients" : "customers"} an hour`}</Heading>
              <Lozenge appearance={v.clock.live ? "removed" : "moved"}>{v.clock.live ? "still live" : "while the bad build was live"}</Lozenge>
              <Lozenge>{v.clock.trend}</Lozenge>
            </Inline>
            <Text>{`${fmt(v.clock.people)} in ${fmt(v.clock.hours)} hours; the last ${fmt(v.clock.recent.hours)} hours ran at ${fmt(v.clock.recent.perHour)} an hour.`}</Text>
            <StatRow>
              <Tile label={v.clock.live ? "If the fix waits a day" : "A day's delay would have cost"} value={`+${fmt(v.clock.ifWaitsADay)}`} look={v.clock.live ? "alarm" : "neutral"} />
              <Tile label={v.clock.live ? "If the fix waits a week" : "A week's delay would have cost"} value={`+${fmt(v.clock.ifWaitsAWeek)}`} look={v.clock.live ? "alarm" : "neutral"} />
              {v.clock.live && state.deadline && <Tile label={`Until ${state.deadline.kind === "sprint" ? `${state.deadline.name} ends` : "the due date"} (${state.deadline.at.slice(0, 10)})`} value={`+${fmt(Math.round(v.clock.perHour * state.deadline.hoursLeft))}`} look="alarm" sub={`${fmt(state.deadline.hoursLeft)} hours away`} />}
            </StatRow>
            <Text size="small" color="color.text.subtlest">Victims found ÷ hours the bad build was live. A projection is that rate × hours, nothing more: no model, no estimate. The hold-out test in PROOF.md shows how far such a projection was off on these sessions.</Text>
          </Stack>
        </Card>
      )}
      {v.afterFix && (
        <Card accent="success" kicker="BEFORE → AFTER THE FIX">
          <Stack space="space.100">
            <Inline space="space.200" alignBlock="center" shouldWrap>
              <Stack space="space.0"><Text size="small" color="color.text.subtle">Before (bad build)</Text><Heading size="large">{`${fmt(v.confirmed)} hurt`}</Heading></Stack>
              <Text weight="bold">→</Text>
              <Stack space="space.0"><Text size="small" color="color.text.subtle">{`After build ${v.afterFix.build}`}</Text><Heading size="large">0 hurt</Heading></Stack>
            </Inline>
            <Text>{`After the fix, ${fmt(v.afterFix.drew)} ${rx ? "patients opened the medication list" : "shoppers opened the same screen"}; ${fmt(v.afterFix.protected)} of them ${rx ? "had doses" : "had prices"} the old code would have shown wrong. The fix showed all ${fmt(v.afterFix.protected)} the right ${rx ? "dose" : "price"}.`}</Text>
            <Text size="small" color="color.text.subtlest">The "after" side replays the old code on exactly what each session showed (simulated sessions); it is not a re-observed screen.</Text>
          </Stack>
        </Card>
      )}
      <Receipt v={v} />
      <Inline space="space.100" alignBlock="center">
        <Toggle id="victims-evidence" isChecked={evidence} onChange={() => setEvidence(x => !x)} label="Show the evidence" />
        <Text size="small" color="color.text.subtle">Show the evidence: every session accounted for, charts, and how other methods do</Text>
      </Inline>
      {evidence && (<Stack space="space.200">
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
      </Stack>)}
      <Heading size="small">{`Tell the ${fmt(v.confirmed)} ${rx ? "patients" : "customers"}`}</Heading>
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
      <ReadBack v={v} onRefresh={onRefresh} />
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
// Risk score and lifecycle as plain UI Kit (a Jira panel may hold one Frame; the case-file replay uses it).
function RiskSummary() {
  const [r, setR] = useState(null);
  useEffect(() => { invoke("getRisk").then(setR).catch(() => setR(null)); }, []);
  if (!r) return null;
  return (
    <Stack space="space.100">
      <Inline space="space.100" alignBlock="center"><Heading size="xsmall">Risk for this bug</Heading><Lozenge appearance={r.score >= 67 ? "removed" : r.score >= 34 ? "moved" : "success"} isBold>{`${r.score} · ${r.score >= 67 ? "high" : r.score >= 34 ? "medium" : "low"} risk`}</Lozenge></Inline>
      <DynamicTable head={{ cells: ["Axis", "Value", "Rule"].map(c => ({ key: c, content: c })) }}
        rows={r.axes.map(a => ({ key: a.key, cells: [{ key: "a", content: <Text weight="medium">{a.label}</Text> }, { key: "v", content: <Text>{`${Math.round(a.value * 100)}% · ${a.raw}`}</Text> }, { key: "r", content: <Text size="small" color="color.text.subtlest">{a.rule}</Text> }] }))} />
      <Steps steps={r.steps.map(x => ({ label: x.label, state: x.state === "warn" ? "warn" : x.state, note: x.detail }))} />
    </Stack>
  );
}

function ProofTab({ state }) {
  const B = state.baselines;
  return (
    <Stack space="space.150">
      <SectionMessage appearance="information" title="No outbound calls, no LLM calls">
        <Text>Every verdict is a Cypher query run by Relate inside the Forge function. No outside service, no language model; the Rovo agent only explains.</Text>
      </SectionMessage>
      <Text>Measured on two real open-source apps (the OpenTelemetry Astronomy Shop 3.1.0 and the Foo Medical patient portal, medplum/foomedical; both Apache-2.0), with three injected bugs on three screens. Run it yourself: <Code>npm run proof</Code> (no login, ~15 s).</Text>
      <DynamicTable
        head={{ cells: [{ key: "c", content: "Claim" }, { key: "n", content: "Number" }] }}
        rows={[
          ["Gate matches hand labels written before it ran", "19 / 19 patches (12 cart, 3 order page, 4 patient portal)"],
          ["Harmful patches that pass their test and would ship without a gate", "4 (P03, P06, P07, P12) → 0 with ShakeFix"],
          ...(state.allBugs ?? []).map(b => [`Silent victims found / true count: ${b.title.toLowerCase()}`, `${fmt(b.truthCount)} / ${fmt(b.truthCount)}, 0 false alarms`]),
          ["Log search (no graph)", `${fmt(B.logSearch.found)} flagged, ${fmt(B.logSearch.falseAlarms)} false alarms`],
          ["Same screen + product as the reporter", `${B.sameAsReporter.recall}% recall`],
          ["10 real human fixes from the shop's history", "ALLOW 3 · HOLD 1 · BLOCK 6 (published as a miss)"],
          ["AI agent alone vs with the gate (same ticket)", "HOLD (no test, unasked extra change) vs ALLOW (new test, nothing extra)"],
          ["24 real merged AI-agent PRs (one public app)", "both that later needed a fix were held or blocked; also 19 of 22 fine ones (too strict, published)"],
          ["The clock: people an hour while the bad build was live", "cart 54.7 · patient portal 20.9 · order page 38.5 (live); hold-out error ≤ 9%"],
          ["Exposure: people a day who see what a patch changes", "cart-only fix 1,737 on 1 screen · shared-component patch 2,001 on 4 screens"],
          ["Case file: teammate questions answered (scripted story)", "shared record 10 / 10 · best single writer alone 1 / 10"],
          ["Before → after the fix (replay of the old code on post-fix sessions)", "cart: 417 of 459 protected · patient portal: 191 of 308 protected"],
        ].map(([c, n], i) => ({ key: `p${i}`, cells: [{ key: "c", content: c }, { key: "n", content: n }] }))}
      />
      <Text size="small" color="color.text.subtlest">Sessions are simulated from each app's own load model. See MISSES.md in the repository for everything that did not work.</Text>
      <RiskSummary />
    </Stack>
  );
}

// Crash counts from Sentry: for a crash, Sentry already counted who hit it. Shown on any issue that names a Sentry
// issue (or, with a shake, a crash on the same screen and build). Nothing shows until a team uploads crashes.
function SentryCrashes() {
  const [c, setC] = useState(null);
  useEffect(() => { invoke("getCrashes").then(setC).catch(() => setC(null)); }, []);
  if (!c?.uploaded) return null;
  if (!c.matched.length) return <Text size="small" color="color.text.subtlest">No Sentry crash matches this issue ({fmt(c.total)} uploaded). Put the Sentry issue link or short id in the description to show its count here.</Text>;
  return (
    <Box xcss={card}>
      <Stack space="space.100">
        <Heading size="small">{c.matched.length === 1 ? `Sentry: ${fmt(c.matched[0].users)} people hit this crash` : `Sentry: ${c.matched.length} crashes, ${fmt(c.matched.reduce((n, g) => n + g.users, 0))} people in all`}</Heading>
        {c.matched.map(g => (
          <Text key={g.id}><Code>{g.shortId ?? g.id}</Code> {g.title ? `${g.title}. ` : ""}{g.inWords}</Text>
        ))}
        <Text size="small" color="color.text.subtlest">{c.how === "named" ? "Matched by the Sentry issue this Jira issue names." : "Matched by screen and build: the crash happened where this bug was reported. Check it is the same bug."} Counted by Sentry, not by ShakeFix; uploaded {new Date(c.uploadedAt).toISOString().slice(0, 10)}.</Text>
      </Stack>
    </Box>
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
  if (!state.shake) return <Stack space="space.200"><SentryCrashes /><Attach bugs={state.bugs} map={state.codeMap} onDone={load} /></Stack>;

  const v = state.victims;
  return (
    <Stack space="space.200">
      <Header state={state} />
      <Tabs id="shakefix-tabs">
        <TabList>
          <Tab>{state.gate ? `Fix it safely · ${state.gate.verdict}` : "Fix it safely"}</Tab>
          <Tab>{v?.status === "done" ? `Who it hurt (${fmt(v.confirmed)})` : "Who it hurt"}</Tab>
          <Tab>Case file</Tab>
          <Tab>Who to call</Tab>
          <Tab>Proof</Tab>
        </TabList>
        <TabPanel><Box paddingBlock="space.150"><Stack space="space.300"><GateTab patches={state.patches} gate={state.gate} review={state.review} backtest={state.backtest} route={state.shake.route} onGated={load} /><Stack space="space.100"><Heading size="small">What a fix may touch</Heading><ScopeTab scope={state.scope} /></Stack></Stack></Box></TabPanel>
        <TabPanel><Box paddingBlock="space.150"><Stack space="space.200"><SentryCrashes /><VictimsTab state={state} onRefresh={load} /></Stack></Box></TabPanel>
        <TabPanel><Box paddingBlock="space.150"><CaseTab key={`${state.gate?.at ?? 0}-${state.gate?.signOffs?.length ?? 0}-${v?.status ?? "none"}-${v?.confirmed ?? ""}`} /></Box></TabPanel>
        <TabPanel><Box paddingBlock="space.150"><WhoTab /></Box></TabPanel>
        <TabPanel><Box paddingBlock="space.150"><ProofTab state={state} /></Box></TabPanel>
      </Tabs>
      <Text size="small" color="color.text.subtlest">Three jobs: find who the bug hurt, let AI fix it without breaking more, keep everyone on the same page. AI proposes, the graph decides, a person approves anything on HOLD. Also in Rovo chat, for coding agents over MCP, and as a Bitbucket merge check.</Text>
    </Stack>
  );
}

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
