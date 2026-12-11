// ShakeFix settings (Jira admin page): who owns which part of the code, for "Who to call".
// Owners are matched by the longest path prefix, e.g. "src/frontend/components/CartItems/" -> the cart team lead.
import React, { useEffect, useState } from "react";
import ForgeReconciler, { Box, Button, ButtonGroup, DynamicTable, Heading, SectionMessage, Stack, Text, Textfield, User, UserPicker, xcss, Code } from "@forge/react";
import { invoke } from "@forge/bridge";

const card = xcss({ padding: "space.200", borderColor: "color.border", borderWidth: "border.width", borderStyle: "solid", borderRadius: "border.radius" });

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
      <Box xcss={card}>
        <Stack space="space.200">
          <Heading size="small">Who to call: code owners</Heading>
          <Text>When a fix may touch a file, or a file is also drawn on other screens, the ShakeFix panel names the owner of the longest matching path prefix.</Text>
          <Textfield label="Path prefix" name="prefix" value={prefix} onChange={e => setPrefix(e.target.value)} />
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
