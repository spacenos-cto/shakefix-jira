// Builds demo pack 2 (data-src/pharmacy.json): the Foo Medical patient portal (medplum/foomedical, Apache-2.0)
// with one injected bug (the medication list rounds the dose: 2.5 mg shows "3 mg"), 3,000 SIMULATED patient
// sessions over 48 hours, and 3 labelled fix patches.
//   node scripts/make-pharmacy.mjs ../medical-app <dir with R01.diff R02.diff R03.diff>
// Seeded PRNG: the same input gives the same file. Medications are common real drugs at real strengths; the patients
// and their sessions are made up.
import fs from "node:fs";
import { scanApp } from "../cli/scan.mjs";

const [repo = "../medical-app", patchDir] = process.argv.slice(2);
let seed = 20261213;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const pickW = items => { const t = items.reduce((a, x) => a + x.w, 0); let r = rnd() * t; for (const x of items) if ((r -= x.w) <= 0) return x; return items[items.length - 1]; };

// id, name, dose in mg, weight (how common)
const MEDS = [
  ["RX01", "Warfarin sodium", 2.5, 6], ["RX02", "Warfarin sodium", 5, 5], ["RX03", "Warfarin sodium", 7.5, 2],
  ["RX04", "Apixaban", 2.5, 4], ["RX05", "Apixaban", 5, 6], ["RX06", "Levothyroxine", 0.05, 4], ["RX07", "Levothyroxine", 0.088, 3],
  ["RX08", "Levothyroxine", 0.125, 4], ["RX09", "Digoxin", 0.125, 2], ["RX10", "Metoprolol tartrate", 12.5, 3],
  ["RX11", "Metoprolol tartrate", 25, 6], ["RX12", "Amlodipine", 2.5, 3], ["RX13", "Amlodipine", 5, 7], ["RX14", "Lisinopril", 10, 8],
  ["RX15", "Atorvastatin", 20, 9], ["RX16", "Metformin", 500, 9], ["RX17", "Sertraline", 50, 6], ["RX18", "Alprazolam", 0.25, 3],
  ["RX19", "Clonazepam", 0.5, 3], ["RX20", "Prednisone", 5, 4], ["RX21", "Methotrexate", 2.5, 1], ["RX22", "Furosemide", 20, 5],
  ["RX23", "Carvedilol", 3.125, 2], ["RX24", "Carvedilol", 6.25, 3],
].map(([id, name, mg, w]) => ({ id, name, mg, w }));
const catalog = MEDS.map(m => ({ id: m.id, name: m.name, units: Math.trunc(m.mg), nanos: Math.round((m.mg - Math.trunc(m.mg)) * 1e9), unit: "mg" }));

const builds = [
  { id: "b1", label: "foomedical 5.2.19", deployedAt: 0 },
  { id: "b2", label: "5.2.19+dose-in-list", deployedAt: 14 },
  { id: "b3", label: "5.2.19+shakefix-3", deployedAt: 40.485 },
];
const buildAt = h => (h < 14 ? "b1" : h < 40.485 ? "b2" : "b3");

const N = 3000, sessions = [];
for (let i = 0; i < N; i++) {
  const id = `p${String(i).padStart(5, "0")}`;
  const nMeds = pickW([{ n: 1, w: 4 }, { n: 2, w: 4 }, { n: 3, w: 2 }, { n: 4, w: 1 }]).n;
  const mine = []; while (mine.length < nMeds) { const m = pickW(MEDS); if (!mine.some(x => x.name === m.name)) mine.push(m); }
  const startH = Math.round(rnd() * 48 * 10000) / 10000;
  let t = Math.round(startH * 3600), k = 0;
  const steps = [{ i: k++, route: "/", t }];
  const add = (route, extra = {}) => { t += 4 + Math.floor(rnd() * 40); steps.push({ i: k++, route, t, ...extra }); };
  const r = rnd();
  if (r < 0.58) { // the medication list: the screen with the bug
    add("/health-record/lab-results");
    add("/health-record/medications", { lines: mine.map(m => [m.id, 1]) });
    if (rnd() < 0.35) { const m = mine[Math.floor(rnd() * mine.length)]; add("/health-record/medications/:medicationId", { productId: m.id }); }
  } else if (r < 0.78) add("/health-record/vitals");
  else if (r < 0.9) add("/get-care");
  else add("/Communication");
  sessions.push({ id, user: id.replace("p", "u"), startH, endH: Math.round((t / 3600) * 10000) / 10000, build: buildAt(startH), steps });
}

// The reporter: a b2 session whose list showed warfarin 2.5 mg as "3 mg".
const shaker = sessions.find(s => s.build === "b2" && s.steps.some(st => st.lines?.some(([pid]) => pid === "RX01")));
const shakeStep = shaker.steps.find(st => st.lines);
const payload = {
  shakeId: "shake-3", demoBug: "pharmacy", session: shaker.id, build: "b2", route: "/health-record/medications", element: "medication-dose",
  componentStack: ["DoseText", "Medications"], at: shakeStep.t,
  said: "My medication list says warfarin 3 mg. My doctor prescribed 2.5 mg.",
};

// Ground truth WITHOUT the graph: every other session on a bad build whose medication list showed a dose with a fraction.
const frac = id => { const m = MEDS.find(x => x.id === id); return m.mg !== Math.round(m.mg); };
const truth = sessions.filter(s => s.id !== shaker.id && s.build === "b2" && s.steps.some(st => st.route === payload.route && st.lines?.some(([pid]) => frac(pid)))).length;

const { codegraph, appRoot } = scanApp({ repoRoot: repo });
const read = id => (patchDir ? fs.readFileSync(`${patchDir}/${id}.diff`, "utf8").replace(/\r\n/g, "\n") : null);
const pack = {
  app: { repo: "medplum/foomedical", tag: "5.2.19", sha: "e7f5bae01379bf423603aca8bd5fa22fd440ca87", licence: "Apache-2.0", appRoot },
  codegraph, catalog, builds, sessions,
  bug: { id: "pharmacy", pack: "pharmacy", title: "Medication list rounds the dose (2.5 mg shows as 3 mg)", payload, introducedIn: "b2", fixedIn: "b3",
    rule: "roundDose", screenWords: "medication list", truthCount: truth },
  patches: [
    { id: "R01", title: "Show the exact dose in DoseText + new dose test", expect: "ALLOW", diff: read("R01") },
    { id: "R02", title: "Same fix, but no regression test", expect: "HOLD", diff: read("R02") },
    { id: "R03", title: "Same fix, plus a drive-by edit to the Vaccines screen", expect: "BLOCK", diff: read("R03") },
    // R04 (added 13 Dec): R01 plus an edit to CLAUDE.md carrying a hidden bidi override. Kept in data-src/pharmacy.json
    // by hand; when regenerating, carry it over from the previous file.
  ],
};
fs.writeFileSync("data-src/pharmacy.json", JSON.stringify(pack));
console.log(`pharmacy pack: ${sessions.length} sessions, truth ${truth}, shaker ${shaker.id}, ${codegraph.nodes.Screen.length} screens, ${Math.round(JSON.stringify(pack).length / 1024)} KB`);
