<p align="center">
  <img src="public/favicon.svg" width="88" height="88" alt="Toolsmith logo">
</p>

<h1 align="center">Toolsmith Console</h1>

<p align="center">
  The web dashboard for <a href="https://github.com/arosyihuddin/toolsmith-mcp">Toolsmith</a>.<br>
  Approve agent requests, set tool permissions, and work with files, terminals and projects on all your Toolsmith computers from one place.
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-2861f4" alt="License: Apache-2.0"></a>
  <a href="https://console.arosyihuddin.com"><img src="https://img.shields.io/badge/try-console.arosyihuddin.com-2861f4" alt="Hosted console"></a>
</p>

<p align="center">
  <a href="#getting-started">Getting started</a> ·
  <a href="#a-tour-of-the-console">Tour</a> ·
  <a href="#faq-and-troubleshooting">FAQ</a> ·
  <a href="#self-hosting">Self-hosting</a> ·
  <a href="https://github.com/arosyihuddin/toolsmith-mcp">Toolsmith MCP</a> ·
  <a href="https://github.com/arosyihuddin/toolsmith-mobile">Mobile app</a>
</p>

---

<p align="center">
  <img src="docs/images/overview.png" alt="Console overview: a pending approval, recent activity, projects and host resources" width="900">
</p>

## What is Toolsmith Console?

[Toolsmith MCP](https://github.com/arosyihuddin/toolsmith-mcp) runs on your computer and gives AI agents such as Claude or Codex access to your files, terminal and browser. It has a small dashboard of its own. Toolsmith Console is the full version:

- **Approvals**: see what an agent wants to run and allow or deny it.
- **Tools**: decide per tool or per category what agents may do (always allow, ask first, block).
- **Projects and skills**: read and edit the notes agents share, and turn skills on per project.
- **Workspace**: a file browser, a code editor and terminals in the browser.
- **Remote Desktop, Tunnels, Processes, Logs**: see the screen, open a temporary public address, watch running processes and every tool call.
- **Several computers**: add each Toolsmith computer as an *instance* and switch between them.
- **Accounts**: every user has their own account and only sees the instances they added. Sign in with a password or with Google.

The console never talks to your agents. It only talks to your Toolsmith servers, using each server's API token, which stays on the console server and is never sent back to the browser.

## Getting started

Before you start, install Toolsmith on your computer by following the [Toolsmith quick start](https://github.com/arosyihuddin/toolsmith-mcp#quick-start). Keep its **API token** at hand (Toolsmith dashboard → API token → Show).

### Option A: use the hosted console

1. Open **https://console.arosyihuddin.com** and choose **Sign in to console**.
2. Sign in with Google, or create an account with a username and password.
3. Choose **Add instance** and fill in:
   - **Name**: anything, for example `Home PC`;
   - **Address**: an **HTTPS** address of your Toolsmith computer (see below);
   - **API token**: the token from your Toolsmith dashboard.
4. Save. The console checks the address and token, and the instance appears as online.

The hosted console runs on the internet, so it can only reach your computer through an HTTPS address. Two easy ways:

- **Tailscale Funnel**: install [Tailscale](https://tailscale.com) on the computer and run `tailscale funnel --bg 48765`. Use the `https://<computer-name>.<tailnet>.ts.net` address it prints.
- **Your own domain** behind a reverse proxy (Caddy, Nginx) with HTTPS, or a Cloudflare tunnel.

Anyone who has both the address and the API token can use your tools, so keep the token private.

### Option B: run the console on the same computer

If the console runs on the same computer as Toolsmith, it can use `http://127.0.0.1:48765` without HTTPS. See [Self-hosting](#self-hosting).

<p align="center">
  <img src="docs/images/login.png" alt="Sign-in page" width="720">
</p>

## A tour of the console

### Overview

The first page shows pending approvals, today's tool calls, recent activity, your projects and the computer's CPU, memory and GPU. Approve or deny a request right from the yellow banner.

### Approvals

Every request that needs your decision, with its exact arguments. **Allow** runs it once, **Deny** refuses it. The agent gets the answer immediately.

<p align="center">
  <img src="docs/images/approvals.png" alt="Approvals page with a pending bash command" width="900">
</p>

### Tools

All tools grouped by category. For each one choose **Always allow**, **Ask first** or **Block**, or set a whole category at once. You can also hide a tool from agents completely and add custom rules.

<p align="center">
  <img src="docs/images/tools.png" alt="Tool permissions by category" width="900">
</p>

### Projects

Agents keep one shared context per project folder: a summary, the last handoff, todos, decisions and knowledge. Here you can read and edit all of it, see which agent did what, turn skills on per project, and sync a project to another Toolsmith computer.

<p align="center">
  <img src="docs/images/projects.png" alt="Project page with the summary tab" width="900">
</p>

### Workspace: files, editor and terminal

Browse folders, preview images, see git changes and download files. Open a folder as a project in the editor, with tabs, search and source control. Start terminals that keep running when you close the page.

<p align="center">
  <img src="docs/images/files.png" alt="File browser" width="900">
</p>

<p align="center">
  <img src="docs/images/editor.png" alt="Code editor with the explorer" width="900">
</p>

<p align="center">
  <img src="docs/images/terminal.png" alt="Terminal in the browser" width="900">
</p>

### And more

- **Upstream MCP**: put other MCP servers behind Toolsmith so agents reach them through one connection, with the same permissions and approvals.
- **Browser accounts**: save website logins that the [Toolsmith Extension](https://github.com/arosyihuddin/toolsmith-extension) fills in. Agents pick an account by name and never see the password.
- **Remote Desktop**: see and control the computer's screen through [TailRemote](https://github.com/LewisOrton/tailremote) 2.5.1 or newer. The view goes through Toolsmith, so the device you watch from does not need Tailscale.
- **Tunnels**: open a temporary public HTTPS address with Cloudflare Quick Tunnel.
- **Processes and Logs**: running processes, and every tool call with its result.

## FAQ and troubleshooting

**"HTTPS is required" when adding an instance.** The console only accepts `http://` for `localhost` or `127.0.0.1`. Use an HTTPS address, see [Getting started](#getting-started).

**The instance shows as offline.** Check that Toolsmith is running (`toolsmith status`), that the address opens in a browser, and that the API token is the current one. If you regenerated the token in Toolsmith, edit the instance and paste the new one.

**I forgot my console password.** If your account is linked to Google, sign in with Google and set a new password in Settings. On a self-hosted console, the owner can use **Forgot password?** on the sign-in page with the server's recovery token (`TOOLSMITH_ADMIN_RECOVERY_TOKEN`).

**Can other people see my instances?** No. Every user only sees and manages the instances they added.

**The terminal does not open on Cloudflare Workers.** Terminals and local `cloudflared` controls need the self-hosted Bun server; Workers cannot proxy terminal WebSockets.

---

## Self-hosting

Requirements: [Bun](https://bun.sh).

    git clone https://github.com/arosyihuddin/toolsmith-console.git
    cd toolsmith-console
    bun install
    bun run build
    bun run start

Open the address it prints and create the first account; that account is the owner. For development use `bun run dev` (port 5173). The UI, control API, runtime proxy, SSE and terminal WebSocket upgrade are served by the same server.

### Deployment modes

- **Bun, self-hosted**: standalone SvelteKit server, local SQLite registry and auth database, and local cloudflared controls. Run `bun run build` and `bun run start`.
- **Cloudflare Workers**: static frontend plus the control API in `cloudflare/worker.ts`; registry and auth data use Cloudflare D1.

Cloudflare resources use the Toolsmith Console name. When moving an existing D1 database to the new resource name, export and verify its data before switching the Worker binding, and keep the previous database as a rollback backup until production verification is complete.

### Accounts and sign in with Google

The console is multi-user. The first account (created at setup, or the first Google sign-in) is the owner; the server recovery token (`TOOLSMITH_ADMIN_RECOVERY_TOKEN`) resets the owner's password only. Every user sees and manages only the instances they added.

Sign in with Google is optional and open: any verified Google account gets its own account. To turn it on:

1. In Google Cloud Console, create an OAuth client of type "Web application".
2. Add the authorized redirect URI `https://<console-host>/control/v1/auth/google/callback`.
3. Set these on the server (Bun: environment; Workers: `wrangler secret put` for the secret, `vars` for the rest):
   - `TOOLSMITH_GOOGLE_CLIENT_ID`
   - `TOOLSMITH_GOOGLE_CLIENT_SECRET`
   - `TOOLSMITH_PUBLIC_URL`, the console's public origin, for example `https://console.example.com` (used for the redirect URI; recommended behind a proxy).

The flow is the authorization-code flow with PKCE, a nonce, and a state that is bound to the browser by a short-lived cookie and consumed once. Users who signed up with Google can add a password in Settings, and an existing account can link or unlink Google there (unlinking needs a password, so the account stays reachable).

Workers deployments need the D1 migration `migrations/0003_multi_user.sql`; the Bun server applies the same change on start.

### Security and API contract

- All control API and runtime proxy endpoints require an authenticated session; `/healthz` stays public. Instance lookups, runtime proxying, terminals and health checks are scoped to the instance's owner.
- Instance credentials are stored server-side and excluded from instance responses.
- Instance base URLs must be HTTP(S), must not contain embedded credentials, query or fragment, and must use HTTPS except for loopback instances. Health checks use a timeout and do not follow redirects.
- Browser clients never supply arbitrary upstream URLs. Instance endpoints are validated and stored server-side to prevent SSRF and credential exposure.
- The Toolsmith server is authoritative for the tool catalog, exposure, permissions and approvals. The console only manages and displays those settings.
- Terminal WebSocket proxying and local cloudflared process management are not available inside Workers.

See [docs/API_CONTRACT.md](docs/API_CONTRACT.md) for the API the console uses.

### Validation

    bun run check
    bun run build

Do not run remote D1 migrations or Worker deployments during local development validation. Commit and deploy only when explicitly authorized.

## Related projects

- [Toolsmith MCP](https://github.com/arosyihuddin/toolsmith-mcp): the server that runs the tools. Test it separately from this frontend.
- [Toolsmith Extension](https://github.com/arosyihuddin/toolsmith-extension): browser control and tools for web chats.
- [Toolsmith Mobile](https://github.com/arosyihuddin/toolsmith-mobile): the console on your phone.

## Third-party programs

The Remote Desktop page shows the viewer of [TailRemote](https://github.com/LewisOrton/tailremote) (AGPL-3.0, version 2.5.1 or newer), a separate program installed on the user's machine. The console reaches it through Toolsmith MCP, which proxies the viewer unchanged; TailRemote is not bundled.

## License

Toolsmith Console is licensed under the [Apache License 2.0](LICENSE). See [NOTICE](NOTICE).
