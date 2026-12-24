import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { vertexProduct } from "../packages/shared/src/vertexProduct.ts";
import { checkSparkleCompatibility, unpackSparkle, updateSettings } from "./lib/vertex-updates.mjs";
import { selectCliRuntimeExternalDependencies } from "./lib/cli-external-packages.ts";
import { selectDesktopRuntimeExternalDependencies } from "./lib/desktop-external-packages.ts";
import { verifyWindowsRuntime } from "./lib/vertex-windows-runtime.mjs";

const windows = process.platform === "win32" && process.arch === "x64";
if (!windows && !(process.platform === "darwin" && process.arch === "arm64"))
  throw Error("Run on x64 Windows or an Apple Silicon Mac");
const suffix = windows ? ".exe" : "";
const manifest = (dir) =>
  JSON.parse(NodeFS.readFileSync(NodePath.join(dir, "package.json"), "utf8"));
NodeChildProcess.execFileSync(process.execPath, ["scripts/notices.mjs"], { stdio: "inherit" });
const desktop = manifest("apps/desktop");
const stage = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "vertex-stage-"));
const app = NodePath.join(stage, "shell");
const modules = NodePath.join(stage, "externals");
const runtime = NodePath.resolve(
  process.env.VERTEX_ELECTRON_DIST ?? "apps/desktop/node_modules/electron/dist",
);
const channel = process.env.VERTEX_CHANNEL;
if (channel !== "stable" && channel !== "labs")
  throw Error("Run npm run desktop:build or npm run desktop:labs.");
const labs = channel === "labs";
const product = vertexProduct(labs);
const version = process.env.APP_VERSION || desktop.version;
const build = process.env.VERTEX_BUILD_VERSION || (labs ? "0.1" : version);
const output = NodePath.resolve(labs ? "release/labs" : "release");
const icons = NodePath.resolve(labs ? "assets/labs" : "assets");
// Never wrap a stale Labs build in the stable identity, or the reverse.
if (
  !NodeFS.readFileSync("apps/server/dist/client/index.html", "utf8").includes(
    `<title>${product.name}</title>`,
  )
) {
  throw Error("Client and package identities differ. Rebuild the selected app.");
}
const copy = (from, to) =>
  NodeFS.cpSync(from, to, {
    recursive: true,
    verbatimSymlinks: true,
    filter: (path) => NodePath.basename(path) !== "node_modules" && !path.endsWith(".map"),
  });
const seen = new Map();
// Resolve the exact installed versions from the lockfile, including native optional packages.
function add(name, from, parent, optional = false) {
  let dir = NodeFS.realpathSync(from);
  while (!NodeFS.existsSync(NodePath.join(dir, "node_modules", name, "package.json"))) {
    if (dir === NodePath.dirname(dir)) {
      if (optional) return;
      throw Error("Missing dependency " + name);
    }
    dir = NodePath.dirname(dir);
  }
  const source = NodeFS.realpathSync(NodePath.join(dir, "node_modules", name));
  const top = NodePath.join(modules, name);
  const dest =
    seen.has(top) && seen.get(top) !== source ? NodePath.join(parent, "node_modules", name) : top;
  if (seen.get(dest) === source) return;
  seen.set(dest, source);
  copy(source, dest);
  const pkg = manifest(source);
  for (const dep of Object.keys({ ...pkg.dependencies, ...pkg.optionalDependencies })) {
    add(dep, source, dest, Boolean(pkg.optionalDependencies?.[dep]));
  }
}
try {
  const sparkle = windows ? null : unpackSparkle(NodePath.join(stage, "sparkle"));
  if (sparkle) checkSparkleCompatibility(sparkle);
  for (const name of Object.keys(selectDesktopRuntimeExternalDependencies(desktop.dependencies)))
    add(name, "apps/desktop", modules);
  for (const name of Object.keys(
    selectCliRuntimeExternalDependencies(manifest("apps/server").dependencies),
  ))
    add(name, "apps/server", modules);
  for (const path of [
    "apps/desktop/dist-electron",
    "apps/server/dist",
    "src-tauri/target/release/vertex-studio" + suffix,
    "LICENSE",
    "LICENSE.upstream",
    "src-tauri/resources/THIRD_PARTY_NOTICES.txt",
    "TRADEMARK.md",
    "NOTICE",
    "third-party-licenses",
  ]) {
    copy(path, NodePath.join(app, path));
  }
  if (labs) {
    const client = NodePath.join(app, "apps/server/dist/client");
    copy(NodePath.join(icons, "icon.png"), NodePath.join(client, "apple-touch-icon.png"));
    const indexPath = NodePath.join(client, "index.html");
    const html = NodeFS.readFileSync(indexPath, "utf8")
      .replace(
        /<link[^>]+href="\/favicon\.ico"[^>]*>/,
        '<link rel="icon" href="/apple-touch-icon.png" />',
      )
      .replaceAll("Vertex Code", product.name);
    NodeFS.writeFileSync(indexPath, html);
    const manifestPath = NodePath.join(client, "manifest.webmanifest");
    const webManifest = JSON.parse(NodeFS.readFileSync(manifestPath, "utf8"));
    NodeFS.writeFileSync(
      manifestPath,
      JSON.stringify({
        ...webManifest,
        name: product.name,
        short_name: product.name,
        icons: [{ src: "/apple-touch-icon.png", sizes: "512x512", type: "image/png" }],
      }),
    );
  }
  const resources = [
    { from: modules, to: "app/node_modules" },
    { from: NodePath.join(icons, "icon.png"), to: "icon.png" },
    { from: NodePath.join(runtime, "LICENSE"), to: "LICENSE.electron" },
    { from: NodePath.join(runtime, "LICENSES.chromium.html"), to: "LICENSES.chromium.html" },
    {
      from: NodePath.resolve("native/resource-monitor/target/release/t3-resource-monitor" + suffix),
      to: "resource-monitor/t3-resource-monitor" + suffix,
    },
  ];
  if (sparkle) {
    resources.push({ from: NodePath.join(sparkle, "LICENSE"), to: "LICENSE.Sparkle" });
    const speech = NodePath.resolve("native/apple-speech/build/arm64/t3-apple-speech");
    if (NodeFS.existsSync(speech))
      resources.push({ from: speech, to: "apple-speech/t3-apple-speech" });
  }
  NodeFS.writeFileSync(
    NodePath.join(app, "package.json"),
    JSON.stringify({
      name: product.slug,
      productName: product.name,
      version,
      author: desktop.author,
      description: desktop.description,
      main: "apps/desktop/dist-electron/boot.cjs",
      build: {
        appId: product.bundleId,
        buildVersion: build,
        productName: product.name,
        copyright: "Copyright © 2026 Spec Builds. Includes software by T3 Tools Inc.",
        asar: false,
        npmRebuild: false,
        publish: null,
        electronVersion: desktop.dependencies.electron,
        electronDist: runtime,
        directories: { output },
        extraResources: resources,
        electronFuses: { enableNodeCliInspectArguments: false, resetAdHocDarwinSignature: true },
        protocols: [{ name: product.name, schemes: [product.scheme] }],
        win: {
          target: "nsis",
          icon: NodePath.join(icons, "icon.png"),
          executableName: product.name,
          artifactName: product.slug + "-" + version + "-win-x64.exe",
        },
        nsis: {
          ...(windows && {
            include: NodePath.resolve("scripts/vertex-installer.nsh"),
            // Both signed feeds ship the full installer and never use a block map.
            differentialPackage: false,
            // Put all resources in the main archive. Reserve customFiles_x64 for the final rename.
            preCompressedFileExtensions: [],
          }),
          oneClick: true,
          perMachine: false,
          allowElevation: false,
          runAfterFinish: false,
          createDesktopShortcut: true,
          createStartMenuShortcut: true,
          shortcutName: product.name,
          deleteAppDataOnUninstall: false,
        },
        mac: {
          identity: null,
          icon: NodePath.join(icons, "icon.icns"),
          category: "public.app-category.developer-tools",
          extendInfo: {
            ...updateSettings(channel),
            NSMicrophoneUsageDescription: "Use your microphone for dictation.",
            NSSpeechRecognitionUsageDescription:
              "Transcribe dictation on this Mac when you select Apple Speech.",
            NSAutoFillRequiresTextContentTypeForOneTimeCodeOnMac: true,
            NSScreenCaptureUsageDescription: "Share a window when you request a screenshot.",
          },
        },
      },
    }),
  );
  const buildApp = (...args) =>
    NodeChildProcess.execFileSync(
      process.execPath,
      [
        NodePath.resolve("apps/desktop/node_modules/electron-builder/cli.js"),
        "--projectDir",
        app,
        ...args,
        "--publish",
        "never",
      ],
      { stdio: "inherit", env: { ...process.env, CSC_IDENTITY_AUTO_DISCOVERY: "false" } },
    );
  if (windows) {
    buildApp("--win", "--x64", "--dir");
    // NSIS copies the executable before resources/app/node_modules. A shortcut can
    // otherwise start the backend in the middle of an update, even with /S.
    const unpacked = NodePath.join(output, "win-unpacked");
    verifyWindowsRuntime(NodePath.join(unpacked, "resources/app"));
    const exe = NodePath.join(unpacked, product.name + ".exe");
    NodeFS.renameSync(exe, exe + ".pending");
    try {
      buildApp("--win", "nsis", "--x64", "--prepackaged", unpacked);
    } finally {
      NodeFS.renameSync(exe + ".pending", exe);
    }
  } else {
    buildApp("--mac", "--arm64", "--dir");
  }
  if (sparkle) {
    const bundle = NodePath.join(output, "mac-arm64", product.name + ".app");
    NodeChildProcess.execFileSync(
      "/usr/bin/codesign",
      ["--force", "--deep", "--sign", "-", bundle],
      {
        stdio: "inherit",
      },
    );
    // Keep the upstream signatures on Sparkle and its nested installer services.
    const frameworks = NodePath.join(bundle, "Contents/Frameworks");
    const bridge = NodePath.join(frameworks, "VertexUpdater.dylib");
    NodeChildProcess.execFileSync("ditto", [
      NodePath.join(sparkle, "Sparkle.framework"),
      NodePath.join(frameworks, "Sparkle.framework"),
    ]);
    NodeChildProcess.execFileSync("xcrun", [
      "clang",
      "-arch",
      "arm64",
      "-mmacosx-version-min=12.0",
      "-fobjc-arc",
      "-dynamiclib",
      "-framework",
      "Cocoa",
      "-F",
      sparkle,
      "-framework",
      "Sparkle",
      "-Wl,-rpath,@loader_path",
      "-Wl,-install_name,@rpath/VertexUpdater.dylib",
      "-o",
      bridge,
      "native/vertex-updater/VertexUpdater.m",
    ]);
    NodeChildProcess.execFileSync("/usr/bin/codesign", ["--force", "--sign", "-", bridge]);
    NodeChildProcess.execFileSync("/usr/bin/codesign", ["--force", "--sign", "-", bundle]);
    NodeChildProcess.execFileSync("/usr/bin/codesign", ["--verify", "--deep", "--strict", bundle], {
      stdio: "inherit",
    });
    console.log(bundle);
  }
} finally {
  NodeFS.rmSync(stage, { recursive: true, force: true });
}
