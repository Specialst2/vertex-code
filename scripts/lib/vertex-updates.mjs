import { execFileSync } from "node:child_process";
import { createHash, createPrivateKey, generateKeyPairSync, sign } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { repository, keys } from "../../packages/shared/src/vertexUpdates.ts";
export { repository };

export function updateSettings(channel) {
  if (channel !== "labs" && channel !== "stable") throw Error("Unknown Vertex channel");
  return {
    SUFeedURL: `https://raw.githubusercontent.com/${repository}/updates/${channel}.xml`,
    SUPublicEDKey: keys[channel],
    SURequireSignedFeed: true,
    SURequireFeedBundleIdentifier: true,
    SUVerifyUpdateBeforeExtraction: true,
    SUEnableAutomaticChecks: true,
    SUAutomaticallyUpdate: true,
    SUScheduledCheckInterval: 3600,
  };
}

export function makeSigner(publicKey, seed) {
  if (!seed || Buffer.from(seed, "base64").length !== 32) throw Error("Invalid update signing key");
  const privateKey = createPrivateKey({
    key: { ...publicKey, d: Buffer.from(seed, "base64").toString("base64url") },
    format: "jwk",
  });
  const signature = (bytes) => sign(null, bytes, privateKey);
  return {
    signature,
    // Sparkle signs the exact UTF-8 bytes before its trailing signature comment.
    feed(xml) {
      const bytes = Buffer.from(xml);
      return (
        xml +
        `<!-- sparkle-signatures:\nedSignature: ${signature(bytes).toString("base64")}\nlength: ${bytes.length}\n-->\n`
      );
    },
  };
}

// Check the native bridge and the Linux signer's output against the bundled Sparkle release.
export function checkSparkleCompatibility(directory) {
  const bridgeTest = join(directory, "test-bridge");
  execFileSync("xcrun", [
    "clang",
    "-fobjc-arc",
    "-framework",
    "Cocoa",
    "-F",
    directory,
    "-framework",
    "Sparkle",
    "-Wl,-rpath,@executable_path",
    "-o",
    bridgeTest,
    "native/vertex-updater/VertexUpdater.test.m",
  ]);
  execFileSync(bridgeTest, { timeout: 10_000 });

  // This disposable pair is unrelated to either of the real channel keys.
  const pair = generateKeyPairSync("ed25519");
  const key = pair.publicKey.export({ format: "jwk" });
  const secret = pair.privateKey.export({ format: "jwk" });
  const seed = Buffer.from(secret.d, "base64url").toString("base64");
  const signer = makeSigner(key, seed);
  const verify = (...args) =>
    execFileSync(join(directory, "bin/sign_update"), ["--verify", "--ed-key-file", "-", ...args], {
      input: seed + "\n",
    });
  const file = join(directory, "sample.zip");
  writeFileSync(file, "Vertex compatibility test");
  verify(file, signer.signature(readFileSync(file)).toString("base64"));
  const feed = join(directory, "sample.xml");
  writeFileSync(
    feed,
    signer.feed(
      '<?xml version="1.0" encoding="utf-8"?><rss version="2.0"><channel><title>Vertex – test</title></channel></rss>',
    ),
  );
  verify(feed);
}

// The app and signing compatibility check use exactly this release.
export function unpackSparkle(directory) {
  const version = "2.11.1";
  const archive = process.env.VERTEX_SPARKLE_ARCHIVE || join(directory, "Sparkle.tar.xz");
  mkdirSync(directory, { recursive: true });
  if (!process.env.VERTEX_SPARKLE_ARCHIVE) {
    execFileSync("curl", [
      "-fsSL",
      "--retry",
      "3",
      "--proto",
      "=https",
      "--output",
      archive,
      `https://github.com/sparkle-project/Sparkle/releases/download/${version}/Sparkle-${version}.tar.xz`,
    ]);
  }
  const hash = createHash("sha256").update(readFileSync(archive)).digest("hex");
  if (hash !== "d1ab0b72bb04127d1bc3c530a65521a69399149c772d18937e4b5a18a73ade98") {
    throw Error("Sparkle download failed integrity verification");
  }
  execFileSync("tar", ["-xf", archive, "-C", directory]);
  return directory;
}
