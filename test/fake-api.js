export { default, route } from "./fakes.js";
export const asUser = (...a) => fakesApi.asUser(...a), asApp = (...a) => fakesApi.asApp(...a);
import fakesApi from "./fakes.js";
export const webTrigger = { getUrl: async key => `https://example.hello.atlassian-dev.net/x1/${key}` };
import { world } from "./fakes.js";
// Atlassian personal data reporting: accounts listed in world.closedAccounts come back "closed".
export const privacy = { reportPersonalData: async accounts => { (world.reported ??= []).push(...accounts); return accounts.filter(a => (world.closedAccounts ?? []).includes(a.accountId)).map(a => ({ accountId: a.accountId, status: "closed" })); } };
