import { assert, it } from "@effect/vitest";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";

import * as Analytics from "./AnalyticsService.ts";

it.effect("Vertex refuses product events and feedback even with inherited ingest settings", () =>
  Effect.gen(function* () {
    let requests = 0;
    const client = HttpClient.make(() => {
      requests++;
      return Effect.die("Unexpected analytics request");
    });
    yield* Effect.gen(function* () {
      const analytics = yield* Analytics.AnalyticsService;
      assert.isFalse(yield* analytics.record("feature.used"));
      assert.isFalse(yield* analytics.record("provider.turn.completed"));
      assert.isFalse(
        yield* analytics.record("agent.feedback", { trace: { textTurns: 1 } }, { anonymous: true }),
      );
    }).pipe(
      Effect.provide(Analytics.layer),
      Effect.provideService(HttpClient.HttpClient, client),
      Effect.provide(
        ConfigProvider.layer(
          ConfigProvider.fromEnvRecord({
            T3CODE_TELEMETRY_ENABLED: "true",
            T3CODE_TELEMETRY_HOST: "https://telemetry.example.test",
            T3CODE_TELEMETRY_KEY: "test",
          }),
        ),
      ),
    );
    assert.equal(requests, 0);
  }),
);
