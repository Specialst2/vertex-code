import * as NodePath from "node:path";

// Only host processes invoke the bridge. Never search a project directory or
// forward the caller's entire environment to Studio.
export function studioBinary(root: string, platform: NodeJS.Platform) {
  if (platform !== "darwin" && platform !== "win32") return undefined;
  return NodePath.join(
    root,
    "src-tauri/target/release",
    platform === "win32" ? "vertex-studio.exe" : "vertex-studio",
  );
}

export function studioEnvironment(platform: NodeJS.Platform, env: NodeJS.ProcessEnv) {
  if (platform !== "win32") return { HOME: env.HOME, PATH: "/usr/bin:/bin", TMPDIR: env.TMPDIR };
  const { SystemRoot, USERPROFILE, LOCALAPPDATA, APPDATA, TEMP, TMP } = env;
  if (!SystemRoot) throw Error("Windows system directory unavailable");
  const system = NodePath.join(SystemRoot, "System32");
  return {
    SystemRoot,
    USERPROFILE,
    LOCALAPPDATA,
    APPDATA,
    TEMP,
    TMP,
    COMSPEC: NodePath.join(system, "cmd.exe"),
    PATH: system + ";" + SystemRoot,
    PATHEXT: ".COM;.EXE;.BAT;.CMD",
  };
}
