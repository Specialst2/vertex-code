import assert from "node:assert/strict";
import { createHash, generateKeyPairSync } from "node:crypto";
import { test } from "node:test";
import { makeSigner, updateSettings } from "./lib/vertex-updates.mjs";
import {
  keys,
  newerBuild,
  verifyWindowsFeed,
  windowsMessage,
  windowsRelease,
} from "../packages/shared/src/vertexUpdates.ts";
import { studioBinary, studioEnvironment } from "../packages/shared/src/vertexStudioHost.ts";

// Use a throwaway key. No environment secrets or live update endpoints.
const pair = generateKeyPairSync("ed25519");
const publicKey = pair.publicKey.export({ format: "jwk" });
const signer = makeSigner(publicKey, pair.privateKey.export({ format: "jwk" }).d);
const encoded = Buffer.from(publicKey.x, "base64url").toString("base64");
const digest = createHash("sha256").update("sample").digest("hex");
function sign(message) {
  return JSON.stringify({
    message,
    signature: signer.signature(Buffer.from(message)).toString("base64"),
  });
}

for (const [channel, version, tag, slug] of [
  ["labs", "2.0.0-labs.1.10", "labs-1.10", "vertex-labs"],
  ["stable", "2.0.1", "v2.0.1", "vertex-code"],
]) {
  test(channel + " pins the product, version, release URL, platform and digest", () => {
    const message = windowsMessage(channel, version, 6, digest);
    const feed = sign(message);
    const result = verifyWindowsFeed(feed, channel, encoded);
    assert.equal(
      result.url,
      "https://github.com/Specialst2/vertex-code/releases/download/" +
        tag +
        "/" +
        slug +
        "-" +
        version +
        "-win-x64.exe",
    );
    assert.equal(result.sha256, digest);
    assert.equal(updateSettings(channel).SUPublicEDKey, keys[channel]);
    assert.throws(() => verifyWindowsFeed(feed, channel));
    assert.throws(() => verifyWindowsFeed(feed, channel === "labs" ? "stable" : "labs", encoded));
    assert.throws(() => verifyWindowsFeed(feed.replace(digest, "0".repeat(64)), channel, encoded));
    assert.throws(() =>
      verifyWindowsFeed(sign(message.replace("win-x64", "mac-arm64")), channel, encoded),
    );
    assert.throws(() =>
      verifyWindowsFeed(sign(message.replace(result.bundleId, "other")), channel, encoded),
    );
    assert.throws(() => windowsMessage(channel, version, 2 ** 31, digest));
    assert.throws(() => windowsMessage(channel, version, 0, digest));
    assert.throws(() => windowsRelease(channel, version + "/unexpected"));
  });
}

test("compares GitHub build numbers numerically and rejects rollback or replay", () => {
  assert.ok(newerBuild("1.10", "1.9"));
  assert.ok(newerBuild("2.1.0", "2.0.10"));
  assert.ok(!newerBuild("2.0.0", "2.0.0"));
  assert.ok(!newerBuild("1.9", "1.10"));
  assert.ok(!newerBuild("2.0.9", "2.1.0"));
  assert.throws(() => windowsRelease("stable", "2.0.0-labs.1.3"));
  assert.throws(() => windowsRelease("labs", "2.0.0"));
});

test("Studio only receives system paths and its packaged helper", () => {
  const env = studioEnvironment("win32", {
    SystemRoot: "Windows",
    LOCALAPPDATA: "local",
    PATH: "project",
    OPENAI_API_KEY: "test",
  });
  assert.equal(env.LOCALAPPDATA, "local");
  assert.ok(!env.PATH.includes("project"));
  assert.ok(!("OPENAI_API_KEY" in env));
  assert.throws(() => studioEnvironment("win32", {}));
  assert.ok(studioBinary("app", "win32").endsWith("vertex-studio.exe"));
  assert.ok(studioBinary("app", "darwin").endsWith("vertex-studio"));
  assert.equal(studioBinary("app", "linux"), undefined);
});
