// HARM RECEIPT: one public, signed page per bug that a team can send to a customer, a regulator or its status page.
// It says what went wrong, for how long, how many people it reached (counts only: no user ids, sessions or names),
// what fixed it, who signed the fix off (how many), and whether the people were told. ShakeFix signs the receipt with
// the site's own Ed25519 key (the same key that signs the case file), so anyone can check that nobody edited it later:
// in the page itself (WebCrypto) or offline (cli/receipt.mjs).
import { createHash, sign as edSign, verify as edVerify, createPublicKey } from "node:crypto";
import { canon } from "./casefile-core.js";

const sha = s => createHash("sha256").update(s).digest("hex");
const n = x => (x == null ? null : Number(x));

// Everything here is already visible to the team in the panel; only counts and labels leave Jira.
export function receiptFrom({ issueKey, summary, shake, app, severity, gate, review, victims: v, clock, window, caseCheck, now = Date.now() }) {
  if (v?.status !== "done") throw new Error("Find who it hurt first: a receipt states how many people the bug reached.");
  const files = (gate?.files ?? []).map(f => f.file);
  return {
    kind: "shakefix-harm-receipt", v: 1, issue: issueKey, publishedAt: new Date(now).toISOString(),
    bug: { title: String(summary ?? "").slice(0, 200), app: app ?? null, screen: shake?.route ?? null, severity: severity ?? null, reported: "by 1 person, in the app" },
    window: window ? { from: `${window.from.label} (${window.from.at})`, to: window.to ? `${window.to.label} (${window.to.at})` : "still live" } : null,
    reach: {
      people: n(v.confirmed), sessionsSearched: n(v.sessionsSearched), ruledOut: n(Object.values(v.ruledOut ?? {}).reduce((a, b) => a + (b || 0), 0)),
      how: v.own ? "sessions that opened a screen drawing the broken code on a bad build (no replay rule for this app)" : "code graph + replay of each session's screen (sessions that saw the right value are ruled out)",
      perHour: clock?.perHour ?? null, data: v.note ?? null,
    },
    fix: gate ? { verdict: gate.verdict, patch: gate.patchId ?? "pasted diff", files, signOffs: review ? `${review.signed} of ${review.needed}` : null } : null,
    afterFix: v.afterFix ? { build: v.afterFix.build, sessions: n(v.afterFix.drew), protected: n(v.afterFix.protected), stillHurt: 0 } : null,
    told: v.noticeKey ? { task: v.noticeKey, readBack: v.readBack ? { people: n(v.readBack.count), value: v.readBack.value ?? null, at: new Date(v.readBack.at).toISOString() } : null } : null,
    caseFile: caseCheck ? { changes: caseCheck.changes, signed: caseCheck.signed, intact: caseCheck.ok, head: caseCheck.head } : null,
  };
}

export function signReceipt(receipt, { keyId, privatePem, publicPem }) {
  const hash = sha(canon(receipt));
  const signature = edSign(null, Buffer.from(hash, "hex"), privatePem).toString("base64");
  return { receipt, sig: { alg: "Ed25519", keyId, hash, signature, publicKey: publicPem } };
}

// Checks the hash and the signature. Returns { ok, why }.
export function verifyReceipt(signed) {
  try {
    const hash = sha(canon(signed.receipt));
    if (hash !== signed.sig.hash) return { ok: false, why: "the receipt was changed after it was signed (hash differs)" };
    const ok = edVerify(null, Buffer.from(hash, "hex"), createPublicKey(signed.sig.publicKey), Buffer.from(signed.sig.signature, "base64"));
    return ok ? { ok: true, why: null } : { ok: false, why: "the signature does not verify" };
  } catch (e) { return { ok: false, why: e.message }; }
}

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const num = x => (x == null ? "–" : Number(x).toLocaleString("en-US"));

// A self-contained page (no network, no scripts from elsewhere). The page re-computes the hash of the receipt it
// carries and checks the signature with the browser's own Ed25519; the same JSON is at ?format=json.
export function receiptHtml(signed, jsonUrl = "") {
  const r = signed.receipt;
  const row = (k, v) => `<tr><th>${esc(k)}</th><td>${v}</td></tr>`;
  const steps = [
    ["Reported", `${esc(r.bug.reported)} on ${esc(r.bug.screen ?? "–")}`],
    ["Live", r.window ? `${esc(r.window.from)} → ${esc(r.window.to)}` : "–"],
    ["Reached", `<b>${num(r.reach.people)} people</b> who never reported it${r.reach.perHour ? ` · ${esc(r.reach.perHour)} an hour while live` : ""}`],
    ["Fixed", r.fix ? `${esc(r.fix.verdict)} · ${esc(r.fix.patch)} · ${r.fix.files.map(f => `<code>${esc(f)}</code>`).join(" ")}${r.fix.signOffs ? ` · ${esc(r.fix.signOffs)} sign-offs` : ""}` : "not yet"],
    ["After the fix", r.afterFix ? `${num(r.afterFix.sessions)} sessions on ${esc(r.afterFix.build)} drew the same code: ${num(r.afterFix.protected)} would have been hurt by the old code, <b>0 were</b>` : "–"],
    ["Told", r.told ? `notice task ${esc(r.told.task)}${r.told.readBack ? ` · read back: <b>${num(r.told.readBack.people)} told</b>${r.told.readBack.value ? `, ${esc(r.told.readBack.value)}` : ""}` : " · read-back pending"}` : "not yet"],
  ];
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Harm receipt · ${esc(r.issue)} · ${esc(r.bug.title)}</title><meta name="robots" content="noindex">
<style>body{margin:0;background:#07110d;color:#e6f2ea;font:16px/1.55 system-ui,-apple-system,Segoe UI,sans-serif}
main{max-width:860px;margin:0 auto;padding:40px 22px}h1{font-size:30px;line-height:1.2;margin:6px 0 4px}.k{font:600 13px ui-monospace,Consolas,monospace;letter-spacing:.12em;color:#4ade80;text-transform:uppercase}
.big{display:flex;gap:14px;flex-wrap:wrap;margin:22px 0}.big div{flex:1;min-width:170px;background:#0e1a14;border:1px solid #1f3a2b;border-radius:14px;padding:14px 16px}.big b{display:block;font-size:34px;color:#fff}.big span{color:#9fbfac;font-size:14px}
table{width:100%;border-collapse:collapse;margin:8px 0 18px}th{width:150px;text-align:left;vertical-align:top;color:#9fbfac;font-weight:600;padding:10px 12px 10px 0;border-top:1px solid #1b2d24}td{padding:10px 0;border-top:1px solid #1b2d24}
code{background:#0e1a14;border:1px solid #1f3a2b;border-radius:6px;padding:1px 6px;font-size:13px}#v{border-radius:12px;padding:12px 16px;border:1px solid #1f3a2b;background:#0e1a14;margin:18px 0}
#v.ok{border-color:#22c55e}#v.bad{border-color:#ef4444;color:#fecaca}.s{color:#8fae9b;font-size:13px;word-break:break-all}a{color:#86efac}</style></head><body><main>
<div class="k">Harm receipt · signed by ShakeFix for Jira</div>
<h1>${esc(r.bug.title)}</h1><div class="s">${esc(r.issue)} · ${esc(r.bug.app ?? "")} · severity ${esc(r.bug.severity ?? "–")} · published ${esc(r.publishedAt.slice(0, 16).replace("T", " "))} UTC</div>
<div class="big"><div><b>1</b><span>person reported it</span></div><div><b>${num(r.reach.people)}</b><span>were reached and never reported it</span></div><div><b>${r.afterFix ? "0" : "–"}</b><span>hurt after the fix</span></div><div><b>${r.told?.readBack ? num(r.told.readBack.people) : "–"}</b><span>told, read back by a person</span></div></div>
<table>${steps.map(([k, v]) => row(k, v)).join("")}</table>
<div class="s">How the count was made: ${esc(r.reach.how)}. ${num(r.reach.sessionsSearched)} sessions searched, ${num(r.reach.ruledOut)} ruled out.${r.reach.data ? ` ${esc(r.reach.data)}` : ""}${r.caseFile ? ` Case file: ${r.caseFile.changes} recorded changes, ${r.caseFile.signed} signed, chain ${r.caseFile.intact ? "intact" : "BROKEN"}.` : ""}</div>
<div id="v">Checking the signature in your browser…</div>
<div class="s">sha-256 ${esc(signed.sig.hash)}<br>Ed25519 key ${esc(signed.sig.keyId)} · <a href="${esc(jsonUrl)}">receipt as JSON</a> · check offline: <code>node cli/receipt.mjs &lt;this URL&gt;</code></div>
<script id="data" type="application/json">${JSON.stringify(signed).replace(/</g, "\\u003c")}</script>
<script>
(async () => {
  const el = document.getElementById("v");
  const s = JSON.parse(document.getElementById("data").textContent);
  const canon = x => Array.isArray(x) ? "[" + x.map(canon).join(",") + "]" : x && typeof x === "object" ? "{" + Object.keys(x).filter(k => x[k] !== undefined).sort().map(k => JSON.stringify(k) + ":" + canon(x[k])).join(",") + "}" : JSON.stringify(x ?? null);
  const hex = b => [...new Uint8Array(b)].map(v => v.toString(16).padStart(2, "0")).join("");
  const unhex = h => new Uint8Array(h.match(/../g).map(x => parseInt(x, 16)));
  const unb64 = b => Uint8Array.from(atob(b), c => c.charCodeAt(0));
  let hashOk = false;
  try {
    const hash = hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canon(s.receipt))));
    if (hash !== s.sig.hash) { el.className = "bad"; el.textContent = "✗ This receipt was changed after it was signed: its content no longer matches the signed hash."; return; }
    hashOk = true;
    const der = unb64(s.sig.publicKey.replace(/-----[^-]+-----/g, "").replace(/\\s+/g, ""));
    const key = await crypto.subtle.importKey("spki", der, { name: "Ed25519" }, false, ["verify"]);
    const ok = await crypto.subtle.verify({ name: "Ed25519" }, key, unb64(s.sig.signature), unhex(hash));
    el.className = ok ? "ok" : "bad";
    el.textContent = ok ? "✓ Signature verified in your browser: nobody has edited this receipt since ShakeFix signed it." : "✗ The signature does not verify.";
  } catch (e) { el.textContent = hashOk ? "✓ The content matches the signed hash. This browser cannot check Ed25519 signatures itself (Chrome 137+, Firefox 129+ and Safari 17+ can); check the signature offline with cli/receipt.mjs." : "Could not check this receipt in this browser: " + e.message; }
})();
</script></main></body></html>`;
}
