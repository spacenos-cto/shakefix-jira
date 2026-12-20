// Win back: of the people who silently hit a bug, who has not come back since, and who uninstalled.
// A team emails them once the fix ships ("we fixed it, here is what changed").
//
// Return activity in the demo is SIMULATED with a fixed seed, at the SAME rates for every user, so the
// list does not pretend the bug caused anyone to leave: it only finds which of the affected people are
// gone, which is who a "we fixed it" message is for. In a real app this comes from your analytics
// (last seen per user, uninstall events).
const SEED = "winback-20261212";
const RATES = { uninstalled: 0.05, left: 0.09 }; // 5% uninstall, 9% stop coming; the rest come back

function unit(s) { // FNV-1a → [0, 1)
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0) / 2 ** 32;
}

// After a session that ended at hour endH: when was the user last seen, and did they uninstall?
export function simulatedActivity(user, endH) {
  const u = unit(`${user}|${SEED}`);
  if (u < RATES.uninstalled) return { lastSeenH: endH, uninstalledH: endH + 1 + u * 400, returned: false };
  if (u < RATES.uninstalled + RATES.left) return { lastSeenH: endH, uninstalledH: null, returned: false };
  return { lastSeenH: endH + 30 + u * 200, uninstalledH: null, returned: true };
}

const fmtH = h => `day ${Math.floor(h / 24) + 1} ${String(Math.floor(h % 24)).padStart(2, "0")}:${String(Math.floor((h % 1) * 60)).padStart(2, "0")}`;

const money = x => (/^[\d,]+\.\d\d$/.test(String(x)) ? `$${x}` : String(x)); // a price gets its $; a dose keeps its mg
// victims: unpacked rows { session, user, build, firstSeen (seconds since the demo's start), productName, shown, right }
// fixedAtH: when the fix shipped; anyone seen after it has used the fixed app already.
// activity: optional uploaded data { meta, map: user -> { seenSinceFix, uninstalled, lastSeen } } (src/activity.js).
// With it, nothing is simulated; people the upload does not mention are counted as "unknown", never as gone.
export function winBack(victims, { fixedAtH, rx = false, activity = null } = {}) {
  const gone = [];
  let unknown = 0;
  for (const v of victims) {
    if (activity) {
      const a = activity.map.get(v.user);
      if (!a) { unknown++; continue; }
      if (a.seenSinceFix && !a.uninstalled) continue;
      gone.push({ user: v.user, session: v.session, saw: `${v.productName}: ${money(v.shown)} (right: ${money(v.right)})`, lastSeen: a.lastSeen || "before the fix", uninstalled: a.uninstalled ? "yes" : null });
      continue;
    }
    const a = simulatedActivity(v.user, v.firstSeen / 3600);
    if (a.returned && a.lastSeenH > fixedAtH) continue;
    gone.push({ user: v.user, session: v.session, saw: `${v.productName}: ${money(v.shown)} (right: ${money(v.right)})`,
      lastSeen: fmtH(a.lastSeenH), uninstalled: a.uninstalledH != null ? fmtH(a.uninstalledH) : null });
  }
  const uninstalled = gone.filter(g => g.uninstalled).length;
  return {
    total: victims.length, gone: gone.length, uninstalled, stopped: gone.length - uninstalled, rows: gone,
    rates: RATES, simulated: !activity, unknown,
    source: activity ? { users: activity.meta.users, since: activity.meta.since, uploadedAt: activity.meta.uploadedAt } : null,
    email: rx
      ? "Subject: Your medication list now shows your exact dose\n\nA display error in the patient portal showed some doses rounded (for example 2.5 mg as 3 mg). It is fixed: every dose now shows exactly as prescribed. Your prescription was never changed. If the wrong number worried you or made you stop using the portal, you can sign in again any time, and your care team is happy to answer questions."
      : "Subject: We fixed the price shown in your cart\n\nFor a day our cart showed some totals one dollar high. You were always charged the right price, and the cart now shows it correctly. Thank you for shopping with us; your cart is where you left it.",
  };
}
