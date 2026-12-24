import * as Context from "effect/Context";

export type VertexUpdateEvent =
  | { status: "checking" | "up-to-date" | "error" }
  | { status: "available"; version: string }
  | { status: "downloading"; version: string; percent: number | null }
  | { status: "downloaded"; version: string };

export interface NativeUpdater {
  check: (source: "menu" | "web-ui") => void;
  /** Reserve the exact verified installer before starting a normal desktop shutdown. */
  prepareRestart?: (version: string) => (() => void) | null;
}

export type StartUpdater = (
  path: string,
  notify: (event: VertexUpdateEvent) => void,
) => Promise<NativeUpdater>;

// Sparkle takes its feed and verification key only from the host bundle's Info.plist.
const start: StartUpdater = async (path, notify) => {
  if (process.platform === "win32") {
    const { startWindowsUpdater } = await import("./WindowsUpdater.ts");
    return startWindowsUpdater(notify);
  }
  const koffi = await import("koffi");
  const updater = koffi.load(path);
  const check = updater.func("void VertexCheckUpdates(void)");
  const listener = koffi.pointer(koffi.proto("void", ["str", "str"]));
  const startUpdates = updater.func("VertexStartUpdates", "bool", [listener]);
  // The process-wide Sparkle controller calls this after startUpdates returns.
  const callback = koffi.register((status: string, version: string | null) => {
    if (status === "up-to-date" || status === "error") notify({ status });
    else if (status === "available" && version) notify({ status, version });
    else if (status === "downloading" && version) notify({ status, version, percent: null });
  }, listener);
  if (!startUpdates(callback)) {
    koffi.unregister(callback);
    throw Error("Sparkle startup failed");
  }
  return { check: () => check() };
};

// Only the upstream updater test harness supplies null to exercise the Electron driver.
export const VertexUpdater = Context.Reference<StartUpdater | null>(
  "@t3tools/desktop/updates/VertexUpdater",
  { defaultValue: () => start },
);
