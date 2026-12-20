// ShakeFix dashboard gadget: who still needs telling, and which fixes wait on a person, across the site.
// v2: a gadget is glanced at, not read. One headline sentence, three tiles, the one thing to clear, the top bugs.
import React, { useEffect, useState } from "react";
import ForgeReconciler, { Box, Heading, Icon, Inline, Link, Lozenge, SectionMessage, Spinner, Stack, Text, xcss, DonutChart } from "@forge/react";
import { invoke } from "@forge/bridge";

const fmt = n => Number(n ?? 0).toLocaleString("en-US");
const SEV = { critical: "removed", high: "moved", medium: "default" };
const tile = xcss({ padding: "space.150", backgroundColor: "elevation.surface.raised", boxShadow: "elevation.shadow.raised", borderRadius: "radius.large", minWidth: "128px", flexGrow: 1, flexBasis: "0" });
const stripe = c => xcss({ backgroundColor: c, width: "4px", minWidth: "4px", borderRadius: "radius.xsmall" });
const STRIPE = { danger: stripe("color.background.danger.bold"), warning: stripe("color.background.warning.bold"), neutral: stripe("color.background.neutral"), success: stripe("color.background.success.bold") };
const grow = xcss({ flexGrow: 1, flexBasis: "0", minWidth: "0" });
const row = xcss({ paddingBlock: "space.075", paddingInline: "space.100", borderRadius: "radius.medium", backgroundColor: "elevation.surface.sunken" });

function Tile({ label, value, tone, word }) {
  return (
    <Box xcss={tile}>
      <Inline space="space.100" alignBlock="stretch">
        <Box xcss={STRIPE[tone] ?? STRIPE.neutral} />
        <Box xcss={grow}>
          <Stack space="space.025">
            <Text size="small" weight="medium" color="color.text.subtle">{label}</Text>
            <Inline space="space.075" alignBlock="center"><Heading size="large">{value}</Heading>{word && <Lozenge appearance={tone === "danger" ? "removed" : "moved"}>{word}</Lozenge>}</Inline>
          </Stack>
        </Box>
      </Inline>
    </Box>
  );
}

function App() {
  const [g, setG] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => { invoke("getGadget").then(setG).catch(e => setError(e.message)); }, []);
  if (error) return <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>;
  if (!g) return <Inline space="space.100" alignBlock="center"><Spinner /><Text>Reading release risk…</Text></Inline>;
  const { totals, top } = g;
  const calm = !totals.untold && !totals.waiting;
  return (
    <Stack space="space.200">
      <Inline space="space.100" alignBlock="center">
        <Icon glyph={calm ? "check-circle" : "warning"} label={calm ? "All clear" : "Needs attention"} size="medium" />
        <Text weight="bold">{calm ? "All clear: everyone affected is covered and no fix waits on a person." : `${fmt(totals.untold)} people not yet told · ${fmt(totals.waiting)} ${totals.waiting === 1 ? "fix" : "fixes"} waiting on a person`}</Text>
      </Inline>
      <Inline space="space.100" shouldWrap alignBlock="stretch">
        <Tile label="People not yet told" value={fmt(totals.untold)} tone={totals.untold > 0 ? "danger" : "success"} word={totals.untold > 0 ? "act now" : null} />
        <Tile label="Fixes waiting on a person" value={fmt(totals.waiting)} tone={totals.waiting > 0 ? "warning" : "success"} word={totals.waiting > 0 ? "waiting" : null} />
        <Tile label="Open reported bugs" value={fmt(totals.open)} tone="neutral" />
      </Inline>
      {g.pipeline?.bottleneck && <SectionMessage appearance="warning" title="Clear this first"><Text>{g.pipeline.bottleneck.action}</Text></SectionMessage>}
      {g.bySeverity?.length > 0 && <DonutChart data={g.bySeverity} colorAccessor="level" valueAccessor="bugs" labelAccessor="level" title="Open bugs by severity" showMarkLabels height={220} width={360} />}
      <Stack space="space.075">
        <Text size="small" weight="bold" color="color.text.subtlest">WORST FIRST</Text>
        {top.length ? top.map((r, i) => (
          <Box key={r.key} xcss={row}>
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <Text size="small" weight="bold" color="color.text.subtlest">{String(i + 1).padStart(2, "0")}</Text>
              <Lozenge appearance={SEV[r.severity]} isBold>{r.severity}</Lozenge>
              <Link href={`/browse/${r.key}`}>{r.key}</Link>
              <Text size="small">{r.next.text}</Text>
            </Inline>
          </Box>
        )) : <Text>No open bugs reported with a shake.</Text>}
      </Stack>
      <Inline space="space.075" alignBlock="center"><Icon glyph="lock" label="" size="small" /><Text size="small" color="color.text.subtlest">Decided by your code graph, not an AI</Text></Inline>
    </Stack>
  );
}

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
