---
name: release
description: Cut a new ccanvas release (bump the version everywhere, update README and CHANGELOG, tag it so CI builds and publishes installers). Use only when the maintainer asks for a release.
disable-model-invocation: true
---

# Release

Pushing a `vX.Y.Z` tag builds macOS, Windows and Linux installers and
publishes them, and **every installed desktop app then updates itself to that
version**. Confirm the version number with the maintainer before tagging.

## 1. Pick the version

- Patch (`2.3.1`) for fixes only, minor (`2.4.0`) for features, major for
  changes that break saved canvases or workflows.
- Release from `main`, with the work already merged and CI green on it.

## 2. Bump it in every place

All five must match, or the build or the updater misbehaves:

- `package.json` → `"version"`
- `package-lock.json` → run `npm install --package-lock-only`
- `src-tauri/Cargo.toml` → `version`
- `src-tauri/Cargo.lock` → run `cargo check` in `src-tauri/`
- `src-tauri/tauri.conf.json` → `"version"`

Also check that each npm `@tauri-apps/plugin-*` package and its Rust crate
share a major.minor version (`cargo update -p <crate>` if not). A mismatch
fails the release build.

## 3. Release notes

- `README.md`: replace the "What's new in X.Y" section with this release's
  highlights, a few short bullets. The README carries no other version
  numbers.
- `CHANGELOG.md`: add a `## X.Y` section at the top with the same items in
  more detail. Credit outside contributors by name.

## 4. Check, commit, tag

1. Run the `verify` skill. Don't tag with a failing check.
2. Commit as `Release X.Y.Z` with a short body listing the highlights. No AI
   co-author trailers.
3. Push `main`, then tag and push the tag:
   `git tag -a vX.Y.Z -m "ccanvas X.Y.Z"` and `git push origin vX.Y.Z`.
4. Watch the "Release" workflow (`gh run list`, `gh run watch <id>`). It
   should end with installers, `.sig` files and `latest.json` attached to the
   release. If a platform fails, report it; don't re-tag without asking.
