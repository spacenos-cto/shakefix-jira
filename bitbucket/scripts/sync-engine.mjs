// Copies the gate engine from ../shakefix-jira so both Forge apps run the exact same code and data.
// (Atlassian does not let one Forge app span a Jira site and a Bitbucket workspace, so the merge check is a second app.)
//   npm run sync
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("..", import.meta.url));
const jira = fs.existsSync(path.join(root, "..", "manifest.yml")) ? path.join(root, "..", "src") : path.join(root, "..", "shakefix-jira", "src");
for (const f of ["shakefix/core.js", "shakefix/gate.js", "shakefix/load.js", "shakefix/graph.js", "shakefix/service.js", "shakefix/clock.js", "shakefix/review.js", "data/demo-data.js", "data/queries.js", "data/relate-wasm.js"]) {
  fs.mkdirSync(path.dirname(path.join(root, "src", f)), { recursive: true });
  fs.copyFileSync(path.join(jira, f), path.join(root, "src", f));
}
console.log("engine synced from shakefix-jira");
