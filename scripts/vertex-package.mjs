import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname, basename } from "node:path";
import { vertexProduct } from "../packages/shared/src/vertexProduct.ts";
import { checkSparkleCompatibility, unpackSparkle, updateSettings } from "./lib/vertex-updates.mjs";
import { selectCliRuntimeExternalDependencies } from "./lib/cli-external-packages.ts";
import { selectDesktopRuntimeExternalDependencies } from "./lib/desktop-external-packages.ts";
import { verifyWindowsRuntime } from "./lib/vertex-windows-runtime.mjs";

const windows = process.platform === "win32" && process.arch === "x64";
if (!windows && !(process.platform === "darwin" && process.arch === "arm64"))
  throw Error("Run on x64 Windows or an Apple Silicon Mac");
const suffix = windows ? ".exe" : "";
const manifest = (dir) => JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
execFileSync(process.execPath, ["scripts/notices.mjs"], { stdio: "inherit" });
const desktop = manifest("apps/desktop");
const stage = mkdtempSync(join(tmpdir(), "vertex-stage-"));
const app = join(stage, "shell");
const modules = join(stage, "externals");
const runtime = resolve(
  process.env.VERTEX_ELECTRON_DIST ?? "apps/desktop/node_modules/electron/dist",
);
const channel = process.env.VERTEX_CHANNEL;
if (channel !== "stable" && channel !== "labs")
  throw Error("Run npm run desktop:build or npm run desktop:labs.");
const labs = channel === "labs";
const labsWindows = windows && labs;
const product = vertexProduct(labs);
const version = process.env.APP_VERSION || desktop.version;
const build = process.env.VERTEX_BUILD_VERSION || (labs ? "0.1" : version);
const output = resolve(labs ? "release/labs" : "release");
const icons = resolve(labs ? "assets/labs" : "assets");
// Never wrap a stale Labs build in the stable identity, or the reverse.
if (
  !readFileSync("apps/server/dist/client/index.html", "utf8").includes(
    `<title>${product.name}</title>`,
  )
) {
  throw Error("Client and package identities differ. Rebuild the selected app.");
}
// Both loaders select native binaries by the host's platform and architecture.
// Filter at the source so foreign binaries never enter staging, signing or compression.
function copy(from, to, name) {
  const targets = new Map();
  let duplicate;
  if (labs && name === "onnxruntime-node") {
    const root = join(from, "bin", "napi-v6");
    const platform = join(root, process.platform);
    const target = join(platform, process.arch);
    if (!existsSync(join(target, "onnxruntime_binding.node"))) throw Error("Missing ONNX binding");
    targets.set(root, process.platform);
    targets.set(platform, process.arch);
    if (!windows) {
      // The binding loads libonnxruntime.1.dylib. Keep it and omit its identical versioned copy.
      const library = join(target, "libonnxruntime.1.dylib");
      const versioned = join(target, `libonnxruntime.${manifest(from).version}.dylib`);
      if (
        existsSync(versioned) &&
        realpathSync(library) === library &&
        readFileSync(library).equals(readFileSync(versioned))
      ) {
        duplicate = versioned;
      }
    }
  } else if (labs && name === "node-pty") {
    targets.set(join(from, "prebuilds"), `${process.platform}-${process.arch}`);
  }
  cpSync(from, to, {
    recursive: true,
    verbatimSymlinks: true,
    filter(path) {
      if (basename(path) === "node_modules" || path.endsWith(".map") || path === duplicate)
        return false;
      const target = targets.get(dirname(path));
      return target === undefined || basename(path) === target;
    },
  });
}
const seen = new Map();
// Resolve the exact installed versions from the lockfile, including native optional packages.
function add(name, from, parent, optional = false) {
  let dir = realpathSync(from);
  while (!existsSync(join(dir, "node_modules", name, "package.json"))) {
    if (dir === dirname(dir)) {
      if (optional) return;
      throw Error("Missing dependency " + name);
    }
    dir = dirname(dir);
  }
  const source = realpathSync(join(dir, "node_modules", name));
  const top = join(modules, name);
  const dest = seen.has(top) && seen.get(top) !== source ? join(parent, "node_modules", name) : top;
  if (seen.get(dest) === source) return;
  seen.set(dest, source);
  copy(source, dest, name);
  const pkg = manifest(source);
  for (const dep of Object.keys({ ...pkg.dependencies, ...pkg.optionalDependencies })) {
    add(dep, source, dest, Boolean(pkg.optionalDependencies?.[dep]));
  }
}
try {
  const sparkle = windows ? null : unpackSparkle(join(stage, "sparkle"));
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
    copy(path, join(app, path));
  }
  if (labs) {
    const client = join(app, "apps/server/dist/client");
    copy(join(icons, "icon.png"), join(client, "apple-touch-icon.png"));
    const indexPath = join(client, "index.html");
    const html = readFileSync(indexPath, "utf8")
      .replace(
        /<link[^>]+href="\/favicon\.ico"[^>]*>/,
        '<link rel="icon" href="/apple-touch-icon.png" />',
      )
      .replaceAll("Vertex Code", product.name);
    writeFileSync(indexPath, html);
    const manifestPath = join(client, "manifest.webmanifest");
    const webManifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    writeFileSync(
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
    { from: join(icons, "icon.png"), to: "icon.png" },
    { from: join(runtime, "LICENSE"), to: "LICENSE.electron" },
    { from: join(runtime, "LICENSES.chromium.html"), to: "LICENSES.chromium.html" },
    {
      from: resolve("native/resource-monitor/target/release/t3-resource-monitor" + suffix),
      to: "resource-monitor/t3-resource-monitor" + suffix,
    },
  ];
  if (sparkle) {
    resources.push({ from: join(sparkle, "LICENSE"), to: "LICENSE.Sparkle" });
    const speech = resolve("native/apple-speech/build/arm64/t3-apple-speech");
    if (existsSync(speech)) resources.push({ from: speech, to: "apple-speech/t3-apple-speech" });
  }
  writeFileSync(
    join(app, "package.json"),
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
          icon: join(icons, "icon.png"),
          executableName: product.name,
          artifactName: product.slug + "-" + version + "-win-x64.exe",
        },
        nsis: {
          ...(labsWindows && {
            include: resolve("scripts/vertex-labs-installer.nsh"),
            // The signed Labs feed ships the full installer and never uses a block map.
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
          icon: join(icons, "icon.icns"),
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
    execFileSync(
      process.execPath,
      [
        resolve("apps/desktop/node_modules/electron-builder/cli.js"),
        "--projectDir",
        app,
        ...args,
        "--publish",
        "never",
      ],
      { stdio: "inherit", env: { ...process.env, CSC_IDENTITY_AUTO_DISCOVERY: "false" } },
    );
  if (labsWindows) {
    buildApp("--win", "--x64", "--dir");
    // NSIS copies the executable before resources/app/node_modules. A shortcut can
    // otherwise start the backend in the middle of an update, even with /S.
    const unpacked = join(output, "win-unpacked");
    verifyWindowsRuntime(join(unpacked, "resources/app"));
    const exe = join(unpacked, product.name + ".exe");
    renameSync(exe, exe + ".pending");
    try {
      buildApp("--win", "nsis", "--x64", "--prepackaged", unpacked);
    } finally {
      renameSync(exe + ".pending", exe);
    }
  } else if (windows) buildApp("--win", "nsis", "--x64");
  else buildApp("--mac", "--arm64", "--dir");
  if (sparkle) {
    const bundle = join(output, "mac-arm64", product.name + ".app");
    execFileSync("/usr/bin/codesign", ["--force", "--deep", "--sign", "-", bundle], {
      stdio: "inherit",
    });
    // Keep the upstream signatures on Sparkle and its nested installer services.
    const frameworks = join(bundle, "Contents/Frameworks");
    const bridge = join(frameworks, "VertexUpdater.dylib");
    execFileSync("ditto", [
      join(sparkle, "Sparkle.framework"),
      join(frameworks, "Sparkle.framework"),
    ]);
    execFileSync("xcrun", [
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
    execFileSync("/usr/bin/codesign", ["--force", "--sign", "-", bridge]);
    execFileSync("/usr/bin/codesign", ["--force", "--sign", "-", bundle]);
    execFileSync("/usr/bin/codesign", ["--verify", "--deep", "--strict", bundle], {
      stdio: "inherit",
    });
    console.log(bundle);
  }
} finally {
  rmSync(stage, { recursive: true, force: true });
}
