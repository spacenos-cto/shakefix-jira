# ShakeFix for Jira — Privacy policy

Last updated: 12 December 2026.

ShakeFix for Jira is a Forge app. It runs on Atlassian's infrastructure and makes **no outbound network calls** and **no language-model calls**.

## What the app stores (in Forge storage on your Atlassian site)

1. **Shake reports** attached to Jira work items (as an issue property): the screen, the element the user pointed at, the build, a session id and the text the user typed.
2. **Gate results and silent-victim results** per work item (session ids, simulated user ids in the demo, products and prices shown).
3. **Code owners** set by a Jira admin in ShakeFix settings: a path prefix and an **Atlassian account ID** per row.
4. The account ID of the person who clicks **"I checked this: record the evidence"**, inside the Jira comment it posts.

## What it does not do

- It sends nothing outside your Atlassian site. No analytics, no tracking, no third parties.
- It never messages your customers. Notices are drafted into Jira work items for a person to review.

## Where data lives and how to delete it

All data stays in your Atlassian site's Forge storage and Jira. Uninstalling the app removes its Forge storage; Jira comments and work items it created stay until you delete them. Atlassian's handling of Forge data is described in the Forge Data Processing Addendum.

## Contact

See the support contact on the app's listing / installation page.
