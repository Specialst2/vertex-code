import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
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

// Keep the installer mocked, including on Windows. Exercise the same checks on other hosts.
it.each([
  "good",
  "damaged",
  "replaced",
  "redirect",
  "rollback",
  "restart",
  "missing",
  "changed-at-quit",
  "abnormal-quit",
])("verifies before handing off on quit · %s", async (scenario) => {
  const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "vertex-update-"));
  const original = keys.stable;
  const pair = NodeCrypto.generateKeyPairSync("ed25519");
  const sample = Buffer.from("test setup");
  const sha = NodeCrypto.createHash("sha256").update(sample).digest("hex");
  const message = windowsMessage(
    "stable",
    scenario === "rollback" ? "1.9.9" : "2.0.1",
    sample.length,
    sha,
  );
  const signature = NodeCrypto.sign(null, Buffer.from(message), pair.privateKey).toString("base64");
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
    if (process.platform !== "win32" || process.arch !== "x64") {
      vi.stubGlobal(
        "process",
        Object.create(process, {
          platform: { value: "win32" },
          arch: { value: "x64" },
        }),
      );
    }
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
    const cache = NodePath.join(dir, "vertex-updates");
    const files = NodeFS.readdirSync(cache);
    if (scenario === "replaced")
      NodeFS.writeFileSync(NodePath.join(cache, files[0]!), "bad! setup");
    if (interactive) {
      expect(updater.prepareRestart!("2.0.2")).toBeNull();
      if (scenario === "missing") {
        NodeFS.rmSync(NodePath.join(cache, files[0]!));
        expect(() => updater.prepareRestart!("2.0.1")).toThrow();
        expect(host.quit).not.toHaveBeenCalled();
      } else {
        const restart = updater.prepareRestart!("2.0.1");
        expect(updater.prepareRestart!("2.0.1")).toBeNull();
        restart!();
        expect(host.quit).toHaveBeenCalledOnce();
        expect(host.spawn).not.toHaveBeenCalled();
        if (scenario === "changed-at-quit")
          NodeFS.writeFileSync(NodePath.join(cache, files[0]!), "bad! setup");
      }
    }
    host.once.mock.calls[0]![1]({}, scenario === "abnormal-quit" ? 1 : 0);
    if (scenario === "good" || scenario === "restart") {
      expect(host.spawn).toHaveBeenCalledOnce();
      expect(host.spawn).toHaveBeenCalledWith(
        NodePath.join(cache, files[0]!),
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
    NodeFS.rmSync(dir, { recursive: true, force: true });
  }
});
