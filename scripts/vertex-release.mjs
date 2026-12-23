// The signing job never installs dependencies or runs the downloaded app.
import { execFileSync } from "node:child_process";
import { verify } from "node:crypto";
import { appendFileSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { vertexProduct } from "../packages/shared/src/vertexProduct.ts";
import { repository, unpackSparkle, updateSettings } from "./lib/vertex-updates.mjs";

const env = process.env;
const labs = env.GITHUB_EVENT_NAME === "push";
const branch = labs ? "labs" : "main";
const channel = labs ? "labs" : "stable";
if (
  env.GITHUB_REPOSITORY !== repository ||
  env.GITHUB_REF !== "refs/heads/" + branch ||
  (!labs && env.GITHUB_EVENT_NAME !== "workflow_dispatch")
)
  throw Error("Publish Labs from pushes to labs and stable from manual runs on main only.");

const product = vertexProduct(labs);
const settings = updateSettings(channel);
const base = JSON.parse(readFileSync("apps/desktop/package.json", "utf8")).version;
const build = labs ? `${env.GITHUB_RUN_NUMBER}.${env.GITHUB_RUN_ATTEMPT}` : env.STABLE_VERSION;
const version = labs ? `${base}-labs.${build}` : build;
const tag = labs ? "labs-" + build : "v" + version;
const zip = `${product.slug}-${version}-mac-arm64.zip`;
const feed = channel + ".xml";
const run = (cmd, ...args) => execFileSync(cmd, args, { encoding: "utf8" }).trim();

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

function verifyFeed(xml) {
  const data = Buffer.from(xml);
  const match =
    /<!-- sparkle-signatures:\nedSignature: ([a-zA-Z0-9+/=]+)\nlength: (\d+)\n-->\s*$/.exec(xml);
  const key = {
    kty: "OKP",
    crv: "Ed25519",
    x: Buffer.from(settings.SUPublicEDKey, "base64").toString("base64url"),
  };
  if (
    !match ||
    Number(match[2]) !== data.indexOf("<!-- sparkle-signatures:") ||
    !verify(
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

const endpoint = `repos/${repository}/contents/${feed}`;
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
  const file = JSON.parse(run("gh", "api", endpoint + "?ref=updates"));
  const current = verifyFeed(Buffer.from(file.content, "base64").toString("utf8"));
  if (current) requireNewer(current);
  return file.sha;
}

switch (process.argv[2]) {
  case "prepare":
    currentFeed();
    appendFileSync(env.GITHUB_ENV, `APP_VERSION=${version}\nVERTEX_BUILD_VERSION=${build}\n`);
    break;
  case "archive": {
    const app = join(labs ? "release/labs" : "release", "mac-arm64", product.name + ".app");
    const plist = JSON.parse(
      run("plutil", "-convert", "json", "-o", "-", join(app, "Contents/Info.plist")),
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
    run("ditto", "-c", "-k", "--keepParent", "--sequesterRsrc", app, zip);
    break;
  }
  case "sign": {
    const privateKey = env.VERTEX_UPDATE_KEY;
    delete env.VERTEX_UPDATE_KEY;
    if (!privateKey) throw Error("Missing update signing key");
    const sparkle = unpackSparkle(join(env.RUNNER_TEMP, "sparkle"));
    const sign = (file) =>
      execFileSync(join(sparkle, "bin/sign_update"), ["--ed-key-file", "-", "-p", file], {
        input: privateKey + "\n",
        encoding: "utf8",
      }).trim();
    const signature = sign(zip);
    const url = `https://github.com/${repository}/releases/download/${tag}/${zip}`;
    writeFileSync(
      feed,
      `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0" xmlns:sparkle="http://www.andymatuschak.org/xml-namespaces/sparkle">
  <channel>
    <title>${product.name}</title>
    <sparkle:bundleIdentifier>${product.bundleId}</sparkle:bundleIdentifier>
    <item>
      <title>${product.name} ${version}</title>
      <sparkle:version>${build}</sparkle:version>
      <sparkle:shortVersionString>${version}</sparkle:shortVersionString>
      <sparkle:minimumSystemVersion>13.0</sparkle:minimumSystemVersion>
      <enclosure url="${url}" length="${statSync(zip).size}" type="application/octet-stream" sparkle:edSignature="${signature}"/>
    </item>
  </channel>
</rss>
`,
    );
    sign(feed);
    if (verifyFeed(readFileSync(feed, "utf8")) !== build) throw Error("Unexpected signed version");
    break;
  }
  case "publish": {
    const sha = currentFeed();
    const xml = readFileSync(feed, "utf8");
    if (verifyFeed(xml) !== build) throw Error("Unexpected signed version");
    const title = `${product.name} ${version}`;
    run(
      "gh",
      "release",
      "create",
      tag,
      zip,
      "--repo",
      repository,
      "--target",
      env.GITHUB_SHA,
      "--title",
      title,
      "--notes",
      `Apple Silicon macOS build from ${env.GITHUB_SHA}. Ad-hoc signed and not Apple notarized.`,
      ...(labs ? ["--prerelease", "--latest=false"] : ["--latest"]),
    );
    run(
      "gh",
      "api",
      "--method",
      "PUT",
      endpoint,
      "-f",
      "branch=updates",
      "-f",
      "sha=" + sha,
      "-f",
      "message=Publish " + title,
      "-f",
      "content=" + Buffer.from(xml).toString("base64"),
    );
    console.log("Published", title);
    break;
  }
  default:
    throw Error("Unknown release step");
}
