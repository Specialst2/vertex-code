import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";

const channel = process.argv[2];
if (channel !== "stable" && channel !== "labs") throw Error("Unknown Vertex channel");
const base = JSON.parse(NodeFS.readFileSync("apps/desktop/package.json", "utf8")).version;
const build = process.env.VERTEX_BUILD_VERSION || (channel === "labs" ? "0.1" : base);
const version = channel === "labs" ? base + "-labs." + build : build;
if (process.env.APP_VERSION && process.env.APP_VERSION !== version) {
  throw Error("Vertex version and build disagree");
}
// Both shells run exactly the same tasks. Local packaging never contacts a release API.
NodeChildProcess.execFileSync(
  process.execPath,
  [process.env.npm_execpath, "run", "desktop:package"],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      VERTEX_CHANNEL: channel,
      APP_VERSION: version,
      VERTEX_BUILD_VERSION: build,
    },
  },
);
