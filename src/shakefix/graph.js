// Relate (embedded openCypher graph engine, @relate/relate-wasm, Apache-2.0) inside a Forge function.
// The WASM bytes ship as base64 inside the bundle (src/data/relate-wasm.js): no network fetch, no file read,
// so it runs the same in a Forge function, in Node (npm run proof) and in tests.
import { initSync, RelateDb } from "@relate/relate-wasm";
import WASM_B64 from "../data/relate-wasm.js";

let ready = false;
export let initMs = 0;

function init() {
  if (ready) return;
  const t = Date.now();
  initSync({ module: Buffer.from(WASM_B64, "base64") });
  initMs = Date.now() - t;
  ready = true;
}

export class Graph {
  constructor() {
    init();
    this.db = new RelateDb();
    this.statements = 0;
    this.ms = 0;
  }
  run(query, params = null) {
    const env = JSON.parse(this.db.execute(query, params ? JSON.stringify(params) : null));
    if (env.error) throw new Error(`Relate: ${env.error}\n--- query ---\n${query.slice(0, 300)}`);
    this.statements++;
    this.ms += env.elapsed_ms ?? 0;
    return env.rows;
  }
  close() {
    this.db?.free();
    this.db = null;
  }
}
