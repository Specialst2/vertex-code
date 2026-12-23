import * as Context from "effect/Context";

// Sparkle takes its feed and verification key only from the host bundle's Info.plist.
type StartUpdater = (path: string) => Promise<() => void>;

async function start(path: string) {
  if (process.platform === "win32") {
    const { startWindowsUpdater } = await import("./WindowsUpdater.ts");
    return startWindowsUpdater();
  }
  const koffi = await import("koffi");
  const updater = koffi.load(path);
  const check = updater.func("void VertexCheckUpdates(void)");
  if (!updater.func("bool VertexStartUpdates(void)")()) throw Error("Sparkle startup failed");
  return () => {
    check();
  };
}

// Only the upstream updater test harness supplies null to exercise the Electron driver.
export const VertexUpdater = Context.Reference<StartUpdater | null>(
  "@t3tools/desktop/updates/VertexUpdater",
  { defaultValue: () => start },
);
