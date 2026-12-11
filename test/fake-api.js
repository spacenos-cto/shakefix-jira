export { default, route } from "./fakes.js";
export const asUser = (...a) => fakesApi.asUser(...a), asApp = (...a) => fakesApi.asApp(...a);
import fakesApi from "./fakes.js";
