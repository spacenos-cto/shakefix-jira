// Stands in for the phone: posts a shake report to the app's web trigger, and a Jira bug appears.
//   npm run shake -- <web trigger URL> <PROJECT KEY> [cart|checkout]
// Get the URL with: forge webtrigger list   (or: forge webtrigger create, pick shake-intake)
import DEMO from "../src/data/demo-data.js";

const [url, project, bug = "cart"] = process.argv.slice(2);
const shake = DEMO.bugs[bug]?.payload;
if (!shake) { console.error(`Unknown demo bug "${bug}". Use cart or checkout.`); process.exit(2); }
if (!url || !project) {
  console.error("Usage: npm run shake -- <web trigger URL> <PROJECT KEY>");
  process.exit(2);
}
const target = new URL(url);
target.searchParams.set("project", project.toUpperCase());
const res = await fetch(target, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(shake) });
const text = await res.text();
console.log(res.status, text);
process.exit(res.ok ? 0 : 1);
