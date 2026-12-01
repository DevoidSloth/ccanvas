# Copilot instructions

Follow [AGENTS.md](../AGENTS.md) at the repository root: it holds the
commands, the checks CI runs, the architecture rules and the code style for
ccanvas.

The short version: run `npx tsc --noEmit -p .` (and `cargo fmt` + `cargo clippy
--all-targets` in `src-tauri/` for Rust) before calling anything done; read
`activeLayerElements(ws)`, not `ws.elements`, for anything the user can see;
keep `.ccnvs` changes backwards-compatible; never add AI co-author trailers.
