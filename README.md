# <img src="src-tauri/icons/vertex.svg" width="32" alt=""> Vertex Code

**Build beyond code.**

Vertex Code **0.7.0** is an open-source desktop app by **Spec Builds** for building Roblox games with Codex. Connect a game, describe your idea and review the changes in chat. Vertex selects relevant guidance from 14 Roblox playbooks automatically.

## Run locally

Install [Node.js](https://nodejs.org/) 22.12 or newer with npm, [stable Rust](https://rustup.rs/) and the [Codex CLI](https://developers.openai.com/codex/cli/). Confirm that `node --version`, `cargo --version` and `codex --version` work in the terminal used to launch Vertex. On macOS, use `source "$HOME/.cargo/env"` if Cargo isn't on your path.

| Target | Native prerequisites |
| --- | --- |
| Apple Silicon Mac | macOS 13 or later, Xcode Command Line Tools, native arm64 Rust toolchain |
| Windows 10/11 | Microsoft C++ Build Tools with Desktop development with C++, Windows SDK, MSVC Rust toolchain and WebView2 |

See the [Tauri 2 setup guide](https://v2.tauri.app/start/prerequisites/) for platform setup. On Windows, complete [Codex sandbox setup](https://developers.openai.com/codex/windows/) in the official CLI first. Run these commands at the repository root.

```sh
npm ci
npm run dev
```

1. Vertex starts a local Codex process. If prompted, choose **Sign in with ChatGPT** and complete the official flow in your browser. You can also use `codex login` and **Settings → Reconnect**. Existing ChatGPT access and usage limits apply. Vertex has no API-key field, separate subscription or telemetry service.
2. Choose **Connect Roblox Studio**. You can start with just a place open in Studio. Vertex creates a local **Studio projects** folder for chats if needed. For local work, choose **Open a local folder** instead.
3. Describe what you want the player to experience. Press Enter to send, Shift+Enter for a new line, or Stop to interrupt. While a new chat is opening, Stop cancels sending and keeps the draft. Review the affected objects and expand individual changes before approving.
4. Use **New chat** to choose a project, or hover over a project and click **+**. Select a chat to resume it. Click the chat title in the header to rename it locally.

## Connect Roblox Studio

1. Install or update [Roblox Studio](https://create.roblox.com/docs/studio/setup). Sign in there and open a place you have permission to inspect. For a first test, create an unsaved Baseplate.
2. In Studio, go to **Assistant → … → Settings → MCP Servers** and turn on **Enable Studio as MCP server**. Older versions may show **Manage MCP Servers**. Review [Roblox’s connection and permissions guide](https://create.roblox.com/docs/studio/mcp) before enabling a client.
3. Keep just the authorized place open. Select **Connect Roblox Studio** in Vertex and confirm the name. Choose **Connect & review edits** to build or **Connect read only** to explore. If you already have a local project, **Keep separate** starts a chat in Studio projects. For advanced inspection, open **Studio tools**.
4. Expand **Workspace** and select an instance to see properties and attributes. **Scripts** filters a list of paths and opens read-only Luau excerpts. **Output** shows the recent Studio log with an optional error and warning keyword filter. Use the refresh arrow to fetch new data. The explorer and scripts inspect the **Edit** data model even during a playtest. Selection is local to Vertex.
5. **Play** and **Stop** each ask for confirmation when Studio supports them. Play runs the place’s scripts, which may have external effects. Use a trusted place. Check Studio directly if a transition times out or the connection drops. Hiding the panel or quitting Vertex leaves play mode under Studio’s control.

### Author a game with Codex

The connection button below your prompt shows the game and access. Connecting there starts a new chat for authoring when needed. Existing chats remain available in the sidebar. Threads created without Studio may lack editing tools. **Studio tools** also supports local inspection without sharing and provides advanced access settings.

| Studio access | Effect |
| --- | --- |
| Read Only | Default. Codex can inspect the place, scripts and console. |
| Ask Before Editing | Vertex shows the affected objects, property changes and Luau diffs before each batch. Choose **Apply changes** or **Decline**. |
| Workspace Access | Allow supported edits to this specific place without reviewing each batch. Only use on a trusted place. |

### Describe the result

Try “Create a timed checkpoint race near spawn. Show a running time and personal best. Check that skipping the middle gate cannot win.” Vertex infers the workflow, chooses up to three relevant guides and can send a small selection of object paths and script relationships to Codex. See [Game development](docs/game-development.md) for limits and sources.

When Codex reports tasks through the Studio checklist tool or sends a [live plan](https://developers.openai.com/codex/app-server/), the checklist shows its current, upcoming and completed tasks. Without a plan, Vertex groups observed actions. A check means the agent marked a task done or the operation completed. It does not certify gameplay quality. **Details** opens available tool logs, changes and scene measurements. Approved previews stay in the conversation. After reopening a chat, progress depends on the operations returned in history.

### Inspect a scene

In a connected chat, try “Measure the entrance and kart. Check the start grid for obstacles. Show me the driver’s view and an overhead view, then suggest a single improvement.” Substitute paths from your Explorer when needed. **Scene details** expands the measurements below a tool call.

- **+ → Attach reference** adds a local PNG or JPEG. **Capture viewport** previews the shared Edit view when the connected Studio advertises capture. Remove an image with **×**. Send up to three images with a prompt on an image-capable model.
- Each agent-requested capture needs separate approval, including in Read Only. The request shows the place and optional temporary camera coordinates. Approval shares the image directly with the current Codex turn. Check visible UI for private content. Images can remain in Codex history.
- Open a thumbnail and choose **Compare with previous**. Ask for the same camera position and target before and after an edit for a meaningful comparison. A displayed preview alone cannot confirm that a model read it.
- For repeated construction, ask for measured spacing or specify a run of points. Vertex expands each object for review. A batch can include up to 192 steps. The conversation shows verified progress. Stop cancels further pages. A page already in flight can still finish.

### Review and recover

- Open **Changes** for the latest 100 operations or **Session changes** in the disconnected panel. SQLite keeps summaries between launches. Verified edits to existing objects can offer **Restore previous values** while the original connection is active. Restoration checks object identity and the edited values first. New instances and moves have no automatic rollback. After a partial batch check the verified prefix, the uncertain steps and the skipped remainder. **Check paths in current place** compares presence and class only in an active shared session. Confirm that the correct place is open and inspect property values and source separately. An interrupted request may have reached Studio. Inspect the live state before proposing a correction. Vertex never replays it automatically. Keep a backup of meaningful projects.
- Each agent playtest needs explicit approval even with Workspace Access. Review the scripts first. Play runs all place scripts, including existing code, and can have external effects. Vertex can sample runtime objects, move one test character to a part or along up to six ordered contacts, read recent output and attempt to stop. Select a finished test under **Changes** for observed values and recent Studio output. If interrupted or disconnected, verify the mode in Studio and stop manually if needed.
- Vertex does not provide deletion, publishing, saving, asset uploads, changes to Studio permissions or direct cloud operations. Save in Studio yourself if you want to keep the result.
- Sharing covers sessions in this project until you **Detach**, switch projects or quit. Collapsing the panel leaves access active. Full diffs, playtest samples and restore points stay in memory in Vertex. Reconnecting expires restore points. Codex can retain submitted scripts, tool results, output and conversation history. Never include secrets. Stop an active turn before detaching.

Vertex supplies the [official Codex MCP configuration](https://developers.openai.com/codex/mcp/) to its own App Server process. No global registration is needed for Vertex. For independent Codex CLI access, Studio offers **Quick connect → Codex CLI**. That connection has its own permissions and can expose more tools. Review any additional server aliases or plugins separately.

If no places appear, check that Studio is up to date, a place is open and the MCP switch is on. Select **Check again**. If the instance was reopened, detach the previous selection and select the new instance. If a tool is unavailable, refresh after updating Studio. [Architecture](docs/architecture.md#roblox-studio) covers supported paths, data limits and permission checks.

## Using the workspace

**Projects** groups recent chats under each folder. Click a folder to collapse or expand it. The open chat stays visible. Choose **Show more** for older chats, or search across projects with ⌘K on macOS or Ctrl+K on Windows. Use the folder icon beside **Projects** to add another folder. The **…** menu on a project lets you pin it. Opening a chat in another folder switches projects, detaches Studio sharing and resets file access to read only.

**Model and reasoning** sit beside **Send** and in **Settings**. Search by model name, select a model, then choose a reasoning level. Changes apply to your next message, even during a reply. Vertex remembers each model’s last reasoning level on this device. The menu only offers choices from the connected Codex account.

- New chats start with your last selection. To set a different default for one project, select the model and reasoning level, then choose **… → Use for new chats** on that project. **Clear project default** restores the usual behavior.
- Saved chats keep their own model and reasoning level. Chats created before this update use your last selection until you choose a model or send a message. If a choice is unavailable, Vertex uses a supported fallback.

Use **+** in the composer to add a prompt starter to your draft.

**Settings** also controls appearance and local file access. Local files default to read only. **Workspace write** permits edits to the selected folder and is independent of Studio permissions. As Codex responds, expand a command to inspect its output and exit status or expand a file to view its patch. Code blocks and link destinations can be copied without opening external content. Scroll up to pause automatic following, then use the down arrow to return to the latest message.

- **Recall a prompt.** Press ↑ in an empty composer to browse earlier prompts in this session. Press ↓ to move forward to an empty draft. Editing the text ends recall. Your current attachments stay in place and earlier images stay out of the draft.
- **Paste a screenshot.** With an image-capable model selected, paste a PNG or JPEG into the composer. Review the preview before sending. Pasted images count toward the three-image limit.
- **Find in conversation** searches the open session's prompts, replies and turn notes locally. Press Enter or Shift+Enter to cycle through matches. Escape closes Find first, even during a running turn. Tool output and the Studio panel are outside the search.

| Action | macOS | Windows |
| --- | --- | --- |
| Open a project | ⌘O | Ctrl+O |
| New chat | ⌘N | Ctrl+N |
| Search chats across projects and run commands | ⌘K | Ctrl+K |
| Find in conversation | ⌘F | Ctrl+F |
| Recall prompt text | ↑ / ↓ | ↑ / ↓ |
| Paste an image | ⌘V | Ctrl+V |
| Focus composer | ⌘L | Ctrl+L |
| Toggle sidebar | ⌘B | Ctrl+B |
| Toggle Roblox Studio | ⌘J | Ctrl+J |
| Settings | ⌘, | Ctrl+, |
| Switch between light and dark | ⌘⇧L | Ctrl+Shift+L |
| Show all shortcuts | ⌘/ | Ctrl+/ |

Use **Settings → Appearance** to follow the system theme. Drag the sidebar edge or focus it and use the arrow keys to resize. Double-click the edge to reset. Escape closes overlays or interrupts a running turn. While reviewing an approval, use the explicit **Stop turn** button.

## Development commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Launch Vite on localhost and the native app together |
| `npm run build` | Type-check and build the webview |
| `npm run check` | Type-check and run offline unit tests after installing dependencies |
| `npm run smoke` | Opt into one real, read-only Codex turn with a temporary working directory, then restart and resume it |
| `npm run desktop:build` | Produce native bundles for the host in `src-tauri/target/release/bundle/` |
| `npm run desktop:build -- --bundles app` | Build only a macOS .app |

The smoke test requires a signed-in Codex CLI. It uses account quota, leaves a thread in Codex history, and declines any approval request. It does not write project files or add a session to the Vertex index. The standalone Vite page cannot access the native bridge.

To check approval handling, run `cargo test --locked --manifest-path src-tauri/Cargo.toml live_decline -- --ignored --nocapture`. This optional test uses another live turn. It requests a temporary file change, declines the request and checks that the file was never created.

### Optional Studio checks

Keep only a **new disposable, unsaved Baseplate** open with MCP enabled. The first probe reads Studio mode through Codex without a model turn. The second starts and stops a real playtest, checks the hierarchy, properties, script discovery and output, and attempts a short source read only if a standard client player module is present. Run it only with permission to playtest. If interrupted, check that Studio has returned to Edit mode.

```sh
cargo test --locked --manifest-path src-tauri/Cargo.toml live_catalog -- --ignored --nocapture
VERTEX_DISPOSABLE_BASEPLATE=yes cargo test --locked --manifest-path src-tauri/Cargo.toml live_studio -- --ignored --nocapture
```

The optional recovery test below reassigns the Baseplate’s existing Anchored value and triggers a controlled error before the second operation inside the Studio VM. It checks that the partial result survives reopening a temporary database and that both original values still match. Use only an authorized unsaved Baseplate with its default spawn.

```sh
VERTEX_DISPOSABLE_BASEPLATE=yes cargo test --locked --manifest-path src-tauri/Cargo.toml live_recovery -- --ignored --nocapture
```

To check authoring end to end, share a disposable place with **Ask Before Editing**, start a new session and try the timed race prompt above. Open Details to verify the guide names and index count. Review both scripts before approving. Run the route Start → Finish → Split → Finish. Check for a rejected shortcut, an accepted split, a recorded best, matching HUD feedback and a return to Edit. Restart Vertex, reopen the session and inspect the saved operations without attaching Studio. Do not save the test place. This exercise uses real model quota.

## Local data and troubleshooting

- **Codex missing** — install the official CLI or set `VERTEX_CODEX_PATH` to the absolute path of a trusted executable before launching. On Windows use the native `codex.exe`. Restart Vertex after changing its environment.
- **Connection lost** — reconnect in Settings, then reopen the session to inspect the last turn before sending it again. If the CLI is out of date, update it. The live reference version for this milestone is 0.179.0.
- **History missing** — only sessions started in Vertex are indexed. Codex must still have the corresponding thread to restore a conversation. Sessions with Studio records can open their local summaries even while Codex is offline. Use the Studio panel to inspect them, then reconnect and choose **Retry resume** for the conversation.
- **Session busy** — if Codex reports an active writer, Vertex shows saved history and disables sending. Close the other session or wait for it to finish, then select **Retry resume**.
- **Private data** — SQLite stores project paths, session IDs, timestamps, local titles and Studio change summaries in plain text. These include place names, object paths and changed field names. The default title uses up to 72 characters of the first prompt. The database is under `~/Library/Application Support/com.specbuilds.vertexcode/` or `%APPDATA%\com.specbuilds.vertexcode\`. Codex manages authentication and conversation files separately. Prompts and relevant context go to the configured ChatGPT service through Codex. Avoid secrets in prompts and issue reports.

## Project

Read [Architecture](docs/architecture.md) for the process, data and permission boundaries. See [AGENTS.md](AGENTS.md) for contribution and verification guidance. Vertex supports one active turn at a time. Windows runtime verification is planned for the compatibility milestone. The application does not redistribute Codex or Roblox Studio.

## License

Copyright 2026 Spec Builds. Licensed under the [Apache License 2.0](LICENSE). See [NOTICE](NOTICE). Desktop packaging includes third-party license texts and a dependency index generated from the installed packages and locked Rust dependency graph.
