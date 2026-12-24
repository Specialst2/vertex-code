import { assert, describe, it } from "@effect/vitest";
import { DesktopUpdateStateSchema } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";

import { DesktopState } from "../app/DesktopState.ts";
import { DesktopUpdates } from "./DesktopUpdates.ts";
import { unmanagedUpdatePolicy } from "./DesktopUpdatePolicy.ts";
import { makeHarness } from "./updatesTestHarness.ts";

const encodeState = Schema.encodeEffect(DesktopUpdateStateSchema);

describe("Vertex updater", () => {
  it.effect("shows stable Windows progress and leaves installation to normal quit", () => {
    const version = "2.0.2";
    const harness = makeHarness({
      platform: "win32",
      appVersion: "2.0.1",
      startVertexUpdater: async (_, notify) => ({
        check: () => {
          notify?.({ status: "downloading", version, percent: 55 });
          notify?.({ status: "downloaded", version });
        },
        prepareRestart: () => assert.fail("stable must not restart on request"),
      }),
    });
    return Effect.scoped(
      Effect.gen(function* () {
        const updates = yield* DesktopUpdates;
        yield* updates.configure;
        yield* updates.check("web-ui");
        yield* Effect.yieldNow;
        assert.isTrue(harness.sentStates.some((state) => state.downloadPercent === 55));
        assert.equal((yield* updates.getState).downloadedVersion, version);
        assert.isFalse((yield* updates.installPrepared(version, "local-ui")).accepted);
        assert.isFalse((yield* updates.installPrepared(version)).accepted);
        assert.isFalse((yield* updates.install).accepted);
        assert.equal(harness.quitAndInstalls(), 0);
      }),
    ).pipe(Effect.provide(harness.layer));
  });

  describe.each(["darwin", "win32"] as const)("%s", (platform) => {
    it.effect(
      "pins the native channel and allows checks only from the app UI on " + platform,
      () => {
        let checks = 0;
        const harness = makeHarness({
          platform,
          startVertexUpdater: async () => ({
            check: () => {
              checks++;
            },
          }),
          savedChannel: "nightly",
        });
        return Effect.scoped(
          Effect.gen(function* () {
            const updates = yield* DesktopUpdates;
            yield* updates.configure;
            const state = yield* updates.getState;
            assert.isTrue(state.enabled);
            assert.equal((yield* encodeState(state)).vertexChannel, "stable");
            assert.deepEqual(yield* updates.setChannel("nightly"), state);
            assert.isFalse(yield* Ref.get((yield* DesktopState).canInstallUpdates));
            assert.isFalse((yield* updates.check("remote-update")).checked);
            assert.isFalse((yield* updates.check("startup-recovery")).checked);
            assert.isTrue((yield* updates.check("menu")).checked);
            assert.isTrue((yield* updates.check("web-ui")).checked);
            assert.equal(checks, 2);
            assert.equal(harness.checkCount(), 0);
            assert.deepEqual(harness.feedUrls(), []);
          }),
        ).pipe(Effect.provide(harness.layer));
      },
    );

    it.effect.each([
      ["an opt-out", { env: { T3CODE_DISABLE_AUTO_UPDATE: "true" } }],
      [
        "a managed mirror",
        { policy: { ...unmanagedUpdatePolicy, feedUrl: "https://example.org" } },
      ],
      ["disabled updates", { policy: { ...unmanagedUpdatePolicy, mode: "off" } }],
    ] as const)("respects %s without falling back to another feed", ([, options]) => {
      let started = false;
      const harness = makeHarness({
        platform,
        ...options,
        startVertexUpdater: async () => {
          started = true;
          return { check: () => {} };
        },
      });
      return Effect.scoped(
        Effect.gen(function* () {
          const updates = yield* DesktopUpdates;
          yield* updates.configure;
          assert.isFalse(started);
          assert.isFalse((yield* updates.check("menu")).checked);
          assert.equal((yield* updates.getState).status, "disabled");
          assert.deepEqual(harness.feedUrls(), []);
        }),
      ).pipe(Effect.provide(harness.layer));
    });
  });
});
