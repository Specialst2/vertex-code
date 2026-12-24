import * as NodeCrypto from "node:crypto";
import { vertexProduct, vertexRepository as repository } from "./vertexProduct.ts";

export { repository };
// Public keys only. Each GitHub environment holds its own private seed.
export const keys = {
  labs: "UgI5N/NO7PcZsWbPQ/9PcuRjUy8N6FGILcNqB4NDmS0=",
  stable: "9BHNCHJmzYbZOngt6UAAVeI8r4hu8fyeReECKBPzzV0=",
};
type Channel = keyof typeof keys;

export function windowsRelease(channel: Channel, version: string) {
  const match =
    /^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})(?:-labs\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7}))?$/.exec(
      version,
    );
  const labs = channel === "labs";
  if (!match || labs !== !!match[4]) throw Error("Invalid Windows channel or version");
  const product = vertexProduct(labs);
  const build = labs ? match[4] + "." + match[5] : version;
  const tag = labs ? "labs-" + build : "v" + version;
  const file = product.slug + "-" + version + "-win-x64.exe";
  return {
    build,
    file,
    bundleId: product.bundleId,
    version,
    url: "https://github.com/" + repository + "/releases/download/" + tag + "/" + file,
  };
}

export function newerBuild(candidate: string, installed: string) {
  const old = installed.split(".").map(Number);
  const delta = candidate.split(".").map((n, i) => Number(n) - old[i]!);
  return (delta.find(Boolean) ?? 0) > 0;
}

// The signature covers platform, channel, identity, version and the exact installer
// digest. Derive the URL locally so even a signed feed cannot choose an arbitrary host.
export function windowsMessage(channel: Channel, version: string, size: number, sha256: string) {
  const { bundleId, build } = windowsRelease(channel, version);
  if (
    !Number.isSafeInteger(size) ||
    size < 1 ||
    size > 1024 ** 3 ||
    typeof sha256 !== "string" ||
    !/^[0-9a-f]{64}$/.test(sha256)
  ) {
    throw Error("Invalid Windows installer metadata");
  }
  return JSON.stringify({
    format: "vertex-win-x64-v1",
    channel,
    bundleId,
    version,
    build,
    size,
    sha256,
  });
}

export function verifyWindowsFeed(feed: string, channel: Channel, publicKey = keys[channel]) {
  const { message, signature } = JSON.parse(feed);
  if (
    typeof message !== "string" ||
    typeof signature !== "string" ||
    !NodeCrypto.verify(
      null,
      Buffer.from(message),
      {
        key: {
          kty: "OKP",
          crv: "Ed25519",
          x: Buffer.from(publicKey, "base64").toString("base64url"),
        },
        format: "jwk",
      },
      Buffer.from(signature, "base64"),
    )
  ) {
    throw Error("Invalid Windows update signature");
  }
  const { version, size, sha256 } = JSON.parse(message) as {
    version: string;
    size: number;
    sha256: string;
  };
  if (typeof version !== "string" || message !== windowsMessage(channel, version, size, sha256))
    throw Error("Windows update identity mismatch");
  return { ...windowsRelease(channel, version), size, sha256 };
}
