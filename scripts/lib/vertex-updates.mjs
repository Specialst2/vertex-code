import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const repository = "Specialst2/vertex-code";
// Public Ed25519 verification keys. Private keys stay in their respective GitHub environments.
const keys = {
  labs: "UgI5N/NO7PcZsWbPQ/9PcuRjUy8N6FGILcNqB4NDmS0=",
  stable: "9BHNCHJmzYbZOngt6UAAVeI8r4hu8fyeReECKBPzzV0=",
};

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

// Both the app and the isolated signing job use exactly this release.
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
