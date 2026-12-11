# Deploy, install and share (you run these; ~20 minutes)

Nothing here costs money. ShakeFix does not call Forge LLMs (the only paid Forge feature that would matter).

## 1. One-time setup

1. Create a free Atlassian developer site (Jira + Rovo): https://developer.atlassian.com/platform/forge/getting-started/ → "Provision a demo development site". Note the URL (e.g. `yourname.atlassian.net`).
2. Check that **Rovo** is on for the site (Rovo button in the top bar). Without it the panel and web trigger still work; the agent and MCP tools need Rovo.
3. Install the Forge CLI (needs 13.3.0 or later for `rovo:mcp`):

```powershell
npm install -g @forge/cli@latest
```

4. Log in. Forge asks for your Atlassian email and an API token you create at https://id.atlassian.com/manage-profile/security/api-tokens. Type them yourself.

```powershell
forge login
```

## 2. Register, build, deploy, install

Run from the repository folder:

```powershell
forge register
```

(gives the app its own id in `manifest.yml`; name it "ShakeFix for Jira")

```powershell
npm install
```

```powershell
npm run build:data
```

```powershell
forge lint
```

```powershell
forge deploy
```

```powershell
forge install --product jira --site yourname.atlassian.net
```

**Tell the build session** what `forge lint` and `forge deploy` print. Two things are unverified until this step:
1. the bundle size (the function bundle is ~10 MB because Relate's WASM engine ships inside it);
2. whether `forge lint` wants the new `app.rovo` metadata (required for `rovo:mcp` apps from 5 Jan 2027, which is inside judging).

## 3. Try it as a judge would

1. Create a Jira project with key `SHOP` (Scrum or Kanban, any template).
2. Make the web trigger URL and send the demo shake:

```powershell
forge webtrigger
```

(pick the site, then `shake-intake`; it prints a URL)

```powershell
npm run shake -- <URL printed above> SHOP
```

3. Open the new bug → **ShakeFix** panel → Fix scope → Gate a patch (pick P07, then P01) → Silent victims (wait ~30–60 s) → Create task.
4. Rovo: open Chat → pick the **ShakeFix** agent → ask "What may a fix for SHOP-1 touch?", then "Who else hit SHOP-1 without reporting it?". To show a gate in chat, paste a diff (e.g. `evidence/agent-run-8dec/run-a-alone.diff`) and ask "Check this patch for SHOP-1".
5. MCP (Best app with Atlassian MCP): Atlassian Administration → Apps → Sites → your site → Connected apps → ShakeFix for Jira → Tools → turn on all three. Then:

```powershell
claude mcp add --transport http shakefix https://mcp.atlassian.com/forge/<appId>
```

(`<appId>` = the UUID after `ari:cloud:ecosystem::app/` in `manifest.yml`). In Claude Code run `/mcp` to sign in, and record the agent calling `get-fix-scope` then `check-patch` (see VIDEO_SCRIPT.md, scene 5).

## 4. Installation link for judges (required by the rules)

```powershell
forge deploy -e production
```

Then in the developer console (https://developer.atlassian.com/console/myapps/) → ShakeFix for Jira → Distribution → **Start sharing** → copy the installation link into the Devpost form. Judges install it on their own site, create a `SHOP` project, and click **Attach the demo shake** in the panel (no web trigger needed).
