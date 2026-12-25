import * as NodeAssert from "node:assert/strict";
import { describe, it } from "vite-plus/test";

import {
  buildCodexAdditionalContext,
  CODEX_ADDITIONAL_CONTEXT_VALUE_MAX_BYTES,
} from "./CodexDeveloperInstructions.ts";

describe("buildCodexAdditionalContext", () => {
  it("reserves a single standalone Actions wait for explicit requests and keeps PR watches separate", () => {
    const text = buildCodexAdditionalContext({ model: "test" }).t3_code_runtime!.value;
    NodeAssert.match(text, /For PR waits, no sleep, loops, gh --watch, Monitor or ScheduleWakeup/);
    NodeAssert.match(text, /call watch_pull_request and end the turn/);
    NodeAssert.match(text, /Children never watch even if asked/);
    NodeAssert.match(text, /Standalone CI: status only unless asked to wait/);
    NodeAssert.match(
      text,
      /ci_wait_for_run once if listed, else a permitted bounded wait on the same connection/,
    );
    NodeAssert.match(text, /Report unresolved status, never assume success/);
  });

  it("keeps tool routing and private credential handling while omitting unavailable features", () => {
    const context = (enabled: boolean) =>
      Object.values(
        buildCodexAdditionalContext(
          { model: "test" },
          { browser: enabled, device: enabled, nativeSubagents: enabled, homeWidgets: enabled },
        ),
      )
        .map((entry) => entry.value)
        .join("\n");
    const basic = context(false);
    const full = context(true);
    for (const marker of [
      "request_secret",
      "delegate_task",
      "t3_theme_read",
      "link_pull_request",
    ]) {
      NodeAssert.ok(basic.includes(marker));
      NodeAssert.ok(full.includes(marker));
    }
    for (const marker of ["preview_status", "device_open", "spawn_agent", "t3_widget_set"]) {
      NodeAssert.ok(!basic.includes(marker));
      NodeAssert.ok(full.includes(marker));
    }
  });

  describe.each([
    { model: "custom-model", modelName: "Custom 🦊 Model", reasoningEffort: "xhigh" },
  ])("with runtime $model", (runtime) => {
    it.each([{ browser: true, device: true }])(
      "keeps every entry within Codex's per-entry cap with tools %j",
      (availability) => {
        const context = buildCodexAdditionalContext(runtime, availability);

        for (const [key, entry] of Object.entries(context)) {
          // Codex counts ceil(UTF-8 bytes / 4) tokens, excluding keys and wrappers.
          const bytes = Buffer.byteLength(entry.value, "utf8");
          const limit = CODEX_ADDITIONAL_CONTEXT_VALUE_MAX_BYTES;
          NodeAssert.ok(
            bytes <= limit,
            `${key}: ${bytes} UTF-8 bytes exceeds Codex's ${limit}-byte per-entry cap by ${bytes - limit} bytes; split the instructions into separate entries to avoid silent truncation`,
          );
        }
      },
    );
  });
});
