// CASE FILE for the Forge app: the shared core (casefile-core.js) bound to Relate's WASM build and the bundled Cypher.
// The offline agent copy (cli/case.mjs) binds the same core to its own Relate and the same Cypher file.
import { Graph } from "./graph.js";
import { parseQueries } from "./core.js";
import QUERIES from "../data/queries.js";
import { createReader } from "./casefile-core.js";

export * from "./casefile-core.js";
const reader = createReader({ Graph, Q: parseQueries(QUERIES) });
export const readCase = reader.readCase;
export const whatChanged = reader.whatChanged;
