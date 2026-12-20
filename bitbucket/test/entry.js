import assert from "node:assert/strict";
import { world } from "./fake-api.js";
import { run } from "../src/index.js";
import DEMO from "../src/data/demo-data.js";
const ev = { workspace: { uuid: "{ws}" }, repository: { uuid: "{repo}" }, pullrequest: { id: 7 } };
const patch = id => DEMO.patches.find(p => p.id === id).diff;
let n = 0; const ok = async (name, fn) => { await fn(); console.log(`PASS ${++n}. ${name}`); };
world.shake = DEMO.payload;
// The shake on this PR is the cart bug, so only its 12 labelled patches apply (bug 2 and the patient portal have their own).
const cartPatches = DEMO.patches.filter(p => DEMO.bugs.cart.patchIds.includes(p.id));
for (const p of cartPatches) await ok(`${p.id} → ${p.expect} (merge ${p.expect === "ALLOW" ? "passes" : "fails"})`, async () => {
  world.diff = p.diff; const r = await run(ev);
  assert.equal(r.success, p.expect === "ALLOW", r.message);
  assert.ok(r.message.startsWith(`ShakeFix ${p.expect}`), r.message);
});
await ok("BLOCK message names the file and the reason", async () => { world.diff = patch("P07"); const r = await run(ev); assert.match(r.message, /BLOCK components\/CurrencySwitcher/); console.log("   " + r.message.split("\n").join("\n   ")); });
await ok("review weight: a shake file that says 1,450 people were hurt makes an ALLOW wait for 2 PR approvals", async () => {
  const saved = world.shake;
  world.shake = { ...DEMO.payload, peopleHurt: 1450 };
  world.diff = patch("P01");
  world.participants = [{ approved: true }];
  let r = await run(ev);
  assert.equal(r.success, false);
  assert.match(r.message, /waits for approvals on KAN-1: Review weight: 1 of 2 approvals/);
  world.participants = [{ approved: true }, { approved: true }, { approved: false }];
  r = await run(ev);
  assert.equal(r.success, true);
  assert.match(r.message, /Review weight: 2 of 2 approvals/);
  world.shake = saved; world.participants = [];
});
await ok("PR naming no Jira bug is not gated", async () => { world.title = "Bump deps"; world.branch = "chore/deps"; assert.equal((await run(ev)).success, true); world.title = "KAN-1: fix"; });
await ok("branch without a shake file is not gated", async () => { const s = world.shake; world.shake = null; const r = await run(ev); assert.equal(r.success, true); assert.match(r.message, /no shake file/); world.shake = s; });
await ok("a broken diff fails closed", async () => { world.diff = "not a diff"; const r = await run(ev); assert.equal(r.success, false); });
console.log(`\n${n} merge-check tests passed.`);
