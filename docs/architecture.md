# Vertex Code 0.7.0 architecture

Vertex is a single-window Tauri application with one active session and one local App Server child. Vite listens on loopback in development. Studio manages its own local transport when enabled. Release builds load the compiled frontend from the bundle.

```text
React webview
  │  Tauri commands ↓     session events ↑
  │
Rust desktop host ────── SQLite index in the OS app data directory
  ├── Studio adapter ─── StudioMCP over stdio ──────── Roblox Studio
  │    └── Authoring gate for structured tools, approvals and restores
  │
  │  JSON-RPC over private stdin/stdout
  │
Official Codex CLI ───── Codex-managed account, local threads and tool sandbox
  └── On opt-in ──────── StudioMCP, read tool allowlist
```

## Ownership

| Module | Responsibility |
| --- | --- |
| `src/App.tsx`, `Navigation.tsx`, `Projects.tsx` | Window layout, sidebar, project and session navigation, keyboard routing, preferences |
| `src/Identity.tsx`, `controls.tsx` | Original vector mark, menu, dialog, tooltip and copy controls |
| `src/Composer.tsx`, `Conversation.tsx` | Prompt entry, connection shortcut, active turn, transcript and scroll following |
| `src/Progress.tsx`, `src/roblox/Connect.tsx` | Turn checklist, execution details, Studio discovery and explicit consent |
| `src/Markdown.tsx`, `Syntax.tsx`, `Activity.tsx` | Markdown, highlighted code, command output, per-file diffs and approval review |
| `src/workspace.ts` | Typed view state, command calls, event ordering and item updates |
| `src-tauri/src/main.rs` | Tauri commands, native folder dialog, macOS Workspace menu, managed state and shutdown |
| `src-tauri/src/process.rs` | Executable discovery, process ownership, line framing, request correlation, timeout and exit handling |
| `src-tauri/src/codex.rs` | Managed sign-in, model catalog, sandbox selection, thread and turn operations |
| `src-tauri/src/protocol.rs` | Reduced UI events and pending approval decisions |
| `src/roblox/` | Place selection, connection checks, lazy instance tree, property inspector, script reader, console and confirmations |
| `src/roblox/Review.tsx` | Studio access, before/after property values, Luau line diffs, runtime samples and restore confirmations |
| `src-tauri/src/engines/stdio.rs` | Engine-independent MCP child process, request framing and bounded responses |
| `src-tauri/src/engines/roblox.rs` | Official Studio launcher, capability checks, targeting, result projection and Codex configuration |
| `src-tauri/src/engines/roblox/{plan,author}.rs` | Typed tool definitions, validation, turn-scoped authorization, review decisions, verification and restore points |
| `src-tauri/src/engines/roblox/{edit,play}.luau` | Fixed Edit data model and local playtest programs run via Studio MCP |
| `src-tauri/src/development.rs` | Engine-independent mode objectives and deterministic guide selection |
| `src-tauri/src/engines/roblox/skills/` | Roblox guide catalog and embedded instructions |
| `src-tauri/src/engines/roblox/context.{rs,luau}` | Bounded Studio metadata sampling, local cache and prompt-specific ranking |
| `src-tauri/src/store.rs` | SQLite schema, project and chat preferences, local chat index and Studio operation journal |
| `src-tauri/src/smoke.rs` | Opt-in live probes using temporary directories and the same Rust client |

## Connection lifecycle

1. The webview creates an ordered Tauri channel. Rust stops any previous process before starting a new one. Discovery checks an optional trusted absolute `VERTEX_CODEX_PATH`, the standalone installation and absolute PATH directories. Platform fallbacks cover Homebrew and Windows npm native packages. No shell string is built from a project path.
2. Rust starts `codex app-server --listen stdio://` in the app data directory with the OpenAI provider selected. It removes the common OpenAI and Codex API-key environment variables from the child. App Server uses one line per message and omits the JSON-RPC version field. Rust sends `initialize`, waits for success, then sends `initialized`.
3. `account/read` determines whether Codex has a ChatGPT session. Only the connected state and model catalog go to the UI. On explicit sign-in, Rust calls `account/login/start` with type `chatgpt` and opens the returned HTTPS URL on an allowlisted host. Codex owns the browser callback and token storage. The client rechecks the account on login and account notifications. No raw account response, token or login URL goes to SQLite.
4. `model/list` yields visible models and their supported reasoning levels. The selection applies on subsequent turns. No hard-coded model is required.
5. A background task routes replies by numeric request ID, notifications by method, and inbound RPC requests separately. A request timeout closes the connection. Empty chat creation gets up to 120 seconds for cold startup. Stop or Escape during this step abandons the unsent request, and the draft stays available. No prompt or operation is replayed. Streaming after a turn is accepted has no fixed duration limit. The app closes stdin on shutdown and reaps the child, killing it if it fails to exit in two seconds. On disconnect the UI offers an explicit reconnect and never automatically retries a prompt.

## Projects, sessions and turns

The native picker registers project folders. SQLite stores one project row per path and one session row per Codex thread ID. The index contains local paths, timestamps and short titles from first prompts. Schema version 1 adds project pin and collapse flags, optional project model defaults and chat model choices in a transaction. Older chats start with no saved choice. The library returns indexed titles across registered folders. Sidebar grouping and pin order are independent of the active project. Following a chat into another folder uses the same validated project selection, local write reset and Studio detachment as opening the folder directly. Renaming updates only the matching project and session row. This data can be sensitive and is unencrypted. Vertex does not index unrelated Codex sessions or duplicate transcripts. Deleting the local index removes Vertex's references and leaves Codex history in place.

`src/models.ts` checks selections against the live Codex catalog. A current draft selection takes priority. A resumed session uses its stored choice, and a new chat can use the project default. Otherwise Vertex uses the device’s last model, then the catalog default or first available model. Reasoning options are validated against that model. The first accepted message records the pair in SQLite. A later explicit selection updates only the matching project and chat, even while a reply is running. Reconnecting never writes a temporary fallback over a saved choice.

Webview local storage holds appearance, sidebar width and visibility, the last selected model ID and reasoning preferences by model. The earlier single selection is read on upgrade. Drafts stay in memory per session or new project conversation and disappear when the app closes. Project write access resets on project changes and restart. macOS native menu events and webview keyboard shortcuts share the same action dispatcher.

Studio-first setup can select the dedicated `~/.vertex-code/Studio projects` folder through `studio_project`. The database stays outside that folder. Codex and Studio executable detection returns booleans. Setup help opens only fixed official URLs. The connection dialog reads the live catalog and checks the single target again when attaching. File access, sharing and write permissions remain independent.

The [App Server plan notification](https://developers.openai.com/codex/app-server/) supplies a full `turn/plan/updated` snapshot. Rust forwards only the turn identity, step labels and known statuses from the [turn protocol](https://github.com/openai/codex/blob/main/codex-rs/app-server-protocol/src/protocol/v2/turn.rs). Each update replaces the same list. The UI groups activity by turn, keeps previews in the transcript and surfaces failed or declined actions even when a plan exists. Turn end never completes a plan implicitly. Native plan notifications are transient. New Studio threads also expose a progress-only dynamic tool, `vertex_update_tasks`. It accepts at most eight short tasks for the active turn, including a blocked status. It cannot inspect or edit anything. Only successful dynamic reports are projected. Resume uses the latest returned report or falls back to returned activity.

On first send, Rust validates the project, opens `thread/start`, and binds the returned ID to that project before `turn/start`. It records the session after Codex accepts the turn. Reopening a known ID checks its project association, calls `thread/resume`, and uses returned turns or `thread/turns/list` for paginated history. Reconnect replaces the child and reattaches before the next send. User input is never used as a native process argument.

When a separate client holds an active writer, Vertex uses `thread/read` to display a snapshot. It checks the returned thread ID and provider and clears the native send target. **Retry resume** requests the same thread again. This action never forks a thread, releases another client's lock or replays a prompt.

The UI matches events to the current connection and thread. It updates messages and command output by item ID, replacing partial text on item completion. It displays up to 32,000 characters of command output. `turn/interrupt` targets the current turn. Navigation is disabled during a turn so approvals stay in view.

## Roblox Studio

### Local panel

The adapter discovers the official Studio installation in `/Applications` or the user's Applications folder on macOS. It runs `RobloxStudio.app/Contents/MacOS/StudioMCP`. The Windows launcher uses `cmd.exe /d /c .\mcp.bat` in `%LOCALAPPDATA%\Roblox`. No place name, path or prompt is interpolated into a shell command. No external plugin, browser login proxy or credentials are required by Vertex. The user signs in and enables MCP in Studio.

The panel owns one on-demand MCP process. JSON-RPC 2.0 requests are serialized over stdin/stdout after the MCP handshake. Frames are limited to 8 MiB and calls time out after 18 seconds. Vertex rejects server-initiated requests, ignores notifications, drops stderr and never logs frames. A failed transport is closed. Subsequent discovery can start a fresh client. The window closes its own child processes on exit, leaving Studio and its documents alone.

`list_roblox_studios` determines which places are connected. A successful handshake alone does not count. The panel checks for place and mode changes every five seconds while the window is visible. Opening or refreshing the panel checks the advertised `tools/list` catalog and input fields. Discovery records only instance ID, name, mode, cloud persistence and available place and game IDs. The selector handles more than one instance. Every place operation supplies its `studio_id`.

| Surface | Official tools and bounds |
| --- | --- |
| Explorer | `search_game_tree` fetches one level at a time with a 250-row request limit. The parent row is removed. The panel groups less common services. |
| Properties | `inspect_instance` reads up to 20 matching results. Duplicate names or dots can make paths ambiguous. Raw script Source is excluded. A color swatch shows approximate 8-bit RGB with the original value available on hover. |
| Scripts | `search_game_tree` with `LuaSourceContainer` requests up to 200 matches within 10 levels. The in-panel filter searches those paths. `script_read` requests 150 lines per page, capped at 95,000 characters. |
| Output | `get_console_output` provides a snapshot. Vertex keeps the last 300 lines within approximately 48,000 characters. Keyword highlights can miss errors or match ordinary text. |
| Playtest | A separate `studio_play` command rechecks the selected target and mode before `start_stop_play`. Vertex asks for confirmation for each transition and waits for Studio to report the new mode. It never retries a transition automatically. |

The explorer and scripts query the Edit data model. Data loads on demand, independently of the agent. Use Refresh Studio for a fresh snapshot. A place change clears selection and stale query results are ignored. Closing an unshared panel releases its child. Hiding a shared panel keeps connection monitoring active. A new engine can reuse the transport with a dedicated native adapter, limited Tauri commands and its own controls. The renderer cannot specify an executable or arbitrary MCP method.

### Codex and Studio

Vertex disables the `Roblox_Studio` registration in its App Server process by default. Explicit sharing or detaching replaces the process using Codex's per-process `-c` configuration. This leaves global files alone. Sharing sets the official launcher and an `enabled_tools` list containing only `get_studio_state`, `search_game_tree`, `inspect_instance`, `script_read`, `script_search`, `script_grep` and `get_console_output`. Stricter deny and approval settings or Studio permissions can prevent these calls. Unsupported approval requests fail closed.

A shared thread receives a short targeting instruction including the Studio routing ID. For an inferred [game workflow](game-development.md), the host attaches a ranked subset of the Edit model index when available. General skips this pass. No automatic console dump is attached. Before connecting and at each new shared turn, Rust requires one open place with the same ID, name and reported cloud IDs. Before sending, `mcpServerStatus/list` must report a nonempty subset of the read allowlist. A failure blocks the turn and preserves the draft. The server controls individual calls during a turn. Keep other places closed and avoid changing the target while a turn is running. Vertex does not control separately installed MCP aliases, plugins or other clients.

### Structured authoring

The App Server handshake enables its experimental API for turn context and dynamic tools. New shared threads declare four desktop-hosted `dynamicTools` on `thread/start`. Requests arrive as `item/tool/call`. This capability depends on the CLI version. A pre-existing thread may lack the tools. Start a new shared session in that case. The native host checks the active thread, turn, selected access and Studio target. It serializes calls without blocking interruption or the App Server message reader. Neither the renderer nor Codex has a direct evaluator through this adapter. Only the host uses the catalog's `execute_luau` with a fixed program and escaped JSON data. Script source is assigned as data, never interpolated as executable Edit-mode code.

**Read Only** permits scene inspection and denies editing and automated playtesting. **Ask Before Editing** requires a single-use decision on the prepared batch. **Workspace Access** permits supported edits in the explicitly shared place. All agent playtests require their own decision. Interrupting or ending the turn expires pending decisions. A new connection defaults to inspection unless sharing is explicitly authorized with another mode. Local command permissions do not authorize Studio actions. Other clients, independent MCP registrations, plugins and user-approved shell actions are outside this adapter.

1. `vertex_studio_edit` accepts up to 192 unique service-relative paths per batch. Both raw and expanded JSON are limited to 160,000 serialized bytes. A move or rename is a standalone operation. Names can contain letters, digits, spaces, hyphens and underscores. Missing or ambiguous objects fail closed. See `plan.rs` for supported roots, creation classes, properties and simple value encodings. Examples include parts, lights, scripts, particle emitters, text and size constraints, scrolling UI, vehicle seats and value objects. The adapter converts vectors, UDim and UDim2, NumberRange, hex or numeric colors, and enum items against the target property type. Lists of colors use normalized components through 1 or byte components when any channel exceeds 1. Prefer hex for clarity. There are no delete, save, publish, upload, permission-change or cloud operations.
2. In Edit mode, a preview resolves the targets and snapshots relevant object and parent identities, properties and editor source. Creations are checked on detached instances. The host expands anchored layouts and orders by path depth, keeping siblings stable. Parents precede children. This does not infer Luau dependencies. Split scripts that require other changes into later reviewed batches. After review the host checks the place and mode again, compares the preview before the first write and rechecks individual targets. Existing Luau sources use [ScriptEditorService](https://create.roblox.com/docs/reference/engine/classes/ScriptEditorService) with a conditional update callback. Scripts larger than 48,000 bytes cannot be reviewed. Roblox float32 storage rounding is accepted for a requested scalar. Equivalent orientations are checked by comparing all three rotation basis vectors within 0.0001. Snapshot comparisons remain exact, with float round-trip parsing enabled for Studio JSON.
3. Vertex preflights the whole plan, then revalidates and verifies paths, values and source in pages of at most 24. A later page can use a newly created parent only with the identity returned by its completed page. Batches are **not atomic**. If Studio reports a failed step, Vertex identifies the verified prefix, the step that might have written and the unattempted remainder. Without a complete reply the operation remains unverified. Inspect the live tree before proposing further changes. Never automatically retry a write. Successful updates to existing objects can be restored per object while the same connection and session are available. The host retains up to 100 inverse snapshots per connection, consumes a restore key once and refuses stale state. This cannot reverse script side effects, new objects, moves or unrelated work. Back up valuable places independently.
4. `vertex_studio_playtest` checks the catalog, requests consent and starts a local playtest from Edit. It can sample up to 12 runtime paths, including `$player` descendants. An optional contact test moves one test character to a named Workspace part or along a route of up to six parts with a client sample after each step. It samples again shortly afterward and after a further 1–10 seconds, captures the last roughly 4,000 characters of recent output, attempts to stop and checks for Edit mode. The output may include older lines. Missing readings and empty output are not proof that gameplay works. A disconnect, application exit or failed transition may require manual cleanup in Studio.

Play runs place code, including generated scripts. Scripts can have effects beyond the playtest depending on Studio settings. Review trusted code and external dependencies before granting play access. Neither Studio's own permission checks nor upload prompts are bypassed.

### Measurements and images

`vertex_studio_scene` measures up to eight unambiguous Workspace parts or models in Edit mode. A fixed program reads [model bounds](https://create.roblox.com/docs/reference/engine/classes/Model), [CFrame transforms](https://create.roblox.com/docs/reference/engine/datatypes/CFrame), camera state, world extents, center distances and aligned points at local offsets. Dimensions are in studs and orientation uses YXZ Euler angles in degrees. The first path is the reference. A missing reference leaves relative values unavailable.

[WorldRoot queries](https://create.roblox.com/docs/reference/engine/classes/WorldRoot) use `GetPartsInPart` for part geometry and `GetPartBoundsInBox` for model envelopes or a proposed oriented box. At most 12 hits per check are returned with a truncation indicator. Bounding boxes can overestimate actual contact. Query filters, collision groups, non-queryable geometry and terrain limit coverage. Results cannot establish that a route is safe to drive.

The adapter checks the installed `screen_capture` schema, binds the exact place and checks the requested mode before and after capture. One approval covers one viewport. Optional `cameraPosition` and `lookAt` describe a temporary view. The reported Edit camera is sampled beforehand. Client capture requires an already running, visible client. The automated playtest holds the adapter while running and does not take screenshots. Studio can refuse a capture.

Local references up to 12 MiB are rendered to JPEG against white with a maximum long edge of 1,600 pixels. Only inline JPEG or PNG data with matching signatures and up to 3 MiB each reaches the bridge. There is no arbitrary file reader. Manual attachments use `turn/start` image inputs. A separate approved agent capture uses [turn/steer](https://developers.openai.com/codex/app-server/) with the originating thread and required `expectedTurnId`, a fixed viewport label and an image input. The dynamic tool returns geometry as text. A tested CLI displayed image tool results in the transcript even when the model could not read them. The extra input avoids that issue. Acceptance confirms delivery to the turn, never visual comprehension. A failure or timeout must be checked before trying again. No image is stored in the SQLite journal.

The optional `layout` field is a JSON string on an anchored part creation. For example, `{"count":6,"step":[8,0,0]}` repeats at the given spacing from Position. `{"points":[[0,3,0],[12,3,0],[12,3,10]]}` constructs two horizontal sections using Size as width, height and a replaced length. Omit Position and Orientation for points. Names end in 01, 02 and so on. Inspect corner gaps and adjust joins when building wide sections.

### Local operation journal

On session selection the webview first requests `studio_history`, which checks the project and session association in SQLite. Sessions with records stay accessible during a slow resume or without a Codex connection. This view has no send or restore target until the original conversation resumes successfully.

The host writes a `studio_reviews` row before requesting approval and commits the working state before dispatch, including in Workspace Access. Storage failure before dispatch blocks the action. The host records the verified prefix, at-risk page and skipped suffix before dispatching each page. Updated results use the same operation key. Stopping cannot recall an in-flight Studio request. A lost reply leaves that page uncertain. An incomplete review can query current path presence and class on the explicitly shared same-name place. Matching names cannot prove place identity or that the values were applied. This read-only check never changes the recorded outcome. A host interruption leaves a pending review expired or a working operation marked interrupted on read. No approval, restore handle or write is reconstructed from disk. If dispatch succeeded and the final record failed, check the live target.

The Changes tab loads the latest 100 summaries for the session. The unencrypted database retains timestamps, workflow and guide labels, index counts, place name, agent summary, object paths, classes, changed field names, script-change flags and known outcomes. A restore updates the affected object's status. The journal omits source fields, property values, runtime samples, output, cloud identifiers and restore handles. Agent summaries can still include sensitive text. Detailed reviews are held in memory. Codex manages its own history separately and can retain submitted context and tool data.

## Permission boundary

- The renderer has no shell, filesystem, remote content or generic App Server plugin permission. Tauri application commands perform individual actions. Markdown skips raw HTML, replaces images with alt text and exposes links as copy actions. Highlighting uses text and span nodes, with a plain-text fallback for unknown languages or blocks over 40,000 characters. Fonts, icons and grammars are bundled locally.
- Each thread starts read-only. Each turn explicitly requests read-only or workspace-write access, sandbox network access disabled, on-request approval and user review. Codex and any applicable managed policy enforce actual permissions. Read-only restricts writes. It does not imply that every read is confined to a project. Use trusted folders and review local Codex integrations.
- Windows uses the native CLI and checks `windowsSandbox/readiness`. Complete any required sandbox provisioning in Codex itself. Vertex does not provision privileged Windows accounts or turn off the sandbox.
- Codex can request command, managed network, file-change and additional permission approvals. Rust retains the server ID and constructs both responses. The UI returns an opaque key and one decision. Permission grants use the requested set with turn scope. A file-change request with a grant root is labeled as session access. Vertex does not apply persistent policy amendments. Answered, resolved or completed requests expire. Unsupported requests such as MCP elicitation return an error.
- Sign-in, prompts, model usage and Codex configuration remain subject to the user's existing account and organizational policies. Vertex adds no telemetry.

## Protocol references

The implementation follows the [App Server guide](https://developers.openai.com/codex/app-server/), [request dispatcher](https://github.com/openai/codex/blob/main/codex-rs/app-server/src/message_processor.rs) and [protocol definitions](https://github.com/openai/codex/tree/main/codex-rs/app-server-protocol/src/protocol). The installed CLI's generated schemas are the compatibility check for a particular release. Review protocol changes before updating the tested version.

Studio discovery and configuration follow [Roblox Studio MCP](https://create.roblox.com/docs/studio/mcp) and [Codex MCP configuration](https://developers.openai.com/codex/mcp/). Tool support depends on the catalog exposed by the installed Studio version.
