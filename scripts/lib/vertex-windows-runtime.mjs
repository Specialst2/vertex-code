import * as NodeFS from "node:fs";
import * as NodeModule from "node:module";
import * as NodePath from "node:path";
import { selectCliRuntimeExternalDependencies } from "./cli-external-packages.ts";
import { selectDesktopRuntimeExternalDependencies } from "./desktop-external-packages.ts";

const read = (file) => JSON.parse(NodeFS.readFileSync(file, "utf8"));
const server = read(new URL("../../apps/server/package.json", import.meta.url));
const desktop = read(new URL("../../apps/desktop/package.json", import.meta.url));

// These are loaded via createRequire in the server, outside the bundler's import graph.
export const startupModules = ["undici", "ffi-rs", "@ff-labs/fff-node", "node-pty", "koffi"];

export function verifyWindowsRuntime(app) {
  const root = NodeFS.realpathSync(NodePath.join(app, "node_modules")) + NodePath.sep;
  const checked = new Set();
  function verify(name, parent, entry = false) {
    const file = NodeModule.findPackageJSON(name, parent);
    if (!file || !NodeFS.realpathSync(file).startsWith(root))
      throw Error("Runtime dependency outside the application: " + name);
    if (entry) {
      // The speech worker uses the disk entry because the package only exports "import".
      const path =
        name === "transcribe-cpp"
          ? NodePath.join(NodePath.dirname(file), "dist/index.js")
          : NodeModule.createRequire(parent).resolve(name);
      if (!NodeFS.existsSync(path) || !NodeFS.realpathSync(path).startsWith(root))
        throw Error("Missing packaged entry point: " + name);
    }
    if (checked.has(file)) return;
    checked.add(file);
    const pkg = read(file);
    for (const dep of Object.keys(pkg.dependencies ?? {})) verify(dep, file);
    // Native add-ons mark every platform optional, including the one being shipped.
    for (const dep of Object.keys(pkg.optionalDependencies ?? {}))
      if (dep.includes("win32-x64")) verify(dep, file);
  }
  const backend = NodePath.join(app, "apps/server/dist/bin.mjs");
  const host = NodePath.join(app, "apps/desktop/dist-electron/main.cjs");
  for (const name of Object.keys(selectDesktopRuntimeExternalDependencies(desktop.dependencies)))
    verify(name, host, true);
  for (const name of new Set([
    ...startupModules,
    ...Object.keys(selectCliRuntimeExternalDependencies(server.dependencies)),
  ]))
    verify(name, backend, true);
  console.log("Verified", checked.size, "packaged Windows runtime dependencies");
}
