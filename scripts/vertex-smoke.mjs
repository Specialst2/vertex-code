// Launch the installed host with a disposable profile. No browser driver, UI
// input, live model turn, Studio discovery or screenshot is part of this check.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { strict as assert } from "node:assert";
import { vertexProduct } from "../packages/shared/src/vertexProduct.ts";
import { startupModules, verifyWindowsRuntime } from "./lib/vertex-windows-runtime.mjs";

const executable = resolve(process.argv[2]);
const product = vertexProduct(basename(executable) === "Vertex Labs.exe");
assert.equal(basename(executable), product.name + ".exe");
const resources = join(dirname(executable), "resources");
const app = join(resources, "app");
const manifest = JSON.parse(readFileSync(join(app, "package.json"), "utf8"));
assert.equal(manifest.name, product.slug);
assert.equal(manifest.version, process.argv[3]);
verifyWindowsRuntime(app);
const client = join(app, "apps/server/dist/client");
const html = readFileSync(join(client, "index.html"), "utf8");
assert.ok(html.includes("<title>" + product.name + "</title>"));
assert.ok(html.includes('alt="' + product.name + '"'), "Wrong startup logo label");
const webManifest = JSON.parse(readFileSync(join(client, "manifest.webmanifest"), "utf8"));
assert.equal(webManifest.name, product.name);
assert.equal(webManifest.short_name, product.name);
for (const icon of webManifest.icons) assert.ok(existsSync(join(client, icon.src)), icon.src);
if (product.stage === "Labs") {
  assert.deepEqual(
    readFileSync(join(client, "apple-touch-icon.png")),
    readFileSync(join(resources, "icon.png")),
  );
}
for (const notice of ["LICENSE", "LICENSE.upstream", "NOTICE", "TRADEMARK.md"]) {
  assert.deepEqual(
    readFileSync(join(app, notice)),
    readFileSync(new URL("../" + notice, import.meta.url)),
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
  assert.ok(existsSync(join(resources, file)), file);

const home = mkdtempSync(join(tmpdir(), "Vertex check "));
const roaming = join(home, "AppData", "Roaming");
const local = join(home, "AppData", "Local");
const state = join(home, product.home, "userdata");
for (const dir of [roaming, local, join(home, ".codex")]) mkdirSync(dir, { recursive: true });
const env = {
  ...process.env,
  USERPROFILE: home,
  HOME: home,
  APPDATA: roaming,
  LOCALAPPDATA: local,
  TEMP: home,
  TMP: home,
  CODEX_HOME: join(home, ".codex"),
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
  spawnSync(executable, [arg], {
    cwd: home,
    env,
    encoding: "utf8",
    timeout: 100_000,
    windowsHide: true,
  });
try {
  // Exercise the same Node runtime and resolution base as the packaged backend.
  const probe = spawnSync(
    executable,
    [
      "-e",
      'const load = require("node:module").createRequire(process.argv[1]); for (const name of process.argv.slice(2)) load(name);',
      join(app, "apps/server/dist/bin.mjs"),
      ...startupModules,
      ...(product.stage === "Labs" ? ["onnxruntime-node"] : []),
    ],
    {
      cwd: home,
      env: { ...env, ELECTRON_RUN_AS_NODE: "1" },
      encoding: "utf8",
      timeout: 30000,
      windowsHide: true,
    },
  );
  assert.equal(probe.status, 0, probe.error?.code ?? probe.stderr);
  const version = run("--version");
  assert.equal(version.status, 0, "Electron version check failed");
  assert.ok(version.stdout.includes(manifest.version), "Incorrect application version");
  const result = run("--vertex-startup-check");
  // Failed attempts survive a successful automatic restart in this fresh profile.
  const failureLog = join(state, "logs/server-child.log");
  if (existsSync(failureLog) && statSync(failureLog).size > 0) {
    const missing = readFileSync(failureLog, "utf8").match(
      /Cannot find (?:module|package) '[^']+'/,
    );
    assert.fail(missing?.[0] ?? "The backend failed during startup, possibly before a retry");
  }
  assert.equal(result.status, 0, result.error?.code ?? "Hidden startup failed");
  assert.match(
    result.stdout,
    /^VERTEX_BACKEND_HTTP_READY\r?$/m,
    "No backend HTTP readiness signal",
  );
  assert.ok(statSync(join(state, "statev2.sqlite")).size > 0, "No database");
  assert.ok(existsSync(join(roaming, product.profile)), "Wrong browser profile");
  const other = vertexProduct(product.stage !== "Labs");
  assert.ok(!existsSync(join(home, other.home)) && !existsSync(join(roaming, other.profile)));
  console.log(
    product.name,
    manifest.version,
    "passed hidden renderer, backend HTTP and isolated database checks",
  );
} finally {
  rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
}
