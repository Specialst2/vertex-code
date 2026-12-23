// Host-only smoke test. Require both an explicit invocation and the test
// environment so a protocol URL or inherited variable alone cannot trigger it.
export const checkingStartup =
  process.env.VERTEX_STARTUP_CHECK === "1" && process.argv.includes("--vertex-startup-check");
