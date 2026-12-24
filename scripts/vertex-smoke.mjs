// Launch the installed host with a disposable profile. No browser driver, UI
// input, live model turn, Studio discovery or screenshot is part of this check.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeAssert from "node:assert/strict";
import { vertexProduct } from "../packages/shared/src/vertexProduct.ts";
import { startupModules, verifyWindowsRuntime } from "./lib/vertex-windows-runtime.mjs";

const executable = NodePath.resolve(process.argv[2]);
const product = vertexProduct(NodePath.basename(executable) === "Vertex Labs.exe");
NodeAssert.equal(NodePath.basename(executable), product.name + ".exe");
const resources = NodePath.join(NodePath.dirname(executable), "resources");
const app = NodePath.join(resources, "app");
const manifest = JSON.parse(NodeFS.readFileSync(NodePath.join(app, "package.json"), "utf8"));
NodeAssert.equal(manifest.name, product.slug);
NodeAssert.equal(manifest.version, process.argv[3]);
verifyWindowsRuntime(app);
const client = NodePath.join(app, "apps/server/dist/client");
const html = NodeFS.readFileSync(NodePath.join(client, "index.html"), "utf8");
NodeAssert.ok(html.includes("<title>" + product.name + "</title>"));
NodeAssert.ok(html.includes('alt="' + product.name + '"'), "Wrong startup logo label");
const webManifest = JSON.parse(
  NodeFS.readFileSync(NodePath.join(client, "manifest.webmanifest"), "utf8"),
);
NodeAssert.equal(webManifest.name, product.name);
NodeAssert.equal(webManifest.short_name, product.name);
for (const icon of webManifest.icons)
  NodeAssert.ok(NodeFS.existsSync(NodePath.join(client, icon.src)), icon.src);
if (product.stage === "Labs") {
  NodeAssert.deepEqual(
    NodeFS.readFileSync(NodePath.join(client, "apple-touch-icon.png")),
    NodeFS.readFileSync(NodePath.join(resources, "icon.png")),
  );
}
for (const notice of ["LICENSE", "LICENSE.upstream", "NOTICE", "TRADEMARK.md"]) {
  NodeAssert.deepEqual(
    NodeFS.readFileSync(NodePath.join(app, notice)),
    NodeFS.readFileSync(new URL("../" + notice, import.meta.url)),
  );
}
for (const file of [
  "app/apps/server/dist/bin.mjs",
  "app/src-tauri/target/release/vertex-studio.exe",
  "resource-monitor/t3-resource-monitor.exe",
  "app/LICENSE.upstream",
  "app/NOTICE",
  "app/src-tauri/resources/THIRD_PARTY_NOTICES.txt",
  "app/apps/desktop/dist-electron/preload.cjs",
])
  NodeAssert.ok(NodeFS.existsSync(NodePath.join(resources, file)), file);

const home = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "Vertex check "));
const roaming = NodePath.join(home, "AppData", "Roaming");
const local = NodePath.join(home, "AppData", "Local");
const state = NodePath.join(home, product.home, "userdata");
for (const dir of [roaming, local, NodePath.join(home, ".codex")])
  NodeFS.mkdirSync(dir, { recursive: true });
const env = {
  ...process.env,
  USERPROFILE: home,
  HOME: home,
  APPDATA: roaming,
  LOCALAPPDATA: local,
  TEMP: home,
  TMP: home,
  CODEX_HOME: NodePath.join(home, ".codex"),
  VERTEX_STARTUP_CHECK: "1",
  T3CODE_DISABLE_AUTO_UPDATE: "true",
};
for (const key of [
  "ELECTRON_RUN_AS_NODE",
  "NODE_OPTIONS",
  "NODE_PATH",
  "NODE_COMPILE_CACHE",
  "OPENAI_API_KEY",
  "CODEX_API_KEY",
  "VERTEX_LABS_HOME",
  "VERTEX_CODE_HOME",
  "T3CODE_HOME",
  "VITE_DEV_SERVER_URL",
  "T3CODE_PORT",
  "GITHUB_TOKEN",
  "GH_TOKEN",
  "VERTEX_UPDATE_KEY",
])
  delete env[key];

const run = (arg) =>
  NodeChildProcess.spawnSync(executable, [arg], {
    cwd: home,
    env,
    encoding: "utf8",
    timeout: 100_000,
    windowsHide: true,
  });
try {
  // Exercise the same Node runtime and resolution base as the packaged backend.
  const probe = NodeChildProcess.spawnSync(
    executable,
    [
      "-e",
      'const load = require("node:module").createRequire(process.argv[1]); for (const name of process.argv.slice(2)) load(name);',
      NodePath.join(app, "apps/server/dist/bin.mjs"),
      ...startupModules,
    ],
    {
      cwd: home,
      env: { ...env, ELECTRON_RUN_AS_NODE: "1" },
      encoding: "utf8",
      timeout: 30000,
      windowsHide: true,
    },
  );
  NodeAssert.equal(probe.status, 0, probe.error?.code ?? probe.stderr);
  const version = run("--version");
  NodeAssert.equal(version.status, 0, "Electron version check failed");
  NodeAssert.ok(version.stdout.includes(manifest.version), "Incorrect application version");
  const result = run("--vertex-startup-check");
  // Failed attempts survive a successful automatic restart in this fresh profile.
  const failureLog = NodePath.join(state, "logs/server-child.log");
  if (NodeFS.existsSync(failureLog) && NodeFS.statSync(failureLog).size > 0) {
    const missing = NodeFS.readFileSync(failureLog, "utf8").match(
      /Cannot find (?:module|package) '[^']+'/,
    );
    NodeAssert.fail(missing?.[0] ?? "The backend failed during startup, possibly before a retry");
  }
  NodeAssert.equal(result.status, 0, result.error?.code ?? "Hidden startup failed");
  NodeAssert.match(
    result.stdout,
    /^VERTEX_BACKEND_HTTP_READY\r?$/m,
    "No backend HTTP readiness signal",
  );
  NodeAssert.ok(NodeFS.statSync(NodePath.join(state, "statev2.sqlite")).size > 0, "No database");
  NodeAssert.ok(
    NodeFS.existsSync(NodePath.join(roaming, product.profile)),
    "Wrong browser profile",
  );
  const other = vertexProduct(product.stage !== "Labs");
  NodeAssert.ok(
    !NodeFS.existsSync(NodePath.join(home, other.home)) &&
      !NodeFS.existsSync(NodePath.join(roaming, other.profile)),
  );
  console.log(
    product.name,
    manifest.version,
    "passed hidden renderer, backend HTTP and isolated database checks",
  );
} finally {
  NodeFS.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
}
