// ShakeFix settings (Jira admin page): who owns which part of the code, for "Who to call".
// Owners are matched by the longest path prefix, e.g. "src/frontend/components/CartItems/" -> the cart team lead.
import React, { useEffect, useState } from "react";
import ForgeReconciler, { Box, Button, ButtonGroup, DynamicTable, Heading, SectionMessage, Stack, Text, Textfield, User, UserPicker, xcss, Code, CodeBlock, Lozenge } from "@forge/react";
import { invoke } from "@forge/bridge";

const card = xcss({ padding: "space.200", backgroundColor: "elevation.surface.raised", boxShadow: "elevation.shadow.raised", borderRadius: "border.radius.200" });

// Connect your repo: CI scans the app into a code map and uploads it, so scope and gate work on your own code.
function Connect() {
  const [c, setC] = useState(null);
  const [key, setKey] = useState(null);
  const [error, setError] = useState(null);
  const load = () => invoke("getConnect").then(setC).catch(e => setError(e.message));
  useEffect(() => { load(); }, []);
  const newKey = async () => {
    setError(null);
    try { setKey((await invoke("createUploadKey")).key); await load(); } catch (e) { setError(e.message); }
  };
  const action = `- uses: spacenos-cto/shakefix-jira/cli@main
  with:
    url: \${{ secrets.SHAKEFIX_URL }}
    key: \${{ secrets.SHAKEFIX_KEY }}
    project: SHOP   # your Jira project key`;
  return (
    <Box xcss={card}>
      <Stack space="space.200">
        <Heading size="small">Connect your repo</Heading>
        <Text>ShakeFix needs a map of your app: which screen draws which component, and which tests guard them. Your CI builds it with the TypeScript compiler and uploads only that map (file and component names, line ranges, routes, test ids). No source code leaves your CI. Works with Next.js and React TypeScript apps.</Text>
        <Text weight="bold">1. Web trigger URL (save as the secret SHAKEFIX_URL)</Text>
        {c ? <Code>{c.url}</Code> : <Text>Loading…</Text>}
        <Text weight="bold">2. Upload key (save as the secret SHAKEFIX_KEY)</Text>
        {key ? (
          <SectionMessage appearance="warning" title="Copy it now: it is shown only once"><Code>{key}</Code></SectionMessage>
        ) : (
          <ButtonGroup><Button onClick={newKey}>{c?.hasKey ? "Replace the upload key" : "Create an upload key"}</Button></ButtonGroup>
        )}
        <Text weight="bold">3. Add one step to your GitHub workflow (on every push to main)</Text>
        <CodeBlock language="yaml" text={action} />
        <Text>Or from any terminal: <Code>node cli/upload.mjs --repo . --project SHOP --url $SHAKEFIX_URL --key $SHAKEFIX_KEY</Code></Text>
        <Text weight="bold">Code maps on this site</Text>
        {c?.maps?.length ? (
          <DynamicTable
            head={{ cells: ["Project", "Repo", "Commit", "Screens", "Files", "Tests", "Uploaded"].map(h => ({ key: h, content: h })) }}
            rows={c.maps.map(m => ({ key: m.project, cells: [
              { key: "p", content: <Lozenge appearance="inprogress">{m.project}</Lozenge> }, { key: "r", content: <Text>{m.repo || "–"}</Text> },
              { key: "c", content: <Code>{(m.commit || "").slice(0, 7) || "–"}</Code> }, { key: "s", content: <Text>{m.screens}</Text> },
              { key: "f", content: <Text>{m.files}</Text> }, { key: "t", content: <Text>{m.tests}</Text> },
              { key: "u", content: <Text>{new Date(m.uploadedAt).toISOString().slice(0, 16).replace("T", " ")}</Text> },
            ] }))}
          />
        ) : <Text>None yet. After the first upload, open any issue in that project: the ShakeFix panel lets you report a bug by picking the screen and component.</Text>}
        {error && <SectionMessage appearance="error" title="Something went wrong"><Text>{error}</Text></SectionMessage>}
      </Stack>
    </Box>
  );
}

// The in-app shake widget: users report a bug from the screen they are on; it arrives as a Jira issue with the page,
// the components under their finger and an optional screenshot, already mapped onto the code map.
function Widget() {
  const [c, setC] = useState(null);
  const [error, setError] = useState(null);
  const load = () => invoke("getConnect").then(setC).catch(e => setError(e.message));
  useEffect(() => { load(); }, []);
  const newKey = async () => { setError(null); try { await invoke("createReportKey"); await load(); } catch (e) { setError(e.message); } };
  const snippet = `<script src="https://cdn.jsdelivr.net/gh/spacenos-cto/shakefix-jira@main/widget/shakefix.js"></script>
<script>
  ShakeFix.init({
    url: "${c?.url ?? "<web trigger URL>"}",
    project: "SHOP",            // your Jira project key (with an uploaded code map)
    key: "${c?.reportKey ?? "<create a report key>"}",
    build: "1.4.2"              // your app version, so ShakeFix knows which build the user saw
  });
</script>`;
  return (
    <Box xcss={card}>
      <Stack space="space.200">
        <Heading size="small">Shake widget: let users report bugs from your app</Heading>
        <Text>Add two lines to your web app. Users shake the phone, press Ctrl+Shift+K or tap "Report a problem", tap what looks wrong and say what is wrong. A Jira issue appears with the page, the React components under their finger, the build, their words and an optional screenshot, already matched to your code map: open it and the fix scope is ready.</Text>
        <Text weight="bold">Report key (it goes into your web page; replace it any time)</Text>
        {c?.reportKey ? <Code>{c.reportKey}</Code> : <Text>Not set: until you create one, anyone who knows the web trigger URL can file reports.</Text>}
        <ButtonGroup><Button onClick={newKey}>{c?.reportKey ? "Replace the report key" : "Create a report key"}</Button></ButtonGroup>
        <CodeBlock language="html" text={snippet} />
        <Text size="small">Nothing is sent until the user presses Send. The screenshot uses the browser's own screen-capture prompt. No cookies, no tracking, no other servers.</Text>
        {error && <SectionMessage appearance="error" title="Something went wrong"><Text>{error}</Text></SectionMessage>}
      </Stack>
    </Box>
  );
}

// Weekly release-risk report: one Jira issue a week in the chosen project (leads get Jira's own email notification).
function Report() {
  const [project, setProject] = useState(null);
  const [msg, setMsg] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => { invoke("getReportSettings").then(r => setProject(r.project)).catch(e => setError(e.message)); }, []);
  const save = async () => { setError(null); setMsg(null); try { const r = await invoke("saveReportProject", { project }); setMsg(r.project ? `Weekly report goes to ${r.project}.` : "Weekly report turned off."); } catch (e) { setError(e.message); } };
  const now = async () => { setError(null); setMsg(null); try { const r = await invoke("sendReportNow"); setMsg(r.key ? `Report created: ${r.key}` : r.skipped); } catch (e) { setError(e.message); } };
  if (project === null) return null;
  return (
    <Box xcss={card}>
      <Stack space="space.150">
        <Heading size="small">Weekly release-risk report</Heading>
        <Text>Every week ShakeFix files one Jira issue in this project: open reported bugs worst first, people who saw a bug and are not yet told, and AI fixes waiting on a person. Watch the project (or the issue) to get it by email.</Text>
        <Textfield label="Project key" name="reportProject" defaultValue={project} onChange={e => setProject(e.target.value)} />
        <ButtonGroup><Button appearance="primary" onClick={save}>Save</Button><Button onClick={now}>Send a report now</Button></ButtonGroup>
        {msg && <SectionMessage appearance="success"><Text>{msg}</Text></SectionMessage>}
        {error && <SectionMessage appearance={/licence isn.t active/.test(error) ? "discovery" : "error"} title={/licence isn.t active/.test(error) ? "Start your ShakeFix subscription" : "Something went wrong"}><Text>{error}</Text></SectionMessage>}
      </Stack>
    </Box>
  );
}

function Settings() {
  const [owners, setOwners] = useState(null);
  const [prefix, setPrefix] = useState("src/frontend/");
  const [user, setUser] = useState(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => { invoke("getOwners").then(r => setOwners(r.owners)).catch(e => setError(e.message)); }, []);

  const save = async rows => {
    setError(null); setSaved(false);
    try { const r = await invoke("saveOwners", { owners: rows }); setOwners(r.owners); setSaved(true); } catch (e) { setError(e.message); }
  };
  const add = () => {
    if (!prefix.trim() || !user) return;
    save([...(owners ?? []).filter(o => o.prefix !== prefix.trim()), { prefix: prefix.trim(), accountId: user.id, name: user.name }]);
  };

  return (
    <Stack space="space.300">
      <SectionMessage appearance="information" title="No outbound calls, no LLM calls">
        <Text>Every ShakeFix verdict is a Cypher query run by Relate inside the Forge function. The app calls no outside service and no language model. The Rovo agent only explains the verdicts.</Text>
      </SectionMessage>
      <Connect />
      <Widget />
      <Report />
      <Box xcss={card}>
        <Stack space="space.200">
          <Heading size="small">Who to call: code owners</Heading>
          <Text>When a fix may touch a file, or a file is also drawn on other screens, the ShakeFix panel names the owner of the longest matching path prefix.</Text>
          <Textfield label="Path prefix" name="prefix" defaultValue="src/frontend/" onChange={e => setPrefix(e.target.value)} />
          <UserPicker label="Owner" name="owner" placeholder="Pick a person" onChange={setUser} />
          <ButtonGroup>
            <Button appearance="primary" onClick={add} isDisabled={!prefix.trim() || !user}>Add owner</Button>
          </ButtonGroup>
          {owners && owners.length > 0 ? (
            <DynamicTable
              head={{ cells: [{ key: "p", content: "Path prefix" }, { key: "o", content: "Owner" }, { key: "x", content: "" }] }}
              rows={owners.map((o, i) => ({ key: `o${i}`, cells: [
                { key: "p", content: <Code>{o.prefix}</Code> },
                { key: "o", content: <User accountId={o.accountId} /> },
                { key: "x", content: <Button appearance="subtle" onClick={() => save(owners.filter(x => x !== o))}>Remove</Button> },
              ] }))}
            />
          ) : owners ? <Text>No owners yet.</Text> : <Text>Loading…</Text>}
          {saved && <Text>Saved.</Text>}
          {error && <SectionMessage appearance="error" title="Could not save"><Text>{error}</Text></SectionMessage>}
        </Stack>
      </Box>
    </Stack>
  );
}

ForgeReconciler.render(<React.StrictMode><Settings /></React.StrictMode>);
