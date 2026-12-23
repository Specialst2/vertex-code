import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import { vi } from "vite-plus/test";
import { DesktopState } from "../app/DesktopState.ts";
import { DesktopUpdates } from "./DesktopUpdates.ts";
import { unmanagedUpdatePolicy } from "./DesktopUpdatePolicy.ts";
import { makeHarness } from "./updatesTestHarness.ts";
import type { VertexUpdateEvent } from "./VertexUpdater.ts";

// The production bundler replaces this constant in all three processes.
vi.hoisted(() => vi.stubGlobal("__VERTEX_LABS__", true));

const version = "2.0.0-labs.1.10";

it.effect("offers the verified Labs build to local windows and only restarts it once", () => {
  let publish: (event: VertexUpdateEvent) => void = () => assert.fail("missing native listener");
  const restarts: string[] = [];
  let missing = true;
  const harness = makeHarness({
    platform: "win32",
    appVersion: "2.0.0-labs.0.1",
    startVertexUpdater: async (_, notify) => {
      if (notify) publish = notify;
      return {
        check: () => publish({ status: "checking" }),
        prepareRestart: (target) => {
          if (missing) throw Error("missing installer");
          return () => restarts.push(target);
        },
      };
    },
  });
  return Effect.scoped(
    Effect.gen(function* () {
      const updates = yield* DesktopUpdates;
      yield* updates.configure;
      assert.equal((yield* updates.getState).vertexChannel, "labs");
      assert.isFalse(yield* Ref.get((yield* DesktopState).canInstallUpdates));
      assert.isTrue((yield* updates.check("web-ui")).checked);
      yield* Effect.yieldNow;
      assert.equal((yield* updates.getState).status, "checking");
      publish({ status: "downloading", version, percent: 48 });
      yield* Effect.yieldNow;
      assert.equal(harness.sentStates.at(-1)?.downloadPercent, 48);
      assert.isFalse((yield* updates.installPrepared(version, "local-ui")).accepted);
      publish({ status: "downloaded", version });
      yield* Effect.yieldNow;
      assert.equal((yield* updates.getState).downloadedVersion, version);
      assert.isFalse((yield* updates.installPrepared(version)).accepted);
      assert.isFalse((yield* updates.install).accepted);
      assert.isFalse((yield* updates.installPrepared("2.0.0-labs.1.9", "local-ui")).accepted);
      const failed = yield* updates.installPrepared(version, "local-ui");
      assert.isTrue(failed.failed);
      assert.isNull(failed.state.downloadedVersion);
      assert.equal(failed.state.errorContext, "install");
      assert.isFalse(yield* updates.isInstallActive);
      assert.equal(harness.updateRestartMarkers.size, 0);
      missing = false;
      publish({ status: "downloaded", version });
      yield* Effect.yieldNow;
      assert.isTrue((yield* updates.installPrepared(version, "local-ui")).accepted);
      assert.isFalse((yield* updates.installPrepared(version, "local-ui")).accepted);
      assert.deepEqual(restarts, [version]);
      assert.equal(harness.updateRestartMarkers.size, 1);
      assert.isDefined(harness.updateInProgressMarker());
      assert.equal(harness.quitAndInstalls(), 0);
      assert.deepEqual(harness.feedUrls(), []);
    }),
  ).pipe(Effect.provide(harness.layer));
});

it.effect("respects the organization's preview build restriction for Labs", () => {
  const harness = makeHarness({
    platform: "win32",
    policy: { ...unmanagedUpdatePolicy, allowNightly: false },
    startVertexUpdater: async () => ({ check: () => assert.fail("unexpected check") }),
  });
  return Effect.scoped(
    Effect.gen(function* () {
      const updates = yield* DesktopUpdates;
      yield* updates.configure;
      assert.equal((yield* updates.getState).status, "disabled");
      assert.isFalse((yield* updates.check("web-ui")).checked);
    }),
  ).pipe(Effect.provide(harness.layer));
});
