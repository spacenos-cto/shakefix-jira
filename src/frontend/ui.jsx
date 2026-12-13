// ShakeFix design kit v2, built only on @forge/react + Atlassian design tokens (no hex, no gradients, no fonts).
// Idea: "an instrument panel for a release". Every surface says three things in the same order:
//   1. a quiet label (what is this),  2. one loud fact (the number or the verdict),  3. why (the rule behind it).
// Colour is never the only signal: every state also has an icon AND a word.
import React from "react";
import { Box, Heading, Icon, Inline, Lozenge, Stack, Text, xcss } from "@forge/react";

// ---------- surfaces ----------
const raised = {
  backgroundColor: "elevation.surface.raised",
  boxShadow: "elevation.shadow.raised",
  borderRadius: "radius.large",
};
export const cardStyle = xcss({ ...raised, padding: "space.250" });
const tileStyle = xcss({ ...raised, padding: "space.200", minWidth: "168px", flexGrow: 1, flexBasis: "0" });
const bandStyle = xcss({
  backgroundColor: "color.background.accent.blue.subtlest",
  borderColor: "color.border.brand", borderWidth: "border.width", borderStyle: "solid",
  borderRadius: "radius.large", padding: "space.300",
});
const insetStyle = xcss({
  backgroundColor: "elevation.surface.sunken", borderRadius: "radius.medium", padding: "space.150",
});
const outlineStyle = xcss({
  backgroundColor: "elevation.surface", borderColor: "color.border", borderWidth: "border.width", borderStyle: "solid",
  borderRadius: "radius.medium", padding: "space.150",
});

// A slim vertical rule in the tone's colour. Forge has no per-side borders, so this 4px Box fakes a left accent edge.
const STRIPE = {
  brand: "color.background.brand.bold", success: "color.background.success.bold", warning: "color.background.warning.bold",
  danger: "color.background.danger.bold", discovery: "color.background.discovery.bold", neutral: "color.background.neutral",
};
const stripeStyles = Object.fromEntries(Object.entries(STRIPE).map(([k, c]) => [k, xcss({ backgroundColor: c, width: "4px", minWidth: "4px", borderRadius: "radius.xsmall" })]));
export function Stripe({ tone = "brand" }) {
  return <Box xcss={stripeStyles[tone] ?? stripeStyles.neutral} />;
}
const grow = xcss({ flexGrow: 1, flexBasis: "0", minWidth: "0" });

// ---------- tones: one place that maps meaning → lozenge, icon, word ----------
export const TONE = {
  alarm: { tone: "danger", lozenge: "removed", icon: "error", word: "act now" },
  warn: { tone: "warning", lozenge: "moved", icon: "warning", word: "waiting" },
  good: { tone: "success", lozenge: "success", icon: "check-circle", word: "on track" },
  brand: { tone: "brand", lozenge: "inprogress", icon: null, word: null },
  neutral: { tone: "neutral", lozenge: "default", icon: null, word: null },
};
export const SEV = { critical: "removed", high: "moved", medium: "default" };
export const VERDICT = { ALLOW: "success", HOLD: "moved", BLOCK: "removed" };
const VERDICT_ICON = { ALLOW: "check-circle", HOLD: "warning", BLOCK: "cross-circle" };
const VERDICT_TONE = { ALLOW: "success", HOLD: "warning", BLOCK: "danger" };
export const VERDICT_WORDS = { ALLOW: "May edit", HOLD: "A person approves", BLOCK: "Do not ship" };
export const fmt = n => (n == null ? "–" : Number(n).toLocaleString("en-US"));

// ---------- building blocks ----------
// Small caps-style label above things ("SEVERITY RULE", "NEXT STEP").
export function Kicker({ children, tone = "subtlest" }) {
  return <Text size="small" weight="bold" color={tone === "brand" ? "color.text.brand" : "color.text.subtlest"}>{children}</Text>;
}

// A lozenge that keeps its own width inside stacks and table cells.
export function Badge({ appearance = "default", bold = true, children }) {
  return <Inline><Lozenge appearance={appearance} isBold={bold}>{children}</Lozenge></Inline>;
}

// A gate verdict: icon + bold lozenge, so ALLOW / HOLD / BLOCK read without colour.
export function Verdict({ v, withWords = false }) {
  if (!v) return <Lozenge>not checked</Lozenge>;
  return (
    <Inline space="space.075" alignBlock="center">
      <Icon glyph={VERDICT_ICON[v] ?? "info"} label={v} size="small" />
      <Lozenge appearance={VERDICT[v] ?? "default"} isBold>{v}</Lozenge>
      {withWords && <Text size="small" color="color.text.subtle">{VERDICT_WORDS[v]}</Text>}
    </Inline>
  );
}
export const verdictTone = v => VERDICT_TONE[v] ?? "neutral";

// The one-line trust promise, shown wherever a verdict appears.
export function TrustNote({ children = "Decided by your code graph, not an AI" }) {
  return (
    <Inline space="space.075" alignBlock="center">
      <Icon glyph="lock" label="" size="small" />
      <Text size="small" color="color.text.subtle">{children}</Text>
    </Inline>
  );
}

// ---------- cards ----------
// A raised card. Optional accent stripe on the left (tone), kicker over the title, actions on the right.
export function Card({ title, description, kicker, actions, accent, children }) {
  const body = (
    <Stack space="space.200">
      {(title || actions || kicker) && (
        <Inline spread="space-between" alignBlock="start" shouldWrap space="space.150">
          <Stack space="space.050">
            {kicker && <Kicker>{kicker}</Kicker>}
            {title && <Heading size="xsmall">{title}</Heading>}
            {description && <Text size="small" color="color.text.subtle">{description}</Text>}
          </Stack>
          {actions}
        </Inline>
      )}
      {children}
    </Stack>
  );
  return (
    <Box xcss={cardStyle}>
      {accent ? <Inline space="space.200" alignBlock="stretch"><Stripe tone={accent} /><Box xcss={grow}>{body}</Box></Inline> : body}
    </Box>
  );
}

// A flat, outlined card for things that sit inside another card (rule cards, people, options).
export function Panel({ accent, children }) {
  return (
    <Box xcss={outlineStyle}>
      {accent ? <Inline space="space.150" alignBlock="stretch"><Stripe tone={accent} /><Box xcss={grow}>{children}</Box></Inline> : children}
    </Box>
  );
}

// A sunken well for quotes, code paths and fine print.
export function Inset({ children }) {
  return <Box xcss={insetStyle}>{children}</Box>;
}

// A metric tile: quiet label, one large number, a status lozenge (alarm | warn | good), a small note.
// The stripe colour repeats the state, but the lozenge word and the icon carry it on their own.
export function Stat({ label, value, sub, look = "neutral", icon }) {
  const t = TONE[look] ?? TONE.neutral;
  return (
    <Box xcss={tileStyle}>
      <Inline space="space.150" alignBlock="stretch">
        <Stripe tone={t.tone} />
        <Box xcss={grow}>
          <Stack space="space.075">
            <Inline space="space.075" alignBlock="center">
              {(icon || t.icon) && <Icon glyph={icon || t.icon} label="" size="small" />}
              <Text size="small" weight="medium" color="color.text.subtle">{label}</Text>
            </Inline>
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <Heading size="xlarge">{value}</Heading>
              {t.word && <Lozenge appearance={t.lozenge}>{t.word}</Lozenge>}
            </Inline>
            {sub && <Text size="small" color="color.text.subtlest">{sub}</Text>}
          </Stack>
        </Box>
      </Inline>
    </Box>
  );
}

// A row of metric tiles that share the width equally.
export function StatRow({ children }) {
  return <Inline space="space.200" shouldWrap grow="fill" alignBlock="stretch">{children}</Inline>;
}

// Page header as a tinted "masthead" band: product kicker, the page's job, one sentence, trust line, actions.
// (A dark navy band would be bolder, but Heading's colour prop is not guaranteed in UI Kit, so the band stays light.)
export function PageHeader({ eyebrow = "SHAKEFIX", title, description, actions, meta }) {
  return (
    <Box xcss={bandStyle}>
      <Inline spread="space-between" alignBlock="end" shouldWrap space="space.200">
        <Stack space="space.100">
          <Kicker tone="brand">{eyebrow}</Kicker>
          <Heading size="large">{title}</Heading>
          {description && <Text color="color.text.subtle">{description}</Text>}
          <Inline space="space.200" alignBlock="center" shouldWrap>
            <TrustNote />
            {meta}
          </Inline>
        </Stack>
        {actions}
      </Inline>
    </Box>
  );
}

// "Do this next": the single most useful action on the page, so nobody has to read the whole screen to act.
export function Spotlight({ kicker = "DO THIS NEXT", title, body, tone = "brand", icon = "lightbulb", action, aside }) {
  return (
    <Card accent={tone}>
      <Inline spread="space-between" alignBlock="center" shouldWrap space="space.200">
        <Inline space="space.150" alignBlock="start">
          <Icon glyph={icon} label="" size="medium" />
          <Stack space="space.050">
            <Kicker tone="brand">{kicker}</Kicker>
            <Heading size="small">{title}</Heading>
            {body && <Text color="color.text.subtle">{body}</Text>}
          </Stack>
        </Inline>
        <Inline space="space.150" alignBlock="center">{aside}{action}</Inline>
      </Inline>
    </Card>
  );
}

// A horizontal step tracker: done (check), current (number, bold), warn (warning), todo (number, quiet).
// steps: [{ label, state: "done" | "current" | "warn" | "todo", note? }]
const stepBox = {
  done: xcss({ backgroundColor: "color.background.success", borderRadius: "radius.medium", paddingBlock: "space.075", paddingInline: "space.150" }),
  current: xcss({ backgroundColor: "color.background.selected", borderColor: "color.border.selected", borderWidth: "border.width", borderStyle: "solid", borderRadius: "radius.medium", paddingBlock: "space.075", paddingInline: "space.150" }),
  warn: xcss({ backgroundColor: "color.background.warning", borderRadius: "radius.medium", paddingBlock: "space.075", paddingInline: "space.150" }),
  todo: xcss({ backgroundColor: "color.background.neutral.subtle", borderColor: "color.border", borderWidth: "border.width", borderStyle: "solid", borderRadius: "radius.medium", paddingBlock: "space.075", paddingInline: "space.150" }),
};
export function Steps({ steps }) {
  return (
    <Inline space="space.075" alignBlock="center" shouldWrap>
      {steps.map((s, i) => (
        <Inline key={s.label} space="space.075" alignBlock="center">
          {i > 0 && <Text color="color.text.subtlest">›</Text>}
          <Box xcss={stepBox[s.state] ?? stepBox.todo}>
            <Inline space="space.075" alignBlock="center">
              {s.state === "done" ? <Icon glyph="check-circle" label="done" size="small" />
                : s.state === "warn" ? <Icon glyph="warning" label="needs attention" size="small" />
                : <Text size="small" weight="bold" color={s.state === "current" ? "color.text.selected" : "color.text.subtlest"}>{i + 1}</Text>}
              <Text size="small" weight={s.state === "current" ? "bold" : "medium"} color={s.state === "todo" ? "color.text.subtlest" : "color.text"}>{s.label}</Text>
              {s.note && <Text size="small" color="color.text.subtle">· {s.note}</Text>}
            </Inline>
          </Box>
        </Inline>
      ))}
    </Inline>
  );
}

// A section heading with an optional note, used between cards.
export function Section({ title, note, kicker, children }) {
  return (
    <Stack space="space.150">
      <Stack space="space.050">
        {kicker && <Kicker tone="brand">{kicker}</Kicker>}
        <Heading size="small">{title}</Heading>
        {note && <Text size="small" color="color.text.subtle">{note}</Text>}
      </Stack>
      {children}
    </Stack>
  );
}

// Label/value pairs in one quiet row ("Engine Relate · 41 ms · commit a1b2c3d").
export function Meta({ items }) {
  return (
    <Inline space="space.150" shouldWrap alignBlock="center">
      {items.filter(Boolean).map(([k, v]) => (
        <Inline key={k} space="space.050" alignBlock="center">
          <Text size="small" color="color.text.subtlest">{k}</Text>
          <Text size="small" weight="medium">{v}</Text>
        </Inline>
      ))}
    </Inline>
  );
}
