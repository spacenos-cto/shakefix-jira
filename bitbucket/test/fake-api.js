// In-memory Bitbucket for the offline test: one repo, one PR whose diff the test swaps.
export const world = { title: "KAN-1: fix cart line rounding", branch: "fix/kan-1", diff: "", shake: null };
export const route = (strings, ...vals) => { const value = strings.reduce((s, x, i) => s + x + (i < vals.length ? vals[i] : ""), ""); return { value }; };
const ok = (body, text) => ({ ok: true, status: 200, text: async () => (text ? body : JSON.stringify(body)) });
export const asApp = () => ({
  requestBitbucket: async r => {
    const u = r.value;
    if (u.endsWith("/diff")) return ok(world.diff, true);
    if (u.includes("/src/")) return world.shake ? ok(world.shake) : { ok: false, status: 404, text: async () => "not found" };
    if (u.includes("/pullrequests/")) return ok({ title: world.title, participants: world.participants ?? [], source: { branch: { name: world.branch }, commit: { hash: "abc123" } } });
    return { ok: false, status: 404, text: async () => "?" };
  },
});
