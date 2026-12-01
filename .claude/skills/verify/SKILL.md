---
name: verify
description: Run every check ccanvas's CI runs (TypeScript build, cargo fmt, clippy, Rust tests) and report the results. Use before committing, before saying a change is done, or when asked to check the build.
---

# Verify

Run the same checks CI runs, plus the Rust tests, and report each one.

1. **Frontend:** `npm run build` from the repo root. It runs `tsc` (strict,
   with `noUnusedLocals` / `noUnusedParameters`) and then `vite build`. The
   chunk-size warning from Vite is expected; any `error TS…` is not.
2. **Rust**, in `src-tauri/`:
   - `cargo fmt --all --check`. If it fails, run `cargo fmt` and say which
     files it changed.
   - `cargo clippy --all-targets`. Report any warning that comes from code
     changed in this branch.
   - `cargo test`.
3. **Windows-only Rust:** if the diff touches `#[cfg(windows)]` code, try
   `cargo check --target x86_64-pc-windows-msvc`. If the target isn't
   installed or the check can't run, say that the Windows code is unchecked.

Report one line per check: passed, or failed with the first real error. Don't
summarise a failure as "minor". Finish by saying what these checks do not
cover: none of them launch the app, so a feature that compiles may still not
work.
