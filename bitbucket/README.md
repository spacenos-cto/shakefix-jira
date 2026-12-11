# ShakeFix merge check for Bitbucket

The same scope gate as ShakeFix for Jira, run on every pull request. Atlassian does not let one Forge app span a Jira site and a Bitbucket workspace, so this is a second small Forge app that runs the **same engine code** (copied by `npm run sync`).

1. The Jira key comes from the PR title or branch (e.g. `KAN-1: fix cart line`).
2. The shake travels with the branch as `.shakefix/<KEY>.json`.
3. The PR diff is gated: **ALLOW** passes; **HOLD** and **BLOCK** fail with the reason and the code path. PRs that name no shaken bug are not gated; if the check itself fails, it fails closed.

```powershell
npm install
```

```powershell
npm test
```

(16 offline tests: the 12 labelled patches + no key, no shake file, broken diff.) Deploy: `forge register`, `forge deploy`, `forge install --product bitbucket`.
