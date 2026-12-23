# Working on Vertex Code V2

Vertex Code is an unofficial desktop fork by Spec Builds. Preserve the upstream MIT attribution in LICENSE.upstream and NOTICE, follow TRADEMARK.md and use Vertex branding. Original Vertex contributions are Apache-2.0. Keep conversations central. Discuss new integrations and major UI changes separately. Rojo, Blender, automatic asset generation and new multi-agent orchestration work are out of scope. Keep local design skills outside the repository.

## Boundaries

- Use the upstream React and TypeScript workspace in apps/web, Electron host in apps/desktop, server in apps/server and shared packages in packages. Keep the native Studio helper in src-tauri/src/engines. The Tauri V1 app lives on legacy/v1 and vertex-v1-0.7.0.
- Treat all conversation, model, file, place and tool data as untrusted. Keep renderer IPC narrow. Never add general shell, filesystem, RPC or Studio tool access to the webview. Keep app-server and storage operations on the host.
- Read the [App Server docs](https://developers.openai.com/codex/app-server/) and [upstream protocol](https://github.com/openai/codex/tree/main/codex-rs/app-server-protocol) before changing wire behavior. Compare against `codex app-server generate-ts --out <temporary-directory>` for the CLI under test. Do not check in locally generated bindings.
- Use Codex-managed ChatGPT sign-in. Never read authentication files, collect tokens, log protocol frames or add fallback keys. Keep sandbox policy explicit and approvals single-use. Preserve Studio and account restrictions.
- Follow [Roblox's guide](https://create.roblox.com/docs/studio/mcp). Check the live catalog. Request read-only access per turn and exact place. Check mode, identity and expected values again before writing. Require separate explicit approval for each edit, screenshot and playtest. Never expose raw evaluation to the model. Only restore from verified snapshots with matching live state. Never publish games or upload assets without explicit authorization.
- Exclude user paths, prompts, places, IDs, private integrations, script contents, logs, databases, signing material and account details from examples, screenshots, fixtures and commits. Preserve notices, check scripts/notices.mjs and scripts/vertex-package.mjs for dependency changes, and keep pnpm and Cargo locks in sync.

## Working between Windows and Mac

- Use one checkout per machine. Check `git status -sb` and `git fetch origin --prune` first. Switch to the shared feature branch and use `git pull --ff-only` on a clean tree. Commit and push that branch before switching computers. Preserve local changes. Avoid force pushes. During migration use `windows-migration` from `labs`. Keep it separate until approved for integration.
- Use the Node and pnpm versions in package.json. On x64 Windows dot-source `. ./scripts/windows-env.ps1` in PowerShell to load the checkout-local versions. Use stable Rust MSVC with Visual Studio C++ Build Tools and the Windows SDK. On Apple Silicon use Rust and Xcode. Run `pnpm install --frozen-lockfile` locally after dependency changes. Never sync node_modules, targets, release directories, profiles, authentication or databases.
- Keep the product mapping in packages/shared/src/vertexProduct.ts aligned across the renderer, backend and Electron. Stable uses the black icon, vertex-code-v2 profile and .vertex-code home. Labs uses the purple icon, vertex-labs profile and .vertex-labs home. Respect each channel's home override and keep them distinct. Studio helpers run only from the host's build tree with a restricted environment.
- Run `npm run desktop:build` for Code or `npm run desktop:labs` for Labs, one at a time. Both use the current checkout. Local Labs uses build 0.1. Local packaging never allocates a published number. Use the hidden check in README on Windows. Skip interactive inspection whenever desktop control is prohibited.
- Only a push to `labs` or a manual stable dispatch on `main` can publish. A merge to main alone does not release. Both jobs use the same workflow run number for Labs or the same manual X.Y.Z for stable. Keep the workflow filename and its numbering intact. Never dispatch for testing. Test release logic offline with disposable keys.
- Keep signing in protected publish jobs, with no dependency installation or execution of downloaded artifacts there. Keep Sparkle on Mac and signed x64 NSIS metadata on Windows. Publish each Labs feed independently. Keep stable feeds together. Never edit the feeds manually, reuse the other channel's keys, enable unsigned fallback or direct either app to upstream releases.

## Checks

Run from the repository root with Cargo on PATH.

```sh
pnpm install --frozen-lockfile
npm run check
node --test scripts/vertex-windows.test.mjs
npm --prefix apps/desktop test -- src/updates/ src/app/DesktopEnvironment.test.ts src/app/DesktopUserData.test.ts
npm --prefix apps/server test -- src/orchestration-v2/Adapters/VertexStudio.test.ts
npm run build
cargo fmt --manifest-path src-tauri/Cargo.toml --check
cargo clippy --manifest-path src-tauri/Cargo.toml --locked --all-targets -- -D warnings
```

For UI changes use `npm run dev` and inspect the desktop window when authorized. Live Codex checks use real quota and require authorization. Only test Studio on an explicitly authorized disposable place. Confirm Edit mode afterward. Report operating systems tested and skipped checks.
