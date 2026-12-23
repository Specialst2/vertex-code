import * as Context from "effect/Context";

export type VertexUpdateEvent =
  | { status: "checking" | "up-to-date" | "error" }
  | { status: "downloading"; version: string; percent: number }
  | { status: "downloaded"; version: string };

export interface NativeUpdater {
  check: (source: "menu" | "web-ui") => void;
  /** Reserve the exact verified installer before starting a normal desktop shutdown. */
  prepareRestart?: (version: string) => (() => void) | null;
}

export type StartUpdater = (
  path: string,
  notify?: (event: VertexUpdateEvent) => void,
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
  if (!updater.func("bool VertexStartUpdates(void)")()) throw Error("Sparkle startup failed");
  return { check: () => check() };
};

// Only the upstream updater test harness supplies null to exercise the Electron driver.
export const VertexUpdater = Context.Reference<StartUpdater | null>(
  "@t3tools/desktop/updates/VertexUpdater",
  { defaultValue: () => start },
);
