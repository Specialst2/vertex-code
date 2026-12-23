import * as Effect from "effect/Effect";
import { expect, it, vi } from "vite-plus/test";
import { handle, isRawStudio } from "./VertexStudio.ts";

// Always replace the transport, even on a developer machine with Studio open.
const calls = vi.hoisted(() => [] as Array<{ op: string; access?: string }>);
vi.mock("@t3tools/shared/vertexStudioHost", () => ({
  studioBinary: () => process.execPath,
  studioEnvironment: () => ({}),
}));
vi.mock("node:child_process", async (original) => ({
  ...(await original<typeof import("node:child_process")>()),
  execFile: (
    _file: string,
    _args: string[],
    _opts: object,
    done: (e: null, s: string) => void,
  ) => ({
    stdin: {
      on: () => {},
      end(input: string) {
        const request = JSON.parse(input);
        calls.push(request);
        const value =
          request.op === "discover"
            ? { places: [{ id: "mock", name: "Fixture", mode: "Edit" }] }
            : request.access === "preview"
              ? { before: [], batch: { changes: [] } }
              : {};
        done(null, JSON.stringify({ value }));
      },
    },
  }),
}));

function run(turn: object, tool: string, callId: string, approve: boolean) {
  return Effect.runPromise(
    handle(
      {
        tool: "vertex_studio_" + tool,
        arguments: { capture: tool === "scene" },
        callId,
        turnId: "turn",
        threadId: "thread",
      },
      turn,
      "",
      Effect.succeed(true),
      () => Effect.succeed(approve),
    ),
  );
}

it("blocks raw Windows Studio launchers even inside an argument list", () => {
  expect(isRawStudio("tool", "cmd.exe", ["/c", "Roblox\\mcp.bat"])).toBe(true);
  expect(isRawStudio("tool", "StudioMCP.exe")).toBe(true);
  expect(isRawStudio("tool", "unrelated.exe")).toBe(false);
});

it("requires a new read-only grant each turn and refuses duplicate calls", async () => {
  calls.length = 0;
  const turn = {};
  expect((await run(turn, "connect", "a", true)).success).toBe(true);
  expect((await run(turn, "connect", "a", true)).success).toBe(false);
  expect((await run({}, "read", "b", true)).success).toBe(false);
  expect((await run(turn, "read", "c", true)).success).toBe(true);
  expect(calls.map((call) => call.access)).toEqual([undefined, "read", "read"]);
});

for (const operation of ["edit", "scene", "playtest"]) {
  it("requires separate " + operation + " approval and honors refusal", async () => {
    calls.length = 0;
    const turn = {};
    expect((await run(turn, "connect", "a", true)).success).toBe(true);
    expect((await run(turn, operation, "b", false)).success).toBe(false);
    expect((await run(turn, operation, "c", true)).success).toBe(false);
    expect(calls.map((call) => call.access)).toEqual(
      operation === "edit" ? [undefined, "read", "preview"] : [undefined, "read"],
    );
  });
}
