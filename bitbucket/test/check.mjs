// Offline test of the merge check: bundles src/index.js with a fake Bitbucket and gates real labelled patches.
import { buildSync } from "esbuild";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("..", import.meta.url));
buildSync({ entryPoints: [root + "test/entry.js"], bundle: true, platform: "node", format: "esm", outfile: root + ".cache/check.mjs", logLevel: "warning",
  alias: { "@forge/api": root + "test/fake-api.js" } });
await import("../.cache/check.mjs");
