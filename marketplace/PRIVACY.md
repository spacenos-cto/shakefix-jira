# ShakeFix for Jira: Privacy policy

Last updated: 13 December 2026. Publisher: Venkatesh Devale (Spacenos), cto@spacenos.com.

## What ShakeFix is
ShakeFix for Jira is an Atlassian Forge app. It runs entirely on Atlassian's Forge platform, inside your Atlassian site.

## What data ShakeFix processes
- **Jira data, as the user who opens it:** issues, issue properties, comments and links needed to show the ShakeFix panel, ShakeFix Triage and Autopilot.
- **Bug reports** sent by your web app with the ShakeFix widget: the page path, the names of the components under the user's finger, the build, the words the user typed, an optional screenshot the user chose to attach, and optional session and user ids your app passes.
- **Code maps** your CI uploads: file names, component names, line ranges, routes and test ids. No source code.
- **Sessions and return activity** your team uploads: session ids, internal user ids, builds, times, and the screens opened. Uploads that look like email addresses are refused.
- **Teamwork Graph data**, read-only and as the user: teams, team members, work items and pull requests, to show "Who to call".
- **Settings and an audit log** of ShakeFix actions.

## Where it is stored
Only in Atlassian's Forge storage for your site (Forge key-value storage and Jira issue properties/attachments). ShakeFix runs no servers of its own and sends no data anywhere outside Atlassian: the app makes no outbound network calls and calls no language model.

## Who can see it
People in your Atlassian site with access to the related Jira issues and projects. The publisher has no access to your data.

## Notices to your users
ShakeFix drafts notices as Jira tasks for a person in your team to review. The app never contacts your users.

## Retention and deletion
Data stays until you delete the related issues or settings, or uninstall the app. Uninstalling removes the app's Forge storage. ShakeFix stores Atlassian account ids only (never names or emails) and reports them to Atlassian's personal data reporting API every week; when an account is closed, ShakeFix erases that id from its settings and gate records.

## Your choices
Admins decide whether to upload code maps, sessions or return activity, and can replace upload and report keys at any time in ShakeFix settings.

## Contact
cto@spacenos.com
