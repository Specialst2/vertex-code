import * as NodeAssert from "node:assert/strict";
import * as NodeCrypto from "node:crypto";
import * as NodeTest from "node:test";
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
const pair = NodeCrypto.generateKeyPairSync("ed25519");
const publicKey = pair.publicKey.export({ format: "jwk" });
const signer = makeSigner(publicKey, pair.privateKey.export({ format: "jwk" }).d);
const encoded = Buffer.from(publicKey.x, "base64url").toString("base64");
const digest = NodeCrypto.createHash("sha256").update("sample").digest("hex");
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
  NodeTest.test(channel + " pins the product, version, release URL, platform and digest", () => {
    const message = windowsMessage(channel, version, 6, digest);
    const feed = sign(message);
    const result = verifyWindowsFeed(feed, channel, encoded);
    NodeAssert.equal(
      result.url,
      "https://github.com/Specialst2/vertex-code/releases/download/" +
        tag +
        "/" +
        slug +
        "-" +
        version +
        "-win-x64.exe",
    );
    NodeAssert.equal(result.sha256, digest);
    NodeAssert.equal(updateSettings(channel).SUPublicEDKey, keys[channel]);
    NodeAssert.throws(() => verifyWindowsFeed(feed, channel));
    NodeAssert.throws(() =>
      verifyWindowsFeed(feed, channel === "labs" ? "stable" : "labs", encoded),
    );
    NodeAssert.throws(() =>
      verifyWindowsFeed(feed.replace(digest, "0".repeat(64)), channel, encoded),
    );
    NodeAssert.throws(() =>
      verifyWindowsFeed(sign(message.replace("win-x64", "mac-arm64")), channel, encoded),
    );
    NodeAssert.throws(() =>
      verifyWindowsFeed(sign(message.replace(result.bundleId, "other")), channel, encoded),
    );
    NodeAssert.throws(() => windowsMessage(channel, version, 2 ** 31, digest));
    NodeAssert.throws(() => windowsMessage(channel, version, 0, digest));
    NodeAssert.throws(() => windowsRelease(channel, version + "/unexpected"));
  });
}

NodeTest.test("compares GitHub build numbers numerically and rejects rollback or replay", () => {
  NodeAssert.ok(newerBuild("1.10", "1.9"));
  NodeAssert.ok(newerBuild("2.1.0", "2.0.10"));
  NodeAssert.ok(!newerBuild("2.0.0", "2.0.0"));
  NodeAssert.ok(!newerBuild("1.9", "1.10"));
  NodeAssert.ok(!newerBuild("2.0.9", "2.1.0"));
  NodeAssert.throws(() => windowsRelease("stable", "2.0.0-labs.1.3"));
  NodeAssert.throws(() => windowsRelease("labs", "2.0.0"));
});

NodeTest.test("Studio only receives system paths and its packaged helper", () => {
  const env = studioEnvironment("win32", {
    SystemRoot: "Windows",
    LOCALAPPDATA: "local",
    PATH: "project",
    OPENAI_API_KEY: "test",
  });
  NodeAssert.equal(env.LOCALAPPDATA, "local");
  NodeAssert.ok(!env.PATH.includes("project"));
  NodeAssert.ok(!("OPENAI_API_KEY" in env));
  NodeAssert.throws(() => studioEnvironment("win32", {}));
  NodeAssert.ok(studioBinary("app", "win32").endsWith("vertex-studio.exe"));
  NodeAssert.ok(studioBinary("app", "darwin").endsWith("vertex-studio"));
  NodeAssert.equal(studioBinary("app", "linux"), undefined);
});
