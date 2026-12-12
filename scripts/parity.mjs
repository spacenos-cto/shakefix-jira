import { scanApp } from "../cli/scan.mjs";
import * as svc from "../src/shakefix/service.js";
const cg = scanApp({ repoRoot: process.argv[2] ?? "../demo-shop" }).codegraph;
let same = 0, diff = [];
for (const bug of ["cart", "checkout"]) {
  const p = svc.demoShake("X-1", bug);
  const a = svc.fixScope(p), b = svc.fixScope(p, cg);
  const fa = a.scope.map(s => s.file + ":" + s.ifEdited).sort().join(), fb = b.scope.map(s => s.file + ":" + s.ifEdited).sort().join();
  fa === fb ? same++ : diff.push(`${bug} scope\n  demo: ${fa}\n  scan: ${fb}`);
  const ga = a.guardTests.sort().join(), gb = b.guardTests.sort().join();
  ga === gb ? same++ : diff.push(`${bug} guards demo=${ga} scan=${gb}`);
  for (const pt of svc.samplePatches(p)) {
    const d = svc.samplePatch(pt.id).diff;
    const va = svc.checkPatch(p, d).verdict, vb = svc.checkPatch(p, d, cg).verdict;
    va === vb ? same++ : diff.push(`${bug} ${pt.id}: demo ${va} scan ${vb}`);
  }
}
console.log(`same ${same}, different ${diff.length}`); console.log(diff.join("\n"));
