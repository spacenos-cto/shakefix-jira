export { default, route } from "./fakes.js";
export const asUser = (...a) => fakesApi.asUser(...a), asApp = (...a) => fakesApi.asApp(...a);
import fakesApi from "./fakes.js";
export const webTrigger = { getUrl: async key => `https://example.hello.atlassian-dev.net/x1/${key}` };
