// ShakeFix's small design kit on top of Atlassian Design System tokens, so every page looks like part of Jira:
// raised white cards, quiet labels, one strong number per tile, and badges that never stretch.
import React from "react";
import { Box, Heading, Inline, Lozenge, Stack, Text, xcss } from "@forge/react";

const surface = {
  backgroundColor: "elevation.surface.raised",
  boxShadow: "elevation.shadow.raised",
  borderRadius: "border.radius.200",
};
export const cardStyle = xcss({ ...surface, padding: "space.200" });
const tileStyle = xcss({ ...surface, padding: "space.200", minWidth: "140px", flexGrow: 1, flexBasis: "0" });
const LOOK = { alarm: ["removed", "act now"], warn: ["moved", "waiting"], good: ["success", "on track"] };

// A white, raised card with an optional title and one-line description.
export function Card({ title, description, actions, children }) {
  return (
    <Box xcss={cardStyle}>
      <Stack space="space.150">
        {(title || actions) && (
          <Inline spread="space-between" alignBlock="center" shouldWrap>
            <Stack space="space.025">
              {title && <Heading size="xsmall">{title}</Heading>}
              {description && <Text size="small" color="color.text.subtle">{description}</Text>}
            </Stack>
            {actions}
          </Inline>
        )}
        {children}
      </Stack>
    </Box>
  );
}

// A metric tile: quiet label, one large number, a small note, and a status lozenge for alarm | warn | good.
export function Stat({ label, value, sub, look = "neutral" }) {
  const tag = LOOK[look];
  return (
    <Box xcss={tileStyle}>
      <Stack space="space.075">
        <Text size="small" weight="medium" color="color.text.subtle">{label}</Text>
        <Inline space="space.100" alignBlock="center">
          <Heading size="large">{value}</Heading>
          {tag && <Lozenge appearance={tag[0]}>{tag[1]}</Lozenge>}
        </Inline>
        {sub && <Text size="small" color="color.text.subtlest">{sub}</Text>}
      </Stack>
    </Box>
  );
}

// Page header: a small product line, the page's job as a heading, one sentence under it, actions on the right.
export function PageHeader({ eyebrow, title, description, actions }) {
  return (
    <Inline spread="space-between" alignBlock="end" shouldWrap space="space.200">
      <Stack space="space.075">
        {eyebrow && <Text size="small" weight="bold" color="color.text.brand">{eyebrow}</Text>}
        <Heading size="large">{title}</Heading>
        {description && <Text color="color.text.subtle">{description}</Text>}
      </Stack>
      {actions}
    </Inline>
  );
}

// A section heading with an optional note, used between cards.
export function Section({ title, note, children }) {
  return (
    <Stack space="space.150">
      <Stack space="space.025">
        <Heading size="small">{title}</Heading>
        {note && <Text size="small" color="color.text.subtle">{note}</Text>}
      </Stack>
      {children}
    </Stack>
  );
}

// A lozenge that keeps its own width inside stacks and table cells.
export function Badge({ appearance = "default", bold = true, children }) {
  return <Inline><Lozenge appearance={appearance} isBold={bold}>{children}</Lozenge></Inline>;
}

export const SEV = { critical: "removed", high: "moved", medium: "default" };
export const VERDICT = { ALLOW: "success", HOLD: "moved", BLOCK: "removed" };
export const fmt = n => Number(n ?? 0).toLocaleString("en-US");

// A row of metric tiles that share the width equally.
export function StatRow({ children }) {
  return <Inline space="space.200" shouldWrap grow="fill">{children}</Inline>;
}
