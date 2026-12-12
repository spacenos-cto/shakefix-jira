// ShakeFix settings (Jira admin page): who owns which part of the code, for "Who to call".
// Owners are matched by the longest path prefix, e.g. "src/frontend/components/CartItems/" -> the cart team lead.
import React, { useEffect, useState } from "react";
import ForgeReconciler, { Box, Button, ButtonGroup, DynamicTable, Heading, SectionMessage, Stack, Text, Textfield, User, UserPicker, xcss, Code, CodeBlock, Lozenge } from "@forge/react";
import { invoke } from "@forge/bridge";

const card = xcss({ padding: "space.200", borderColor: "color.border", borderWidth: "border.width", borderStyle: "solid", borderRadius: "border.radius" });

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
