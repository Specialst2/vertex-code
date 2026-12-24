import { assert, describe, it } from "@effect/vitest";
import { DesktopUpdateStateSchema } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";

import { DesktopState } from "../app/DesktopState.ts";
import { DesktopUpdates } from "./DesktopUpdates.ts";
import { unmanagedUpdatePolicy } from "./DesktopUpdatePolicy.ts";
import { makeHarness } from "./updatesTestHarness.ts";
import type { VertexUpdateEvent } from "./VertexUpdater.ts";

describe("Vertex updater", () => {
  it.effect("forwards Sparkle offers and clears them without enabling Electron installs", () => {
    const version = "2.0.1";
    let publish: (event: VertexUpdateEvent) => void = () => assert.fail("missing native listener");
    const harness = makeHarness({
      platform: "darwin",
      startVertexUpdater: async (_, notify) => {
        publish = notify;
        return { check: () => {} };
      },
    });
    return Effect.scoped(
      Effect.gen(function* () {
        const updates = yield* DesktopUpdates;
        yield* updates.configure;
        publish({ status: "downloading", version, percent: null });
        yield* Effect.yieldNow;
        assert.equal(harness.sentStates.at(-1)?.status, "downloading");
        assert.isNull(harness.sentStates.at(-1)?.downloadPercent);
        publish({ status: "available", version });
        yield* Effect.yieldNow;
        const offer = yield* updates.getState;
        assert.equal(offer.status, "available");
        assert.equal(offer.availableVersion, version);
        assert.isNull(offer.downloadedVersion);
        assert.isFalse((yield* updates.download).accepted);
        assert.isFalse((yield* updates.installPrepared(version, "local-ui")).accepted);
        assert.equal(harness.downloadCount(), 0);
        publish({ status: "up-to-date" });
        yield* Effect.yieldNow;
        assert.equal(harness.sentStates.at(-1)?.status, "up-to-date");
        assert.isNull(harness.sentStates.at(-1)?.availableVersion);
      }),
    ).pipe(Effect.provide(harness.layer));
  });

  for (const platform of ["darwin", "win32"] as const) {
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
            assert.equal(
              Schema.encodeSync(DesktopUpdateStateSchema)(state).vertexChannel,
              "stable",
            );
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

    for (const [name, options] of [
      ["an opt-out", { env: { T3CODE_DISABLE_AUTO_UPDATE: "true" } }],
      [
        "a managed mirror",
        { policy: { ...unmanagedUpdatePolicy, feedUrl: "https://example.org" } },
      ],
      ["disabled updates", { policy: { ...unmanagedUpdatePolicy, mode: "off" } }],
    ] as const) {
      it.effect(`respects ${name} without falling back to another feed on ${platform}`, () => {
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
    }
  }
});
