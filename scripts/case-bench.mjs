// Case file recall test (scripted story, ours; run by npm run proof).
// Four writers work the cart bug over a day: Claude Code and Cursor (coding agents), the Rovo agent, and Dana (a
// person); ShakeFix records its facts. Then 10 questions a teammate would ask. Each is answered two ways:
//   shared  — by Relate, from the one case file (the same readCase the app runs);
//   alone   — from one writer's own notes: they can answer only if every entry the answer rests on is theirs.
// A writer's note is "out of date" when someone else later replaced or contradicted it and they never saw that.
// This measures what sharing adds on a story we wrote; it is not a study of real teams (MISSES.md).
import * as cf from "../src/shakefix/casefile.js";

export function runCaseBench() {
  const d = cf.newCase();
  let t = Date.UTC(2026, 11, 18, 8, 0);
  const at = () => (t += 15 * 60_000);
  const W = {
    claude: { by: "Claude Code", byKind: "agent" }, cursor: { by: "Cursor", byKind: "agent" },
    rovo: { by: "Rovo", byKind: "agent" }, dana: { by: "a person", byKind: "person", accountId: "dana" },
  };
  const E = {};
  E.scope = cf.recordFact(d, "scope", "Fix scope: 7 files on the path from /cart to ProductPrice", { files: ["CartItem.tsx", "CartItems.tsx", "ProductPrice.tsx"], route: "/cart", element: "ProductPrice" }, at());
  E.c1 = cf.addEntry(d, { type: "claim", text: "Root cause: the currency switcher rounds prices", ...W.cursor, asserts: { rootCauseFile: "CurrencySwitcher.tsx" }, about: ["CurrencySwitcher.tsx"] }, at());
  cf.checkClaims(d, t);
  E.c2 = cf.addEntry(d, { type: "claim", text: "Root cause: CartItem rounds the carried cents up (Math.ceil)", ...W.claude, asserts: { rootCauseFile: "CartItem.tsx" }, about: ["CartItem.tsx"] }, at());
  E.q1 = cf.addEntry(d, { type: "question", text: "Did checkout ever charge the wrong amount?", ...W.dana }, at());
  E.c3 = cf.addEntry(d, { type: "claim", text: "No: checkout charges from the server total; only the cart display was wrong", ...W.rovo, answers: [E.q1.id] }, at());
  E.c4 = cf.addEntry(d, { type: "claim", text: "Probably only a few dozen shoppers saw it", ...W.cursor, asserts: { affected: 40 } }, at());
  E.g1 = cf.recordFact(d, "gate", "Gate (P01): ALLOW. CartItem.tsx + new test", { verdict: "ALLOW", files: ["CartItem.tsx"], note: null }, at());
  E.v1 = cf.recordFact(d, "victims", "1,450 customers saw this bug and never reported it", { count: 1450 }, at());
  E.d1 = cf.addEntry(d, { type: "decision", text: "Merge P01 today and tell the 1,450", ...W.dana, restsOn: [E.g1.id, E.v1.id] }, at());
  E.q2 = cf.addEntry(d, { type: "question", text: "Should the order page get the same fix?", ...W.claude }, at());
  E.c5 = cf.addEntry(d, { type: "claim", text: "The fix changes only CartItem.tsx", ...W.claude, asserts: { onlyFiles: ["CartItem.tsx"] } }, at());
  const middayView = t;
  E.g2 = cf.recordFact(d, "gate", "Gate (P03, pushed by Cursor): HOLD. ProductPrice.tsx is drawn on 3 other screens", { verdict: "HOLD", files: ["CartItem.tsx", "ProductPrice.tsx"], note: "shared component" }, at());
  E.c6 = cf.addEntry(d, { type: "claim", text: "P03 is cleaner: fix the shared ProductPrice instead", ...W.cursor, replaces: [E.c5.id] }, at());
  const end = at();
  const v = cf.readCase(d, end);
  const vMid = cf.readCase(d, middayView);
  const ids = x => x.id;

  // Each question: what the shared case file answers (from Relate's rows), what it rests on, and the right answer.
  const Q = [
    { q: "Where is the bug?", rests: [E.c2, E.scope], answer: () => v.current.some(e => e.id === E.c2.id) && v.disagreements.some(x => x.to === E.c1.id) },
    { q: "Is the currency switcher the cause?", rests: [E.c1, E.scope], answer: () => v.disagreements.some(x => x.from === E.scope.id && x.to === E.c1.id) },
    { q: "How many people saw the bug?", rests: [E.v1], answer: () => v.current.some(e => e.id === E.v1.id) },
    { q: "Is 'a few dozen shoppers' right?", rests: [E.c4, E.v1], answer: () => v.disagreements.some(x => x.from === E.v1.id && x.to === E.c4.id) },
    { q: "Did checkout charge the wrong amount?", rests: [E.q1, E.c3], answer: () => !v.openQuestions.some(x => x.id === E.q1.id) },
    { q: "What did we decide?", rests: [E.d1], answer: () => v.decisions.some(x => x.id === E.d1.id) },
    { q: "Does that decision still stand?", rests: [E.d1, E.g1, E.g2], answer: () => v.decisions.find(x => x.id === E.d1.id)?.stands === false },
    { q: "What does the gate say about the latest patch?", rests: [E.g2], answer: () => v.current.some(e => e.id === E.g2.id) && v.replaced.some(r => r.id === E.g1.id) },
    { q: "Which questions are still open?", rests: [E.q1, E.c3, E.q2], answer: () => v.openQuestions.map(ids).join() === E.q2.id },
    { q: "At midday, did the merge decision stand?", rests: [E.d1, E.g1, E.v1], answer: () => vMid.decisions.find(x => x.id === E.d1.id)?.stands === true },
  ];
  const results = Q.map(x => ({ q: x.q, shared: !!x.answer(), rests: x.rests.map(e => e.authorId) }));
  // Alone: a writer answers only from their own notes (facts are written by ShakeFix, so nobody holds them alone).
  const writers = Object.entries(W).map(([k, w]) => ({ k, id: w.byKind === "person" ? "acct:dana" : `agent:${w.by.toLowerCase()}`, name: w.by === "a person" ? "Dana (person)" : w.by }));
  const alone = writers.map(w => ({ writer: w.name, answers: results.filter(r => r.rests.every(a => a === w.id)).length,
    outOfDate: d.entries.filter(e => e.authorId === w.id && (v.replaced.some(r => r.id === e.id) || v.disagreements.some(x => x.to === e.id))).length }));
  return {
    questions: results.length, sharedAnswers: results.filter(r => r.shared).length, results,
    bestAlone: Math.max(...alone.map(a => a.answers)), alone, outOfDateTotal: alone.reduce((s, a) => s + a.outOfDate, 0),
    entries: d.entries.length, links: d.links.length,
  };
}
