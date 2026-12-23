# Working on Vertex Code

Vertex Code is an original Apache-2.0 desktop workspace by Spec Builds. Keep the foundation small. Discuss new integrations and major UI work separately. Keep the conversation central and the optional Roblox Studio panel collapsible. Do not copy another product’s implementation. Rojo, Blender, automated asset generation and multi-agent orchestration remain out of scope.

## Code boundaries

- Use React and TypeScript in `src/`. Keep the RPC protocol, process, native folder picker and SQLite access in `src-tauri/src/`.
- Keep app commands narrow. Do not expose general shell, filesystem or RPC access to the webview. Treat conversation text and tool output as untrusted data.
- Consult the [App Server documentation](https://developers.openai.com/codex/app-server/) and [upstream protocol](https://github.com/openai/codex/tree/main/codex-rs/app-server-protocol) before changing wire behavior. Compare against `codex app-server generate-ts --out <temporary-directory>` for the CLI under test. Keep generated bindings out of source control unless the project adopts them explicitly.
- Use Codex-managed ChatGPT sign-in. Never read authentication files, collect tokens, log protocol frames or add fallback API keys. Keep sandbox policy explicit and approval decisions bound to a single outstanding request.
- Keep project paths, prompt excerpts, local databases, logs, signing material and account details out of commits, screenshots and examples.
- Keep npm and Cargo lockfiles in sync. Preserve upstream notices. When adding runtime dependencies, check `scripts/notices.mjs` and the packaged resources.

## Studio boundaries

- Follow the [official Studio MCP guide](https://create.roblox.com/docs/studio/mcp). Keep engine transports and adapters in `src-tauri/src/engines/`. Offer only operations supported by the live catalog. Never add a generic tool runner to the renderer.
- Treat Studio and filesystem permissions separately. Default Studio sharing to Read Only. Gate data-driven edits on the exact target, turn and explicit access level. Recheck identity, mode and expected values before writing. Never give the agent a raw evaluator. Keep playtests separately approved. Only offer restoration with a verified snapshot and matching live state. Preserve Studio prompts and account restrictions. Never publish games or upload assets without explicit authorization.
- Never include user places, remote IDs, script contents, logs or private integrations in fixtures or commits. Use an explicitly authorized disposable place for the optional [live checks](README.md#optional-studio-checks). Confirm Edit mode afterward. Keep the local design skill and its references outside this repository.

## Checks

Run from the repository root with Cargo on PATH.

```sh
npm ci
npm run check
npm run build
cargo fmt --manifest-path src-tauri/Cargo.toml --check
cargo clippy --manifest-path src-tauri/Cargo.toml --locked --all-targets -- -D warnings
```

For changes to the Codex bridge, run `npm run smoke` when use of the local ChatGPT account is authorized. It consumes real quota. Keep live tests opt-in, avoid logging account data and report skipped or unverified behavior. For UI changes, use `npm run dev` and inspect the actual desktop window. State which operating systems were tested. CI runs without a ChatGPT account.
