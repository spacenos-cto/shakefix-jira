#!/usr/bin/env node
// Check a ShakeFix harm receipt offline: re-hash it and verify the Ed25519 signature with Node's own crypto.
//   node cli/receipt.mjs <receipt URL or saved .json file>
// Prints what the receipt says and whether it is intact. Exit code 0 = verified, 1 = not.
import { readFileSync } from "node:fs";
import { createHash, verify, createPublicKey } from "node:crypto";

const src = process.argv[2];
if (!src) { console.error("Usage: node cli/receipt.mjs <receipt URL | receipt.json>"); process.exit(2); }
let signed;
if (/^https?:/.test(src)) {
  const u = new URL(src); u.searchParams.set("format", "json");
  const res = await fetch(u);
  if (!res.ok) { console.error(`${res.status}: ${await res.text()}`); process.exit(1); }
  signed = await res.json();
} else signed = JSON.parse(readFileSync(src, "utf8"));

const canon = x => (Array.isArray(x) ? `[${x.map(canon).join(",")}]`
  : x && typeof x === "object" ? `{${Object.keys(x).filter(k => x[k] !== undefined).sort().map(k => `${JSON.stringify(k)}:${canon(x[k])}`).join(",")}}`
    : JSON.stringify(x ?? null));
const r = signed.receipt;
const hash = createHash("sha256").update(canon(r)).digest("hex");
const sameHash = hash === signed.sig.hash;
const ok = sameHash && verify(null, Buffer.from(hash, "hex"), createPublicKey(signed.sig.publicKey), Buffer.from(signed.sig.signature, "base64"));
console.log(`${r.issue} · ${r.bug.title}`);
console.log(`  reached ${r.reach.people} people · fix ${r.fix?.verdict ?? "none"} · after the fix ${r.afterFix ? "0 hurt" : "–"} · told ${r.told?.readBack ? `${r.told.readBack.people} (read back)` : r.told ? "task open" : "not yet"}`);
console.log(`  sha-256 ${hash}`);
console.log(ok ? `VERIFIED: signed by key ${signed.sig.keyId}, unchanged since ${r.publishedAt}` : `NOT VERIFIED: ${sameHash ? "the signature does not match the key" : "the content was changed after signing"}`);
process.exit(ok ? 0 : 1);
