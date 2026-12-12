// "Ask ShakeFix": opens Rovo chat beside the page with the ShakeFix agent and a question that fits the
// bug's next step. The agent answers by calling the same actions (scope, gate, victims), never by guessing.
import { rovo } from "@forge/bridge";

export const AGENT = { type: "forge", agentKey: "shakefix-agent", agentName: "ShakeFix" };

// step: the triage "next step" (gate | approve | rework | victims | running | tell | done | failed)
export function questionFor(key, step) {
  switch (step) {
    case "approve": return `Why is the fix for ${key} on HOLD, and what must a person check before approving it?`;
    case "rework": return `Why was the fix for ${key} blocked, and what may it touch instead?`;
    case "tell": return `Who else saw the bug in ${key} without reporting it? Show the draft notice.`;
    case "victims": case "running": return `Who else hit the bug in ${key} without reporting it?`;
    case "done": return `Summarize ${key}: what a fix may touch, the gate verdict, and who saw the bug.`;
    default: return `What may a fix for ${key} touch, and which tests must stay green?`;
  }
}

export const rovoAvailable = () => rovo.isEnabled().catch(() => false);
export const askShakeFix = prompt => rovo.open({ ...AGENT, prompt });
