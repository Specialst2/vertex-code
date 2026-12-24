# Vertex Code

**Build beyond code.** A desktop workspace for Apple Silicon macOS and x64 Windows by Spec Builds.

Vertex Code is an **unofficial fork** based on the [T3 Code source, v0.1.17](https://github.com/pingdotgg/t3code/tree/7d83e0cad934e53da313b1e4e410695d9706669d). It is independent of T3 Tools, Inc., which does not sponsor, endorse, or maintain it. The upstream desktop, conversation, and server code retains its [MIT license](LICENSE.upstream) and [branding policy](TRADEMARK.md). Original Vertex contributions are [Apache-2.0](LICENSE). See [NOTICE](NOTICE).

## Choose an app

| App | Branch | Purpose | Local build on either platform |
| --- | --- | --- | --- |
| **Vertex Code** | `main` | Stable app for everyday work | `npm run desktop:build` |
| **Vertex Labs** | `labs` | Purple icon for testing new features | `npm run desktop:labs` |

Both apps can run at the same time. Each has its own chats, settings, local server, and browser profile. They use your existing Codex sign-in. They can access the same project files or Studio places when you allow it, so use a separate checkout or a disposable place for experiments.

## Start building

1. Open **Vertex Code**. Select Codex. The app uses your existing Codex sign-in. If you need to sign in, use **Sign in with ChatGPT** through Codex. The official CLI also supports `codex login`. Your ChatGPT plan's Codex limits apply.
2. Open your place in Roblox Studio in Edit mode. If Vertex shows **Setup**, enable the built-in server once in Studio under **Assistant → … → Settings → MCP Servers → Enable Studio as MCP server**. See [Roblox's guide](https://create.roblox.com/docs/studio/mcp). Leave Studio open.
3. In Vertex, choose a project folder for file work or start without a project for Studio alone. Start a new Codex chat after the place is open. Check the Studio count and describe what you want to play.
4. Review the place name in chat. Accept read-only sharing for that turn. If several places are open, decline an unrelated place to see the next one. Review changes, screenshots, and playtests separately.
5. Try the result in Studio. **Save a copy in Studio** when you want to keep it. Vertex does not save or publish places for you.

For ordinary coding, choose a project and chat as usual. The desktop keeps the upstream conversations, model and reasoning controls, attachments, streaming activity, Git tools, and approval flow. Studio integration is specific to local Codex chats on the same Windows PC or Mac as Studio.

## Privacy and diagnostics

Vertex does not send product analytics or automatic agent feedback. It does not create a product analytics ID, attach account or device hashes to connection URLs, or save a second provider event log. This change leaves older files and browser storage untouched.

- **Chats** are stored on the machine running your Vertex server. Your chosen AI provider receives context that can include messages, code, attachments and tool results. A configured title model can also receive chat context. Sharing and connected services receive the data needed for those features.
- **Remote connections** let the selected server handle your chats. When you sign in, the client can also send its display label, device type and operating system to that server to identify the session.
- **Usage** can read provider transcripts on the server with usage access enabled to calculate token counts and estimated costs. The dashboard receives totals and source details, including host names and folder paths, to avoid counting sessions twice. Vertex downloads the public price list from GitHub without sending transcripts or usage totals in that request.
- **Diagnostics** include local logs, traces and resource usage. The desktop sends interface traces to its local server. Check **Settings → Maintenance → View diagnostics → OpenTelemetry export** for any saved receivers. Logs and traces can include identifiers, paths and error details. To keep them local, clear saved endpoints and restart Vertex. Environment endpoints also require `VERTEX_ALLOW_OTLP_ENV=1`. Leave it unset to ignore inherited collectors.
- **Codex feedback** is separate. The built-in composer asks before sending `/feedback` to OpenAI with the thread ID and diagnostic logs. Logs may include chat text, code and file paths. Cancel to keep the draft and skip the upload.
- **Updates** contact GitHub for the app's release feed. The update check does not include chat history.

## What Studio can do

Vertex selects relevant guidance from 14 development guides and builds a partial scene index for each shared turn. It can inspect the hierarchy and scripts, propose Luau and instance edits, measure geometry, request a viewport image, run a short playtest, and check console output. Availability depends on the live tools, permissions, and mode in Studio.

- Sharing can include scripts and console output. Chat history can retain shared text, previews, and screenshots. Keep secrets out of your places and prompts. File permissions and Studio consent are separate. Stay in supervised mode and review commands as well as code.
- Edits use a supported subset of classes and properties, up to 48 expanded paths per batch. Review the proposed code before allowing it. Playtests run the place's scripts, which can have external effects. Avoid testing on production data.
- Edits may partially apply if Studio fails. Keep a backup. After a disconnect or interrupted playtest, check the result and stop Play in Studio if necessary. Inspect the place again before retrying. There is no automatic rollback.
- If tools are missing after opening or changing places, return to Vertex and start a new chat. If Studio itself prompts you for permission, review that prompt there.

## Run from source

Use Node 26.14.0, pnpm 12.26.0, Rust with Cargo on PATH, Git, and the official [Codex CLI](https://developers.openai.com/codex/cli/). Sign in locally on each machine. Install Studio on each machine you use for game work. The Windows helper uses Roblox's own launcher in `%LOCALAPPDATA%\Roblox\mcp.bat`.

- On Apple Silicon macOS install Xcode and its command-line tools.
- On x64 Windows install the MSVC Rust toolchain, Visual Studio C++ Build Tools and Windows SDK. From the checkout, run `. ./scripts/windows-env.ps1` in PowerShell. This uses an existing npm installation to put the pinned tools in the ignored `.vertex-tools` folder and adds them to this shell's PATH.

On either computer, use the same feature branch. Before switching computers, commit and push your work. On the other machine, check for local changes, run `git fetch origin --prune`, switch to that branch, then run `git pull --ff-only`. Reinstall locked dependencies on each platform. The repository syncs source code. Local history, authentication and signing material stay on each computer.

```sh
pnpm install --frozen-lockfile
npm run check
npm run dev
```

Quit the development window before packaging. Each packaging command builds the current checkout. Run one at a time because both use the same intermediate files.

## Custom frontends

From the repository root, run `npm run dev:web`. In the desktop View menu, choose the custom frontend option and enter the local URL printed by the dev server. You can also choose a built web folder containing `index.html`. Only load code you trust. A custom frontend can use your connected environments and run commands with your permissions. Return to the bundled frontend from View.

## Multiple accounts

Use one account per provider when possible. Before adding another account, check which account is active and which workspace it can access. Sign-in sessions, model access and usage limits can differ between accounts. Follow your provider's terms for account and quota use.

## Workflows

Enable **Workflows** in Settings under Labs. Open Workflows from the command palette and start with the editor's template. A file registers a workflow by calling `Vertex.workflow` at the top level. Keep workflow files in the server's workflows folder and review them before running them. Existing files that use `T3.workflow` still work.

## Install and verify Windows builds

The Code installer is under `release/` and the Labs installer is under `release/labs/`. Run the matching `*-win-x64.exe` for a per-user install with Desktop and Start menu shortcuts. The installers accept `/S` for silent installation. Default locations are `%LOCALAPPDATA%\Programs\vertex-code` and `%LOCALAPPDATA%\Programs\vertex-labs`. Each app has its own uninstaller.

Run these checks on a local build before installation. The Windows Labs release job also runs the installer and checks the installed executable before signing the update. The smoke test uses temporary state, disables Studio discovery and makes no model request. It checks packaged dependencies, loads the hidden renderer and requires a live backend HTTP response. A failed backend start fails the test even if a retry succeeds.

```powershell
node --test scripts/vertex-windows.test.mjs
node scripts/vertex-smoke.mjs "release/win-unpacked/Vertex Code.exe" 2.0.0
node scripts/vertex-smoke.mjs "release/labs/win-unpacked/Vertex Labs.exe" 2.0.0-labs.0.1
```

Local Labs packages use build `0.1`. GitHub allocates published Labs builds as `1.<workflow run number>`. A stable release uses the manual version as its build. Both platforms receive the same value. Local builds, tests and pushes to feature branches never advance that counter.

## Test in Labs and ship to Code

1. Push to `labs`. [Vertex updates](https://github.com/Specialst2/vertex-code/actions/workflows/vertex-updates.yml) starts Windows x64 and Apple Silicon builds together. Each platform signs and publishes its own Labs prerelease and feed as soon as its build and the shared checks pass. Windows keeps the `labs-1.N` tag and macOS uses `labs-1.N-mac`. Only the current branch head can ship. Local edits and feature branches stay local to their builds.
2. [Compare Labs with stable](https://github.com/Specialst2/vertex-code/compare/main...labs) and merge the changes you want into `main`. Merging leaves installed copies of Vertex Code unchanged.
3. To ship Vertex Code, open **Actions → Vertex updates → Run workflow**, select **main**, enter a higher stable version such as `2.0.1`, and run it. The workflow publishes the stable release and updates the stable feed. Merge fixes from `main` back into `labs`.

Both apps check their own GitHub feed about once an hour while running. Choose **Check for Updates** from the app menu for an immediate check. When a new build is available, look for the update icon at the bottom left of the sidebar. Development windows never update.

On macOS, select **Update available** to open Sparkle once the background download finishes. Sparkle normally installs verified builds on quit. Older copies without Sparkle need a one-time replacement using the matching app from `release/mac-arm64` or `release/labs/mac-arm64`.

On Windows, both apps check about 30 seconds after launch and hourly after that. The sidebar shows download progress. Vertex Code shows **Update downloaded** and installs on quit. In Vertex Labs, click **Restart to update** in the sidebar or Settings to install the verified update silently and reopen Labs. If local threads are running, Labs asks before interrupting them. A normal quit also installs a ready update and leaves the app closed. Older builds without the button can pick up this change on quit if they already support the signed Windows feed.

The Windows app reads its signed `stable-win-x64.json` or `labs-win-x64.json` feed from the `updates` branch. It verifies the channel's Ed25519 signature, product, platform and newer build before downloading the installer from GitHub Releases. It verifies the signed size and SHA-256 digest after download, before a requested restart and again at installer handoff. The first Windows feed appears with the first Windows release for that channel. These installers have no Authenticode certificate. Windows may show an unknown publisher warning on a fresh download.

On macOS each app verifies its own signed XML on the `updates` branch and the signed ZIP attached to its [GitHub release](https://github.com/Specialst2/vertex-code/releases). The `stable` and `labs` environments restrict the `VERTEX_UPDATE_KEY` secret to `main` and `labs` respectively. Keep separate Keychain backups. Never edit the signed feeds by hand. The signing job runs separately from the build. [Sparkle](https://sparkle-project.org/) and its license are bundled with the macOS app.

These apps are ad-hoc signed and lack Apple notarization. macOS may block a fresh install downloaded from GitHub. The development tools use the upstream workspace package names internally. Do not publish those packages.

Stable keeps its existing `~/.vertex-code` data and `vertex-code-v2` browser profile after the Finder rename. Labs uses `~/.vertex-labs` and the `vertex-labs` profile. Browser profiles live under the macOS Application Support directory or Windows `%APPDATA%`. Each app keeps its own `userdata/statev2.sqlite` under its home. V1 history is separate. The 0.7.0 source is preserved on branch `legacy/v1` and tag `vertex-v1-0.7.0`. Use a separate Git worktree for V1 to keep dependencies separate.
