import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { closeSync, openSync, readSync, statSync } from "node:fs";
import { mkdir, readdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { app, dialog } from "electron";
import { vertex } from "@t3tools/shared/vertexProduct";
import {
  newerBuild,
  repository,
  verifyWindowsFeed,
  windowsRelease,
} from "@t3tools/shared/vertexUpdates";

const channel = vertex.stage === "Labs" ? "labs" : "stable";
const feed =
  "https://raw.githubusercontent.com/" + repository + "/updates/" + channel + "-win-x64.json";
type Release = ReturnType<typeof verifyWindowsFeed>;

async function response(url: string, signal: AbortSignal, asset = false) {
  const options = { redirect: "manual" as const, signal };
  let result = await fetch(url, options);
  if (asset && [301, 302, 303, 307, 308].includes(result.status)) {
    const location = new URL(result.headers.get("location") ?? "");
    await result.body?.cancel();
    if (
      location.origin !== "https://release-assets.githubusercontent.com" ||
      location.username ||
      location.password
    )
      throw Error("Unexpected release redirect");
    result = await fetch(location, options);
  }
  if (!asset && result.status === 404) return null; // Before the first Windows release.
  if (result.status !== 200 || !result.body) throw Error("Update service unavailable");
  return result.body;
}

async function latest() {
  const body = await response(feed, AbortSignal.timeout(30_000));
  if (!body) return null;
  let data = Buffer.alloc(0);
  for await (const chunk of body) {
    if (data.length + chunk.length > 8192) throw Error("Oversized update feed");
    data = Buffer.concat([data, chunk]);
  }
  return verifyWindowsFeed(data.toString("utf8"), channel);
}

async function download(release: Release, file: string) {
  const body = await response(release.url, AbortSignal.timeout(15 * 60_000), true);
  if (!body) throw Error("Missing installer");
  const hash = createHash("sha256");
  let length = 0;
  async function* checked() {
    for await (const chunk of body!) {
      length += chunk.length;
      if (length > release.size) throw Error("Oversized installer");
      hash.update(chunk);
      yield chunk;
    }
  }
  await writeFile(file, checked(), { flag: "wx" });
  if (length !== release.size || hash.digest("hex") !== release.sha256) {
    throw Error("Installer integrity check failed");
  }
}

// Electron's quit event is synchronous. Recheck the on-disk bytes at handoff,
// including when several hours have passed since the original download.
function installOnQuit(file: string, release: Release) {
  if (statSync(file).size !== release.size) return;
  const fd = openSync(file, "r");
  try {
    const hash = createHash("sha256");
    const buffer = Buffer.alloc(1024 * 1024);
    let length = 0;
    while (length < release.size) {
      const n = readSync(fd, buffer);
      if (!n) return;
      length += n;
      hash.update(buffer.subarray(0, n));
    }
    if (length !== release.size || hash.digest("hex") !== release.sha256) return;
    const child = spawn(file, ["/S", "--updated"], {
      detached: true,
      windowsHide: true,
      stdio: "ignore",
    });
    child.on("error", () => {}).unref();
  } finally {
    closeSync(fd);
  }
}

export async function startWindowsUpdater() {
  if (!app.isPackaged || process.platform !== "win32" || process.arch !== "x64")
    throw Error("Unsupported Windows build");
  const current = windowsRelease(channel, app.getVersion());
  const dir = join(app.getPath("userData"), "vertex-updates");
  await mkdir(dir, { recursive: true });
  for (const name of await readdir(dir)) {
    if (/^setup-[0-9a-f-]{36}\.exe$/.test(name)) await unlink(join(dir, name)).catch(() => {});
  }
  let queued: { release: Release; file: string } | undefined;
  let pending: Promise<string> | undefined;
  async function check() {
    const release = await latest();
    if (release && newerBuild(release.build, queued?.release.build ?? current.build)) {
      const file = join(dir, "setup-" + randomUUID() + ".exe");
      try {
        await download(release, file);
        if (queued) await unlink(queued.file).catch(() => {});
        queued = { release, file };
      } catch (error) {
        await unlink(file).catch(() => {});
        throw error;
      }
    }
    return queued
      ? vertex.name + " " + queued.release.version + " will install when you quit."
      : "No newer Windows release is available.";
  }
  function run(manual = false) {
    pending ??= check()
      .catch(() => "Could not verify or download an update. Try again later.")
      .finally(() => {
        pending = undefined;
      });
    if (manual)
      void pending.then((message) => dialog.showMessageBox({ title: vertex.name, message }));
  }
  const startup = setTimeout(run, 30_000);
  const hourly = setInterval(run, 3600_000);
  app.once("quit", (_event, code) => {
    clearTimeout(startup);
    clearInterval(hourly);
    if (queued && code === 0) {
      try {
        installOnQuit(queued.file, queued.release);
      } catch {
        /* Retry on next launch. */
      }
    }
  });
  return () => run(true);
}
