// The signing job never installs dependencies or runs the downloaded app.
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { vertexProduct } from "../packages/shared/src/vertexProduct.ts";
import {
  verifyWindowsFeed,
  windowsMessage,
  windowsRelease,
} from "../packages/shared/src/vertexUpdates.ts";
import { makeSigner, repository, updateSettings } from "./lib/vertex-updates.mjs";

const env = process.env;
const labs = env.GITHUB_EVENT_NAME === "push";
const branch = labs ? "labs" : "main";
const channel = labs ? "labs" : "stable";
const platform = labs ? env.VERTEX_RELEASE_PLATFORM : "both";
if (labs && platform !== "windows" && platform !== "mac")
  throw Error("Choose a Labs release platform");
if (
  env.GITHUB_REPOSITORY !== repository ||
  env.GITHUB_REF !== "refs/heads/" + branch ||
  (!labs && env.GITHUB_EVENT_NAME !== "workflow_dispatch")
)
  throw Error("Publish Labs from pushes to labs and stable from manual runs on main only.");

const product = vertexProduct(labs);
const settings = updateSettings(channel);
const base = JSON.parse(NodeFS.readFileSync("apps/desktop/package.json", "utf8")).version;
const build = labs ? `1.${env.GITHUB_RUN_NUMBER}` : env.STABLE_VERSION;
const version = labs ? `${base}-labs.${build}` : build;
// Windows clients derive the tag locally. Sparkle follows the signed enclosure URL.
const tag = labs ? "labs-" + build + (platform === "mac" ? "-mac" : "") : "v" + version;
const zip = `${product.slug}-${version}-mac-arm64.zip`;
const feed = channel + ".xml";
const windowsFeed = channel + "-win-x64.json";
const installer = windowsRelease(channel, version).file;
const run = (cmd, ...args) => NodeChildProcess.execFileSync(cmd, args, { encoding: "utf8" }).trim();

function parseVersion(number) {
  if (typeof number !== "string" || !/^(0|[1-9]\d{0,7})(\.(0|[1-9]\d{0,7})){1,2}$/.test(number)) {
    throw Error("Invalid build version");
  }
  return number.split(".").map(Number);
}
if (parseVersion(build).length !== (labs ? 2 : 3)) throw Error("Enter a stable version as X.Y.Z");
function requireNewer(previous) {
  const old = parseVersion(previous);
  const delta = parseVersion(build).map((n, i) => n - (old[i] ?? 0));
  if (!(delta.find(Boolean) > 0)) throw Error("Build must be newer than " + previous);
}
if (!labs) requireNewer(base);

const key = {
  kty: "OKP",
  crv: "Ed25519",
  x: Buffer.from(settings.SUPublicEDKey, "base64").toString("base64url"),
};

function verifyFeed(xml) {
  const data = Buffer.from(xml);
  const match =
    /<!-- sparkle-signatures:\nedSignature: ([a-zA-Z0-9+/=]+)\nlength: (\d+)\n-->\s*$/.exec(xml);
  if (
    !match ||
    Number(match[2]) !== data.indexOf("<!-- sparkle-signatures:") ||
    !NodeCrypto.verify(
      null,
      data.subarray(0, Number(match[2])),
      { key, format: "jwk" },
      Buffer.from(match[1], "base64"),
    ) ||
    !xml.includes(`<sparkle:bundleIdentifier>${product.bundleId}</sparkle:bundleIdentifier>`)
  ) {
    throw Error("Wrong key, bundle or invalid update feed");
  }
  return xml.match(/<sparkle:version>([^<]+)<\/sparkle:version>/)?.[1];
}

function currentFeed() {
  const head = run(
    "gh",
    "api",
    `repos/${repository}/git/ref/heads/${branch}`,
    "--jq",
    ".object.sha",
  );
  if (head !== env.GITHUB_SHA)
    throw Error("Branch changed. Only its current head may be published.");
  const parent = run(
    "gh",
    "api",
    "repos/" + repository + "/git/ref/heads/updates",
    "--jq",
    ".object.sha",
  );
  const endpoint = `repos/${repository}/contents`;
  if (platform !== "windows") {
    const file = JSON.parse(run("gh", "api", `${endpoint}/${feed}?ref=${parent}`));
    const current = verifyFeed(Buffer.from(file.content, "base64").toString("utf8"));
    if (current) requireNewer(current);
  }
  if (platform !== "mac") {
    // Bootstrap only when the pinned tree actually lacks a Windows feed.
    const files = JSON.parse(run("gh", "api", endpoint + "?ref=" + parent));
    if (files.some((file) => file.name === windowsFeed)) {
      const file = JSON.parse(run("gh", "api", `${endpoint}/${windowsFeed}?ref=${parent}`));
      const content = Buffer.from(file.content, "base64").toString("utf8");
      requireNewer(verifyWindowsFeed(content, channel).build);
    }
  }
  return parent;
}

function gitData(method, path, body) {
  return JSON.parse(
    NodeChildProcess.execFileSync(
      "gh",
      ["api", "--method", method, "repos/" + repository + "/git/" + path, "--input", "-"],
      { input: JSON.stringify(body), encoding: "utf8" },
    ),
  );
}

// Base each non-forced update on the latest tree, preserving all unrelated feeds.
function advanceFeeds(parent, title, feeds) {
  const base = JSON.parse(run("gh", "api", "repos/" + repository + "/git/commits/" + parent));
  const tree = gitData("POST", "trees", {
    base_tree: base.tree.sha,
    tree: Object.entries(feeds).map(([path, content]) => ({
      path,
      content,
      mode: "100644",
      type: "blob",
    })),
  });
  const commit = gitData("POST", "commits", {
    message: "Publish " + title,
    tree: tree.sha,
    parents: [parent],
  });
  gitData("PATCH", "refs/heads/updates", { sha: commit.sha, force: false });
}

function installerInfo() {
  const bytes = NodeFS.readFileSync(installer);
  if (bytes.toString("ascii", 0, 2) !== "MZ") throw Error("Missing Windows executable");
  return windowsMessage(
    channel,
    version,
    bytes.length,
    NodeCrypto.createHash("sha256").update(bytes).digest("hex"),
  );
}

switch (process.argv[2]) {
  case "prepare":
    currentFeed();
    NodeFS.appendFileSync(
      env.GITHUB_ENV,
      `APP_VERSION=${version}\nVERTEX_BUILD_VERSION=${build}\n`,
    );
    break;
  case "archive": {
    const app = NodePath.join(
      labs ? "release/labs" : "release",
      "mac-arm64",
      product.name + ".app",
    );
    const plist = JSON.parse(
      run("plutil", "-convert", "json", "-o", "-", NodePath.join(app, "Contents/Info.plist")),
    );
    const expected = {
      CFBundleIdentifier: product.bundleId,
      CFBundleVersion: build,
      CFBundleShortVersionString: version,
      ...settings,
    };
    for (const [key, value] of Object.entries(expected)) {
      if (plist[key] !== value) throw Error("Unexpected " + key + " in bundle");
    }
    run("codesign", "--verify", "--deep", "--strict", app);
    const compression = labs ? ["--zlibCompressionLevel", "3"] : [];
    run("ditto", "-c", "-k", ...compression, "--keepParent", "--sequesterRsrc", app, zip);
    break;
  }
  case "sign": {
    const seed = env.VERTEX_UPDATE_KEY;
    delete env.VERTEX_UPDATE_KEY;
    const signer = makeSigner(key, seed);
    if (platform !== "windows") {
      const archive = NodeFS.readFileSync(zip);
      const signature = signer.signature(archive);
      if (!NodeCrypto.verify(null, archive, { key, format: "jwk" }, signature))
        throw Error("Wrong archive signing key");
      const url = `https://github.com/${repository}/releases/download/${tag}/${zip}`;
      const xml = `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0" xmlns:sparkle="http://www.andymatuschak.org/xml-namespaces/sparkle">
  <channel>
    <title>${product.name}</title>
    <sparkle:bundleIdentifier>${product.bundleId}</sparkle:bundleIdentifier>
    <item>
      <title>${product.name} ${version}</title>
      <sparkle:version>${build}</sparkle:version>
      <sparkle:shortVersionString>${version}</sparkle:shortVersionString>
      <sparkle:minimumSystemVersion>13.0</sparkle:minimumSystemVersion>
      <enclosure url="${url}" length="${archive.length}" type="application/octet-stream" sparkle:edSignature="${signature.toString("base64")}"/>
    </item>
  </channel>
</rss>`;
      const signed = signer.feed(xml);
      if (verifyFeed(signed) !== build) throw Error("Unexpected signed version");
      NodeFS.writeFileSync(feed, signed);
    }
    if (platform === "mac") break;
    const message = installerInfo();
    const windows = JSON.stringify({
      message,
      signature: signer.signature(Buffer.from(message)).toString("base64"),
    });
    if (verifyWindowsFeed(windows, channel).build !== build)
      throw Error("Unexpected Windows build");
    NodeFS.writeFileSync(windowsFeed, windows);
    break;
  }
  case "publish": {
    const sha = currentFeed();
    const feeds = {};
    const assets = [];
    if (platform !== "windows") {
      feeds[feed] = NodeFS.readFileSync(feed, "utf8");
      if (verifyFeed(feeds[feed]) !== build) throw Error("Unexpected signed version");
      assets.push(zip);
    }
    if (platform !== "mac") {
      feeds[windowsFeed] = NodeFS.readFileSync(windowsFeed, "utf8");
      if (
        verifyWindowsFeed(feeds[windowsFeed], channel).build !== build ||
        JSON.parse(feeds[windowsFeed]).message !== installerInfo()
      )
        throw Error("Unexpected Windows installer");
      assets.push(installer);
    }
    const suffix = labs ? (platform === "windows" ? " (Windows)" : " (macOS)") : "";
    const title = `${product.name} ${version}${suffix}`;
    const notes = {
      windows: `x64 Windows from ${env.GITHUB_SHA}. Windows uses signed update metadata without Authenticode.`,
      mac: `Apple Silicon macOS from ${env.GITHUB_SHA}. macOS is ad-hoc signed without notarization.`,
      both: `Apple Silicon macOS and x64 Windows from ${env.GITHUB_SHA}. macOS is ad-hoc signed without notarization. Windows uses signed update metadata without Authenticode.`,
    };
    run(
      "gh",
      "release",
      "create",
      tag,
      ...assets,
      "--repo",
      repository,
      "--target",
      env.GITHUB_SHA,
      "--title",
      title,
      "--notes",
      notes[platform],
      ...(labs ? ["--prerelease", "--latest=false"] : ["--latest"]),
    );
    // Another platform can finish during upload or between our read and write.
    const parent = labs ? currentFeed() : sha;
    try {
      advanceFeeds(parent, title, feeds);
    } catch (error) {
      const latest = currentFeed();
      if (latest === parent) throw error;
      advanceFeeds(latest, title, feeds);
    }
    console.log("Published", title);
    break;
  }
  default:
    throw Error("Unknown release step");
}
