import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { mkdtempSync, rmSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vite-plus/test";
import { keys, windowsMessage } from "@t3tools/shared/vertexUpdates";
import { startWindowsUpdater } from "./WindowsUpdater.ts";
import type { VertexUpdateEvent } from "./VertexUpdater.ts";

const host = vi.hoisted(() => ({
  getPath: vi.fn(),
  once: vi.fn(),
  quit: vi.fn(),
  show: vi.fn(),
  spawn: vi.fn(),
}));
vi.mock("electron", () => ({
  app: {
    isPackaged: true,
    getVersion: () => "2.0.0",
    getPath: host.getPath,
    once: host.once,
    quit: host.quit,
  },
  dialog: { showMessageBox: host.show },
}));
vi.mock("node:child_process", () => ({ spawn: host.spawn }));

// Exercise the download and quit boundary on Windows without running any installer.
for (const scenario of [
  "good",
  "damaged",
  "replaced",
  "redirect",
  "rollback",
  "restart",
  "missing",
  "changed-at-quit",
  "abnormal-quit",
]) {
  it.skipIf(process.platform !== "win32")(
    "verifies before handing off on quit · " + scenario,
    async () => {
      const dir = mkdtempSync(join(tmpdir(), "vertex-update-"));
      const original = keys.stable;
      const pair = generateKeyPairSync("ed25519");
      const sample = Buffer.from("test setup");
      const sha = createHash("sha256").update(sample).digest("hex");
      const message = windowsMessage(
        "stable",
        scenario === "rollback" ? "1.9.9" : "2.0.1",
        sample.length,
        sha,
      );
      const signature = sign(null, Buffer.from(message), pair.privateKey).toString("base64");
      const fetcher = vi
        .fn()
        .mockResolvedValueOnce(Response.json({ message, signature }))
        .mockResolvedValueOnce(
          Response.redirect(
            scenario === "redirect"
              ? "https://example.org/setup"
              : "https://release-assets.githubusercontent.com/asset",
          ),
        )
        .mockResolvedValueOnce(new Response(scenario === "damaged" ? "bad! setup" : sample));
      try {
        vi.clearAllMocks();
        host.getPath.mockReturnValue(dir);
        host.spawn.mockReturnValue({ on: () => ({ unref: () => {} }) });
        keys.stable = pair.publicKey.export({ format: "jwk" }).x!;
        vi.stubGlobal("fetch", fetcher);
        const interactive = ["restart", "missing", "changed-at-quit", "abnormal-quit"].includes(
          scenario,
        );
        const ready = Promise.withResolvers<void>();
        const notify = vi.fn((event: VertexUpdateEvent) => {
          if (event.status === "downloaded" || event.status === "error") ready.resolve();
        });
        const updater = await startWindowsUpdater(interactive ? notify : undefined);
        if (interactive) {
          updater.check("web-ui");
          updater.check("web-ui");
          await ready.promise;
          expect(notify).toHaveBeenLastCalledWith({
            status: "downloaded",
            version: "2.0.1",
          });
          expect(notify).toHaveBeenCalledWith({
            status: "downloading",
            version: "2.0.1",
            percent: 0,
          });
          expect(fetcher).toHaveBeenCalledTimes(3);
          expect(host.show).not.toHaveBeenCalled();
          updater.check("web-ui");
          expect(host.show).toHaveBeenCalledWith(
            expect.objectContaining({ message: "Vertex Code 2.0.1 will install when you quit." }),
          );
          expect(fetcher).toHaveBeenCalledTimes(3);
        } else {
          updater.check("menu");
          await vi.waitFor(() => expect(host.show).toHaveBeenCalledTimes(1));
          expect(updater.prepareRestart).toBeUndefined();
        }
        expect(host.spawn).not.toHaveBeenCalled();
        const cache = join(dir, "vertex-updates");
        const files = readdirSync(cache);
        if (scenario === "replaced") writeFileSync(join(cache, files[0]!), "bad! setup");
        if (interactive) {
          expect(updater.prepareRestart!("2.0.2")).toBeNull();
          if (scenario === "missing") {
            rmSync(join(cache, files[0]!));
            expect(() => updater.prepareRestart!("2.0.1")).toThrow();
            expect(host.quit).not.toHaveBeenCalled();
          } else {
            const restart = updater.prepareRestart!("2.0.1");
            expect(updater.prepareRestart!("2.0.1")).toBeNull();
            restart!();
            expect(host.quit).toHaveBeenCalledOnce();
            expect(host.spawn).not.toHaveBeenCalled();
            if (scenario === "changed-at-quit") writeFileSync(join(cache, files[0]!), "bad! setup");
          }
        }
        host.once.mock.calls[0]![1]({}, scenario === "abnormal-quit" ? 1 : 0);
        if (scenario === "good" || scenario === "restart") {
          expect(host.spawn).toHaveBeenCalledOnce();
          expect(host.spawn).toHaveBeenCalledWith(
            join(cache, files[0]!),
            scenario === "restart" ? ["/S", "--updated", "--force-run"] : ["/S", "--updated"],
            expect.objectContaining({ windowsHide: true }),
          );
        } else {
          expect(host.spawn).not.toHaveBeenCalled();
        }
        if (scenario === "redirect") expect(fetcher).toHaveBeenCalledTimes(2);
        if (scenario === "rollback") expect(fetcher).toHaveBeenCalledTimes(1);
      } finally {
        keys.stable = original;
        vi.unstubAllGlobals();
        rmSync(dir, { recursive: true, force: true });
      }
    },
  );
}
