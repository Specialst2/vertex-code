import { execFile } from "node:child_process";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { DesktopEnvironment } from "../../app/DesktopEnvironment.ts";
import { makeIpcMethod } from "../DesktopIpc.ts";
import { STUDIO_COUNT_CHANNEL } from "../channels.ts";

// The renderer can learn the number of open places. Names, IDs and every
// Studio operation stay on the host until the user reviews an exact target.
let pending: Promise<number> | undefined;
function count(binary: string) {
  if (pending) return pending;
  pending = new Promise<number>((resolve) => {
    const child = execFile(
      binary,
      [],
      {
        timeout: 6000,
        env: { HOME: process.env.HOME, PATH: "/usr/bin:/bin", TMPDIR: process.env.TMPDIR },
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
    const env = yield* DesktopEnvironment;
    if (env.platform !== "darwin") return -1;
    return yield* Effect.promise(() =>
      count(env.path.join(env.appRoot, "src-tauri/target/release/vertex-studio")),
    );
  }),
});
