import fs from "node:fs";
import { scanApp } from "../cli/scan.mjs";
import * as svc from "../src/shakefix/service.js";
const cg = scanApp({ repoRoot: "../medical-app" }).codegraph;
const p = { shakeId: "PH-1", route: "/health-record/medications", element: "medication-dose", componentStack: ["DoseText", "Medications"], said: "x" };
const sc = svc.fixScope(p, cg);
console.log(sc.scope.map(s => `${s.ifEdited} ${s.file} ${s.alsoOn.length ? "(also " + s.alsoOn.length + " screens)" : ""}`).join("\n"), "\nguards", sc.guardTests);
for (const id of ["R01", "R02", "R03"]) {
  const r = svc.checkPatch(p, fs.readFileSync(`${process.argv[2]}/${id}.diff`, "utf8"), cg);
  console.log(id, r.verdict, r.files.map(f => `${f.verdict} ${f.file.split("/").pop()}`).join(", "), r.fixedSymbols);
}
