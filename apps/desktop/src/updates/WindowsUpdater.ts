import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import { app, dialog } from "electron";
import { vertex } from "@t3tools/shared/vertexProduct";
import {
  newerBuild,
  repository,
  verifyWindowsFeed,
  windowsRelease,
} from "@t3tools/shared/vertexUpdates";
import type { NativeUpdater, VertexUpdateEvent } from "./VertexUpdater.ts";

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

async function download(release: Release, file: string, progress: (percent: number) => void) {
  const body = await response(release.url, AbortSignal.timeout(15 * 60_000), true);
  if (!body) throw Error("Missing installer");
  const hash = NodeCrypto.createHash("sha256");
  let length = 0;
  let percent = 0;
  async function* checked(stream: NonNullable<typeof body>) {
    for await (const chunk of stream) {
      length += chunk.length;
      if (length > release.size) throw Error("Oversized installer");
      hash.update(chunk);
      const next = Math.min(99, Math.floor((100 * length) / release.size));
      if (next > percent) {
        percent = next;
        progress(percent);
      }
      yield chunk;
    }
  }
  await NodeFSP.writeFile(file, checked(body), { flag: "wx" });
  if (length !== release.size || hash.digest("hex") !== release.sha256) {
    throw Error("Installer integrity check failed");
  }
}

// Electron's quit event is synchronous. Recheck the on-disk bytes at handoff,
// including when several hours have passed since the original download.
function withVerifiedInstaller(file: string, release: Release, use: () => void) {
  if (NodeFS.statSync(file).size !== release.size) throw Error("Unexpected installer size");
  const fd = NodeFS.openSync(file, "r");
  try {
    const hash = NodeCrypto.createHash("sha256");
    const buffer = Buffer.alloc(1024 * 1024);
    let length = 0;
    while (length < release.size) {
      const n = NodeFS.readSync(fd, buffer);
      if (!n) throw Error("Incomplete installer");
      length += n;
      hash.update(buffer.subarray(0, n));
    }
    if (length !== release.size || hash.digest("hex") !== release.sha256) {
      throw Error("Installer integrity check failed");
    }
    use();
  } finally {
    NodeFS.closeSync(fd);
  }
}

export async function startWindowsUpdater(
  notify?: (event: VertexUpdateEvent) => void,
): Promise<NativeUpdater> {
  if (!app.isPackaged || process.platform !== "win32" || process.arch !== "x64")
    throw Error("Unsupported Windows build");
  const current = windowsRelease(channel, app.getVersion());
  const dir = NodePath.join(app.getPath("userData"), "vertex-updates");
  await NodeFSP.mkdir(dir, { recursive: true });
  for (const name of await NodeFSP.readdir(dir)) {
    if (/^setup-[0-9a-f-]{36}\.exe$/.test(name))
      await NodeFSP.unlink(NodePath.join(dir, name)).catch(() => {});
  }
  let queued: { release: Release; file: string } | undefined;
  let pending: Promise<string> | undefined;
  let restarting = false;
  async function check() {
    notify?.({ status: "checking" });
    const release = await latest();
    if (release && newerBuild(release.build, queued?.release.build ?? current.build)) {
      const file = NodePath.join(dir, "setup-" + NodeCrypto.randomUUID() + ".exe");
      try {
        const progress = (percent: number) =>
          notify?.({ status: "downloading", version: release.version, percent });
        progress(0);
        await download(release, file, progress);
        if (queued) await NodeFSP.unlink(queued.file).catch(() => {});
        queued = { release, file };
      } catch (error) {
        await NodeFSP.unlink(file).catch(() => {});
        throw error;
      }
    }
  }
  function readyMessage(version: string) {
    return (
      vertex.name +
      " " +
      version +
      (notify && channel === "labs"
        ? " is ready. Select Restart to update in the sidebar or quit to install."
        : " will install when you quit.")
    );
  }
  function finishCheck(failed: boolean) {
    // A listener may immediately request the visible build, even in this same turn.
    pending = undefined;
    notify?.(
      queued
        ? { status: "downloaded", version: queued.release.version }
        : { status: failed ? "error" : "up-to-date" },
    );
    if (failed) return "Could not verify or download an update. Try again later.";
    if (!queued) return "No newer Windows release is available.";
    return readyMessage(queued.release.version);
  }
  function run(manual = false) {
    if (restarting) return;
    pending ??= check().then(
      () => finishCheck(false),
      () => finishCheck(true),
    );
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
        const { file, release } = queued;
        withVerifiedInstaller(file, release, () => {
          // NSIS honors --force-run even with runAfterFinish disabled. A plain quit stays closed.
          const args = restarting ? ["/S", "--updated", "--force-run"] : ["/S", "--updated"];
          const child = NodeChildProcess.spawn(file, args, {
            detached: true,
            windowsHide: true,
            stdio: "ignore",
          });
          child.on("error", () => {}).unref();
        });
      } catch {
        /* Retry on next launch. */
      }
    }
  });
  const checkManually: NativeUpdater["check"] = (source) => {
    // Stable installs on quit. Explain the queued build without fetching it again.
    if (source === "web-ui" && channel === "stable" && queued) {
      void dialog.showMessageBox({
        title: vertex.name,
        message: readyMessage(queued.release.version),
      });
      return;
    }
    run(!notify || source === "menu");
  };
  if (!notify) return { check: checkManually };
  return {
    check: checkManually,
    prepareRestart(version) {
      if (restarting || pending || !queued || queued.release.version !== version) return null;
      // A cleaner or antivirus may have removed the download. Keep the app open if so.
      try {
        withVerifiedInstaller(queued.file, queued.release, () => {
          restarting = true;
        });
      } catch (error) {
        void NodeFSP.unlink(queued.file).catch(() => {});
        queued = undefined;
        throw error;
      }
      return () => app.quit();
    },
  };
}
