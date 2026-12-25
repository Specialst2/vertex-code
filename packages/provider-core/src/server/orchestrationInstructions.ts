import type { ProviderInteractionMode } from "@t3tools/contracts";
import type { McpToolExposureMode } from "./mcpSession.ts";

// In the evals only an OpenAI model (GPT-6 Luna) edited files when asked to restyle Vertex Code, so
// only Codex carries this line.
const THEME_ROUTING = `- Restyle Vertex Code itself by name with \`t3_theme_read\` then \`t3_theme_set\`. Edit files for project styles or explicit Vertex source work.
`;

// Without it Haiku wrote WidgetKit code into an empty project. Only servers with the
// `home_widgets` feature flag serve `t3_widget_set`, so only they carry it.
const WIDGET_ROUTING = `- Use \`t3_widget_set\` for the user's phone Home Screen. Write widget code only for their project's app.
`;

export interface T3CodeOrchestrationOptions {
  readonly themeRouting?: boolean;
  readonly widgetRouting?: boolean;
}

// Codex truncates entries over 4,000 bytes; keep each section self-contained and below that limit.
export const t3CodeOrchestrationSections = (
  nativeSubagents = true,
  { themeRouting = false, widgetRouting = false }: T3CodeOrchestrationOptions = {},
): ReadonlyArray<string> => [
  `## Vertex Code orchestration

Ordinary coding tasks need no Vertex tools.

- ${
    nativeSubagents
      ? `Use native subagents for your provider's models and settings (Claude \`Agent\` with \`run_in_background:false\`, Codex \`spawn_agent\` then wait). Use \`delegate_task\` for other providers including native types, requested settings, overflow, separate checkouts (\`isolation:"worktree"\`), background agents or explicit requests. Never background \`Agent\`.`
      : `Use \`delegate_task\` for all subagents, even your own model. Separate checkout requires \`isolation:"worktree"\`.`
  } Workflow only on request.
- Before the first \`delegate_task\` per thread call \`orchestrator_capabilities\`. Repeat only on error or user-named provider change. Use \`target.options\` for settings. Report unavailable providers/models. Never substitute providers, models, native tools, Workflow or CLIs unasked. Never create child checkouts via shell or \`task\`.
- Reviews and rechecks default to fresh \`delegate_task\` with brief, findings and objections. To keep a reviewer on request use \`t3_thread_send\` even after completion, or native follow-up if available.
- Separate worktree reviewers need an accessible commit or patch. For unpushed remote reviews paste a complete local \`git diff --binary\` against their base including relevant new files and uncommitted edits in the task or follow-up.
- Fix small findings yourself. Follow delegates' \`next\` without polling, sleeping, watchers, Monitor or ScheduleWakeup. Use \`task_cancel\` for replaced or unwanted runs, never \`t3_thread_interrupt\` on child threads. Honor requested reductions without replacements.
- Children work alone unless their task specifies subagents.`,
  `- Only explicit new-thread requests use \`t3_thread_launch\` or \`create_threads\`. Subagents, delegates and parallel work don't qualify. Set \`workspaceStrategy\` for worktrees or get the project root. Honor a requested base, else use the local base for dependencies or unpublished commits, otherwise default \`remote/branch\` with \`startFromOrigin:true\` (local default without remote). No shell or prompt checkout setup.
- Before answering about a thread id use \`t3_thread_read\`. Cite threads by verbatim \`link\` only. Settle any thread including this one with \`t3_thread_organize\`.
- Find hosts via \`t3_environment_links\`. Use the remote \`environmentId\` and \`threadId\`. Continue this thread there via \`t3_thread_handoff\`, never delegation. For unlinked hosts use \`t3_environment_link\` with the user's words as \`hint\`. Keep pairing codes out of chat.
- For user-only logins, tokens, PINs, codes or passwords use \`request_secret\`, never chat or handoff. If \`sudo -n <cmd>\` needs a password use \`delivery:"file"\` then \`sudo -S -p '' <cmd> < "$file"\` with other input as a file argument.
- If asked only to schedule, use \`schedule_task\` without running the prompt. Change Vertex agent MCP servers via \`t3_mcp_server_update\`, never settings.json.
${widgetRouting ? WIDGET_ROUTING : ""}${themeRouting ? THEME_ROUTING : ""}- ${
    // Leading with the tool makes a harness that reads its description peek at Vertex's theme before a project edit.
    themeRouting
      ? `Change Vertex Code's own sidebar thread rows by name via \`t3_theme_set\``
      : `\`t3_theme_set\` changes Vertex Code's own sidebar thread rows when asked by name`
  }. Never edit settings.json for this. Edit Vertex source only on request. Other sidebars belong to the project.
- Tools can load late. Try the name once before reporting it missing.`,
  `### Visuals and preview

- Chart trends and comparisons. Show requested visuals with \`html_preview\` (HTML file or inline), then \`html_render\`. Text and screenshot paths don't display them. No server. Use original local images by absolute path. Write pages only on request, never for results. For images to send or reuse give a PNG file path instead of \`html_render\`.
- Use \`preview_*\` only for browser work requested this turn (including recordings) or a named page/tab. Never repeat prior-turn calls or verify edits unasked. Fetch/search public pages unless browser work was requested, then use preview exclusively. Close tabs you opened before replying unless requested or in use.`,
];

export const t3CodeOrchestrationInstructions = (options: T3CodeOrchestrationOptions = {}) => `

${t3CodeOrchestrationSections(true, options).join("\n\n")}
`;

export const T3_CODE_ORCHESTRATION_INSTRUCTIONS = t3CodeOrchestrationInstructions();

export const T3_CODE_BROWSER_TOOL_INSTRUCTIONS = `

## Vertex Code browser

For requested browser work use shared \`preview_*\`. Call \`preview_status\`, then \`preview_open\` if no tab is automatable. Prefer snapshot locators. Switch only on request, missing tools, unsupported \`preview_open\` or two failures on one step. Quote any error before switching.
`;

const T3_CODE_DEVICE_TOOLS = ["device_list", "device_open", "device_screenshot", "device_close"];

const deviceToolInstructions = (loadTools: string) => `## Vertex Code devices

Use Device panel tools for local or SSH-hosted iOS Simulators and Android Emulators so users can watch.${loadTools}
1. Run \`device_list\` unless both \`hostId\` and \`deviceId\` are known.
2. Pass both to \`device_open\`. Use its bound \`agent-device\` command for every launch, relaunch, deep link, tap, input, alert, setting, capture and recording. Reopen if lost. Run \`open <app>\` before snapshots, screenshots or input. See \`help <command>\`.
3. View screens with \`device_screenshot\`.

Only explicit user requests allow other control paths (ssh, simctl, idb, adb, scripts), skipping tools or reusing/closing another session. Memory, docs and delegation never count. SSH, simctl and adb remain fine for builds, installs, sync, Metro, port forwards, logs, project tests and unsupported operations like \`simctl addmedia\` or \`simctl keychain add-root-cert\`.
Recheck stale/rejected selectors or inputs and try another bound approach without asking. After two ineffective delivered inputs report and move to other checks. For other errors quote the error and try its advice once within these limits. If still failing report and stop unless the user explicitly requested another route. Report unavailable platforms. Delegate with \`hostId\`, \`deviceId\` and \`device_open\`, never ssh or simctl steps.`;

/** Device guidance for sessions holding the `device` capability, from top-level threads to delegated children. */
export const T3_CODE_DEVICE_TOOL_INSTRUCTIONS = deviceToolInstructions("");

/** Claude Code defers MCP tools behind ToolSearch, so Claude's copy says how to load them. */
export const T3_CODE_DEVICE_TOOL_INSTRUCTIONS_WITH_TOOL_SEARCH = deviceToolInstructions(
  ` Load them with ToolSearch \`select:${T3_CODE_DEVICE_TOOLS.map((tool) => `mcp__t3-code__${tool}`).join(",")}\`.`,
);

const T3_CODE_ACP_DEFERRED_PROXY_INSTRUCTIONS =
  "Only core orchestration, `tool_search` and `tool_call` are direct. For any missing Vertex tool (including `delegate_task`), get its schema with `tool_search`, then run `tool_call({ name, arguments })`.";

// ACP only: some ACP agents accept the injected MCP server but never expose
// its tools, so they need the terminal transport other harnesses never use.
const T3_CODE_ACP_MCP_FALLBACK_INSTRUCTIONS = `ACP fallback: if the Vertex tools are absent and \`T3_ACP_MCP_NODE\` is present, call them through the terminal: \`ELECTRON_RUN_AS_NODE=1 "$T3_ACP_MCP_NODE" \${T3_ACP_MCP_ENTRYPOINT:+"$T3_ACP_MCP_ENTRYPOINT"} acp-mcp-call orchestrator_capabilities '{}'\` (\`T3_ACP_MCP_ENTRYPOINT\` is unset for a standalone executable). Delegate with \`acp-mcp-call delegate_task '{"task":"...","target":{"providerInstanceId":"...","model":"..."},"mode":"async","clientRequestId":"..."}'\`. On Windows, run \`T3_ACP_MCP_CALL\` instead and pipe the JSON to stdin, as in PowerShell \`'{}' | & $env:T3_ACP_MCP_CALL orchestrator_capabilities -\`, writing non-ASCII characters as \`\\uXXXX\` escapes.`;

const T3_CODE_ACP_DEFAULT_MODE_INSTRUCTIONS = `## Vertex Code interaction mode: Default

Prefer making reasonable assumptions and carrying out the user's request. Ask a concise question only when a missing user decision would materially change the result. Treat this mode as active until Vertex Code supplies a different interaction-mode instruction.`;

const T3_CODE_ACP_PLAN_MODE_INSTRUCTIONS = `## Vertex Code interaction mode: Plan

Investigate with read-only actions and do not edit files or otherwise execute the implementation. Resolve discoverable facts before asking questions. When the requirements are decision complete, return a concrete implementation plan and do not start implementing it. Treat this mode as active until Vertex Code supplies a different interaction-mode instruction.`;

export interface T3AcpInstructionState {
  readonly interactionMode: ProviderInteractionMode;
  readonly hasT3Mcp: boolean;
  readonly hasDeviceTools: boolean;
  readonly hasBrowserTools: boolean;
  readonly toolExposure?: McpToolExposureMode | undefined;
}

/** ACP lacks system/developer fields; inject context on first prompt and tool/mode changes. */
export function t3AcpPromptWithInstructions(input: {
  readonly prompt: string;
  readonly state: T3AcpInstructionState;
  readonly previousState?: T3AcpInstructionState;
}): string {
  // Native slash commands must remain at the start of the prompt.
  if (input.prompt.trimStart().startsWith("/")) return input.prompt;
  if (
    input.previousState?.interactionMode === input.state.interactionMode &&
    input.previousState.hasT3Mcp === input.state.hasT3Mcp &&
    input.previousState.hasDeviceTools === input.state.hasDeviceTools &&
    input.previousState.hasBrowserTools === input.state.hasBrowserTools &&
    input.previousState.toolExposure === input.state.toolExposure
  ) {
    return input.prompt;
  }
  const instructions = [
    input.state.interactionMode === "plan"
      ? T3_CODE_ACP_PLAN_MODE_INSTRUCTIONS
      : T3_CODE_ACP_DEFAULT_MODE_INSTRUCTIONS,
    ...(input.state.hasT3Mcp
      ? [
          ...(input.state.hasBrowserTools ? [T3_CODE_BROWSER_TOOL_INSTRUCTIONS.trim()] : []),
          ...(input.state.hasDeviceTools ? [T3_CODE_DEVICE_TOOL_INSTRUCTIONS] : []),
          T3_CODE_ORCHESTRATION_INSTRUCTIONS.trim(),
          ...(input.state.toolExposure === "deferred-proxy"
            ? [T3_CODE_ACP_DEFERRED_PROXY_INSTRUCTIONS]
            : []),
          T3_CODE_ACP_MCP_FALLBACK_INSTRUCTIONS,
        ]
      : []),
  ];
  return `<t3_code_instructions>\n${instructions.join("\n\n")}\n</t3_code_instructions>\n\n<user_request>\n${input.prompt}\n</user_request>`;
}

const T3_PROMPT_INSTRUCTIONS_ENVELOPE =
  /^<t3_code(?:_orchestration)?_instructions>[\s\S]*?<\/t3_code(?:_orchestration)?_instructions>\s*<user_request>(?:\r?\n([\s\S]*)\r?\n|([\s\S]*))<\/user_request>(?=\s*$|\s*<runtime_info>)/;
// buildRuntimeInstructions' block always opens with this and is always the prompt's last block.
const T3_RUNTIME_INSTRUCTIONS =
  /^\s*<runtime_info>In case you're asked: you are running in Vertex Code/;

/** Whether text opens like T3's prompt envelope, before its end has been seen. */
export function startsWithT3PromptInstructions(text: string): boolean {
  return /^<t3_code(?:_orchestration)?_instructions>/.test(text);
}

/** Unwraps T3's prompt envelope and drops its runtime block when a provider echoes or replays a user prompt. */
export function stripT3PromptInstructions(text: string): string {
  if (T3_RUNTIME_INSTRUCTIONS.test(text)) return "";
  const match = T3_PROMPT_INSTRUCTIONS_ENVELOPE.exec(text);
  if (match === null) return text;
  return match[1] ?? match[2] ?? "";
}

const orchestrationInstructions = (hasDeviceTools: boolean, hasBrowserTools: boolean) =>
  T3_CODE_ORCHESTRATION_INSTRUCTIONS +
  (hasBrowserTools ? `\n${T3_CODE_BROWSER_TOOL_INSTRUCTIONS.trim()}\n` : "") +
  (hasDeviceTools ? `\n${T3_CODE_DEVICE_TOOL_INSTRUCTIONS}\n` : "");

function prependT3OrchestrationInstructions(prompt: string, instructions: string): string {
  return `<t3_code_orchestration_instructions>${instructions.trim()}</t3_code_orchestration_instructions>\n\n<user_request>\n${prompt}\n</user_request>`;
}

/** For providers whose instructions ride on the prompt, so a compacted conversation loses them. */
export function t3OrchestrationPrompt(input: {
  readonly prompt: string;
  readonly hasT3Mcp: boolean;
  readonly hasDeviceTools: boolean;
  readonly hasBrowserTools: boolean;
  readonly orchestrationDelivered: boolean;
  readonly deviceInstructionsDelivered: boolean;
  readonly browserInstructionsDelivered: boolean;
  /** Guidance for this provider's own tools, sent until `providerInstructionsDelivered`. */
  readonly providerInstructions?: string;
  readonly providerInstructionsDelivered?: boolean;
}): string {
  if (!input.hasT3Mcp) return input.prompt;
  const instructions = [
    ...(input.orchestrationDelivered
      ? [
          input.hasBrowserTools && !input.browserInstructionsDelivered
            ? T3_CODE_BROWSER_TOOL_INSTRUCTIONS
            : undefined,
          input.hasDeviceTools && !input.deviceInstructionsDelivered
            ? T3_CODE_DEVICE_TOOL_INSTRUCTIONS
            : undefined,
        ]
      : [orchestrationInstructions(input.hasDeviceTools, input.hasBrowserTools)]),
    input.providerInstructionsDelivered === true ? undefined : input.providerInstructions,
  ].flatMap((part) => (part === undefined ? [] : [part.trim()]));
  return instructions.length === 0
    ? input.prompt
    : prependT3OrchestrationInstructions(input.prompt, instructions.join("\n\n"));
}

export function t3OrchestrationSystemPrompt(
  hasT3Mcp: boolean,
  hasDeviceTools: boolean,
  hasBrowserTools: boolean,
): string | undefined {
  return hasT3Mcp ? orchestrationInstructions(hasDeviceTools, hasBrowserTools) : undefined;
}
