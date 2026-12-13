// ShakeFix dashboard gadget: who still needs telling, and which fixes wait on a person, across the site.
import React, { useEffect, useState } from "react";
import ForgeReconciler, { Box, Heading, Inline, Link, Lozenge, SectionMessage, Spinner, Stack, Text, xcss, DonutChart } from "@forge/react";
import { invoke } from "@forge/bridge";

const fmt = n => Number(n ?? 0).toLocaleString("en-US");
const tile = xcss({ padding: "space.150", backgroundColor: "elevation.surface.raised", boxShadow: "elevation.shadow.raised", borderRadius: "border.radius.200", minWidth: "140px" });
const hot = xcss({ padding: "space.150", backgroundColor: "elevation.surface.raised", boxShadow: "elevation.shadow.raised", borderRadius: "border.radius.200", minWidth: "140px" });
const SEV = { critical: "removed", high: "moved", medium: "default" };

function App() {
  const [g, setG] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => { invoke("getGadget").then(setG).catch(e => setError(e.message)); }, []);
  if (error) return <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>;
  if (!g) return <Spinner />;
  const { totals, top } = g;
  return (
    <Stack space="space.150">
      <Inline space="space.100" shouldWrap>
        <Box xcss={totals.untold > 0 ? hot : tile}><Stack space="space.0"><Text size="small" weight="medium" color="color.text.subtle">People not yet told</Text><Heading size="medium">{fmt(totals.untold)}</Heading></Stack></Box>
        <Box xcss={tile}><Stack space="space.0"><Text size="small" weight="medium" color="color.text.subtle">Fixes waiting on a person</Text><Heading size="medium">{fmt(totals.waiting)}</Heading></Stack></Box>
        <Box xcss={tile}><Stack space="space.0"><Text size="small" weight="medium" color="color.text.subtle">Open reported bugs</Text><Heading size="medium">{fmt(totals.open)}</Heading></Stack></Box>
      </Inline>
      {g.bySeverity?.length > 0 && <DonutChart data={g.bySeverity} colorAccessor="level" valueAccessor="bugs" labelAccessor="level" title="Open bugs by severity" showMarkLabels height={200} width={300} />}
      {g.pipeline?.bottleneck && <SectionMessage appearance="warning" title="Clear this first"><Text>{g.pipeline.bottleneck.action}</Text></SectionMessage>}
      {top.length ? top.map(r => (
        <Inline key={r.key} space="space.100" alignBlock="center">
          <Lozenge appearance={SEV[r.severity]} isBold>{r.severity}</Lozenge>
          <Link href={`/browse/${r.key}`}>{r.key}</Link>
          <Text size="small">{r.next.text}</Text>
        </Inline>
      )) : <Text>No open bugs reported with a shake.</Text>}
    </Stack>
  );
}

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
