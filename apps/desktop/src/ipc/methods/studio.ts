import * as NodeChildProcess from "node:child_process";
import * as NodePath from "node:path";
import { studioBinary, studioEnvironment } from "@t3tools/shared/vertexStudioHost";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { DesktopEnvironment } from "../../app/DesktopEnvironment.ts";
import { checkingStartup } from "../../app/VertexStartupCheck.ts";
import { makeIpcMethod } from "../DesktopIpc.ts";
import { STUDIO_COUNT_CHANNEL } from "../channels.ts";

// The renderer can learn the number of open places. Names, IDs and every
// Studio operation stay on the host until the user reviews an exact target.
let pending: Promise<number> | undefined;
function count(binary: string, platform: NodeJS.Platform) {
  if (pending) return pending;
  pending = new Promise<number>((resolve) => {
    const child = NodeChildProcess.execFile(
      binary,
      [],
      {
        timeout: 6000,
        cwd: NodePath.dirname(binary),
        windowsHide: true,
        env: studioEnvironment(platform, process.env),
      },
      (error, stdout) => {
        if (error) return resolve(-1);
        try {
          const response = JSON.parse(stdout);
          resolve(Array.isArray(response.value?.places) ? response.value.places.length : -1);
        } catch {
          resolve(-1);
        }
      },
    );
    child.stdin?.on("error", () => resolve(-1));
    child.stdin?.end('{"op":"discover"}');
  }).finally(() => {
    pending = undefined;
  });
  return pending;
}

export const getStudioCount = makeIpcMethod({
  channel: STUDIO_COUNT_CHANNEL,
  payload: Schema.Void,
  result: Schema.Int,
  handler: Effect.fn("desktop.ipc.getStudioCount")(function* () {
    if (checkingStartup) return -1;
    const env = yield* DesktopEnvironment;
    const binary = studioBinary(env.appRoot, env.platform);
    if (!binary) return -1;
    return yield* Effect.promise(() => count(binary, env.platform).catch(() => -1));
  }),
});
