# Game development in Vertex Code

Describe the desired outcome in chat. The host infers a workflow from the current request. It treats game creation as a playable build even when you also ask for a check. General adds no new workflow or game index. Build aims for a complete playable loop. Design prioritizes visual hierarchy and feedback. Debug works from a reproducible failure. Playtest evaluates the game and suggests changes, with editing discouraged unless requested. These are instructions to the current model. Studio access and local file access enforce permissions separately. For inspection only, use Read Only.

## From a request to a turn

1. The desktop host matches unique guide cues against the first 1,500 words of the current request, with simple plural handling. It ranks by matches, breaks ties by mode preference and catalog order, and includes at most three short guides. A workflow supplies fallback guidance for vague prompts. The matcher runs locally without another model call. It can miss synonyms, non-English prompts and implicit references in follow-ups.
2. When you explicitly share one Studio place, a specialized mode can add context from the Edit model. The host checks the selected target, runs a fixed metadata reader through [Studio MCP](https://create.roblox.com/docs/studio/mcp) if needed, and rechecks the target. Without sharing, mode guidance still works. If indexing is unavailable the receipt indicates this and Codex can use permitted inspection tools. A target mismatch blocks the turn.
3. The [App Server](https://developers.openai.com/codex/app-server/) receives the original user input and separate [turn context](https://github.com/openai/codex/blob/main/codex-rs/app-server-protocol/src/protocol/v2/turn.rs). Vertex uses application context for curated guides and untrusted context for game data. Each turn includes short guidance about communication, permissions and reporting progress. General skips game guides and the game index. Whole-game briefs add gameplay and environment cues. The agent can use the conversation to interpret implicit follow-ups. The current workflow does not alter the model, reasoning effort, local sandbox, Studio access or approval requirements.

## Built-in Roblox guides

These original guides live in [the Roblox adapter](../src-tauri/src/engines/roblox/skills/). Each file covers a few decisions a developer needs to make. The links below lead to Roblox Creator Hub.

| Guide | Focus | Technical reference |
| --- | --- | --- |
| Gameplay | Goals, state ownership, replay and rewards | [Core loops](https://create.roblox.com/docs/production/game-design/core-loops) |
| Combat | Wind-up, hit windows, range and target validation | [Raycasting](https://create.roblox.com/docs/workspace/raycasting) |
| Racing | Handling, grip, driver ownership and split validation | [Network ownership](https://create.roblox.com/docs/physics/network-ownership) |
| Construction | Proportions, modular spacing, clearance and collision | [Spatial queries](https://create.roblox.com/docs/reference/engine/classes/WorldRoot), [transforms](https://create.roblox.com/docs/reference/engine/datatypes/CFrame) |
| Visual composition | Framing, visual hierarchy, surfaces and matching captures | [Camera](https://create.roblox.com/docs/workspace/camera), [lighting](https://create.roblox.com/docs/environment/lighting), [materials](https://create.roblox.com/docs/parts/materials) |
| Game feel | Acceleration, anticipation, feedback and retries | [Input](https://create.roblox.com/docs/input), [camera](https://create.roblox.com/docs/workspace/camera) |
| Environment | Traversal, landmarks, sightlines and collision | [Instance streaming](https://create.roblox.com/docs/workspace/streaming) |
| Movement | Input, avatar controllers, respawn and cleanup | [Humanoid](https://create.roblox.com/docs/reference/engine/classes/Humanoid) |
| Animation & FX | Rig compatibility, markers and short bursts | [Animation](https://create.roblox.com/docs/animation/using), [particle emitters](https://create.roblox.com/docs/effects/particle-emitters) |
| UI & HUD | Safe insets, readable objectives and small screens | [Size modifiers](https://create.roblox.com/docs/ui/size-modifiers) |
| Networking | Validate intent, handle latency and synchronize late joins | [Remotes](https://create.roblox.com/docs/scripting/events/remote), [client-server boundary](https://create.roblox.com/docs/scripting/security/client-server-boundary) |
| Progression | Idempotent rewards, load failures and save budgets | [Data stores](https://create.roblox.com/docs/cloud-services/data-stores) |
| Performance | Isolate one measured cost, then recheck | [MicroProfiler](https://create.roblox.com/docs/performance-optimization/microprofiler) |
| Playtesting | Observable pass conditions, negative cases and runtime errors | [Testing modes](https://create.roblox.com/docs/studio/testing-modes) |

## What the index knows

The reader visits ten service roots, queues up to 120 nodes per root to depth six, and retains up to 15 entries per root. Object paths and classes show naming conventions, hierarchies, assets, UI and remotes. Script metadata shows [run context](https://create.roblox.com/docs/scripting/locations) and possible relationships. The reader checks the first 8 KiB of up to 18 editor sources in Studio for strict mode, common gameplay and networking signals, and up to four simple require or WaitForChild references per script. It never loads a game module. Dynamic dependencies, aliases, comments, disabled scripts and streaming can make these hints incomplete or misleading.

The host caches only metadata in local memory for up to 90 seconds, scoped to the exact shared target. Refresh Studio after external edits. An edit attempt, restore, explicit refresh or reconnect invalidates the cache. Each turn ranks rows again against the request and selected guides, sending up to 24 objects within roughly 3.4 KB of serialized rows. Source bodies, property values, asset contents and console output are excluded from this automatic index. Object names and references may still be private. Explicit tool calls may return more, including code. Codex can retain this data in its history.

## A visual iteration

Measure the playable envelope first. For a gate, check the vehicle width, opening, approach, overhead clearance and exit. Probe the proposed location before expanding repeated geometry. Keep each logical group independently reviewable. Inspect the same view again after a change, then check the approach from the player camera. Use an oblique or overhead view to catch gaps, repeated silhouettes and intersecting scenery. See [measurements and images](architecture.md#measurements-and-images) for query limits.

Treat visual feedback as evidence only when the model can describe the image. A screenshot cannot show braking response or frame pacing. Ask a player to drive the route, judge whether turns are readable at speed, and try a restart. Record input observations separately from enjoyment, fairness and comfort. Vertex does not provide direct terrain voxel editing or asset import.

## Verification and recovery

For an ordered challenge, choose a runtime value for the server-owned state replicated to the client and a separate HUD path. Review the proposed route. Each contact moves a single local playtest character to the named part, waits briefly and samples the client. A completed test confirms return to Edit. Check the samples and recent output before concluding the gameplay passed. Movement probes cannot establish input feel, multiplayer fairness or real device layout.

Use the [operation journal](architecture.md#local-operation-journal) to locate a failed change. After an interruption, inspect the affected objects and current Studio mode. Stop a remaining playtest in Studio. Only propose the missing correction once the current state is known. A restore applies only to an eligible verified update with a matching live snapshot. There is no automatic recovery of creations, moves, script side effects or uncertain writes.

## Extending the catalog

Add a short Markdown guide and register its cues and optional preferred mode in `skills/mod.rs`. Cover positive and unrelated prompts in the selector tests. Keep the mode objectives and ranking in `development.rs` independent of Studio. A future engine can supply its own catalog, context reader, target verification and tool gate while reusing the selector and composer. Only the Roblox adapter is implemented.
