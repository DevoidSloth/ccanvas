# AGENTS.md

Instructions for AI coding agents working on ccanvas (Claude Code, Codex,
Cursor, Copilot, Gemini and others). Humans should start with
[CONTRIBUTING.md](CONTRIBUTING.md); this file is the same rules, written for
an agent that has to get them right without asking.

ccanvas is an infinite canvas of live terminals, Claude agents and editors. It
ships as a **Tauri 2 desktop app** (Rust + a webview) and also runs as a
**web app** with an optional Node backend. One React + TypeScript frontend
serves both.

## Commands

| Task | Command |
| --- | --- |
| Install | `npm install` |
| Desktop app, dev | `npm run app` |
| Web app, dev | `npm run dev` (plus `npm run server` for real shells) |
| Type-check + build the frontend | `npm run build` |
| Type-check only (fast) | `npx tsc --noEmit -p .` |
| Rust format | `cd src-tauri && cargo fmt` |
| Rust lint | `cd src-tauri && cargo clippy --all-targets` |
| Rust tests | `cd src-tauri && cargo test` |

There is no JavaScript test runner. CI runs exactly two jobs, and both must
pass: `npm run build`, and `cargo fmt --all --check` + `cargo clippy
--all-targets` in `src-tauri/`.

## Before you say you're done

1. `npx tsc --noEmit -p .` is clean. The config is strict, with
   `noUnusedLocals` and `noUnusedParameters`: delete what you stop using.
2. If you touched Rust: `cargo fmt`, then `cargo clippy --all-targets` with no
   new warnings, then `cargo test`. **Run `cargo fmt` before every commit
   that touches Rust**; CI fails on formatting alone.
3. If you touched Windows-only Rust (`#[cfg(windows)]`), it does not compile on
   a Mac. Check it with `rustup target add x86_64-pc-windows-msvc` and
   `cargo check --target x86_64-pc-windows-msvc` where possible, and say so
   when you couldn't.
4. Say what you verified and how. A typecheck is not a run: if you didn't
   launch the app and use the feature, say that plainly.

## Project map

| Path | What lives there |
| --- | --- |
| `src/store/workspace.ts` | The single Zustand store. Tabs, elements, camera, history, layers, focus |
| `src/canvas/` | Pointer and zoom state machine, the SVG vector layer, inline text |
| `src/widgets/` | `WidgetFrame` (chrome: drag, resize, title bar) and one `*Body.tsx` per widget kind |
| `src/ui/` | Top bar, toolbar, command palette, panels, home screen, layers overview, focus strip |
| `src/lib/` | Everything that isn't a component: backend bridge, terminals, persistence, geometry, layers, focus |
| `src/styles/` | `global.css` (tokens and most styles), plus per-feature sheets |
| `src-tauri/src/` | Rust: one module per concern (`pty.rs`, `files.rs`, `media.rs`, `nowplaying.rs`, …), commands registered in `lib.rs` |
| `server/pty-server.mjs` | The optional web-mode backend |
| `update-server/` | The Vercel function that serves desktop updates |

## How the code is built (rules that keep it working)

### State

- **One store.** Canvas state lives in `useStore` (`src/store/workspace.ts`).
  Change it through store actions, not by mutating objects you read from it.
  Edit the active tab with `patchActive(...)`.
- **Undo.** Call `beginHistory()` before any change the user should be able to
  undo (moving, deleting, restyling). Don't call it for camera moves or
  selection.
- **Dirty and autosave.** Set `dirty: true` on a tab you changed; folder-bound
  tabs autosave to `<folder>/<name>.ccnvs` from that flag.
- **Read the active layer, not the whole tab.** Anything the user can see,
  click, select, snap to or jump to uses `activeLayerElements(ws)` from
  `src/lib/layers.ts`. `ws.elements` is every layer, including hidden ones.
- **Session-only state** (focus mode, the home screen, the layers overview,
  Now playing) never goes into `.ccnvs` files or undo history.

### Saved files (`.ccnvs`)

- The format is `version: 1` and must stay readable by older builds. Add
  fields as **optional**, and write them only when they're used: a canvas with
  one layer saves exactly as it did before layers existed.
- Never rename or repurpose an existing field. Load paths go through
  `fromFile` / `normalizeLayers`, so repair bad input there instead of
  throwing.

### Widgets

Adding a widget kind touches all of these; the compiler catches most of them
because each is a `Record<WidgetKind, …>`:

1. `WidgetKind` and `WIDGET_ACCENT` in `src/lib/types.ts`
2. `WIDGET_SIZE` and `WIDGET_TITLE` in `src/store/workspace.ts`
3. `KIND_ICON` in `src/widgets/widgetIcons.tsx` (the only copy)
4. Its body in `WidgetFrame.tsx`, and in the `isLive` list there if it takes
   clicks directly
5. `SPAWNABLE` in `src/ui/CommandPalette.tsx` if people should create it

Terminal and agent widgets own real PTYs. **Never remount them** on purpose:
widgets on hidden tabs and layers stay mounted and are hidden with
`visibility`, so their shells keep running. This is also why `main.tsx` has
no `<React.StrictMode>`; don't add it.

### Desktop and web

- Every native capability goes through `src/lib/backend.ts`: a Tauri command
  when `isTauri()`, else the HTTP backend, else a graceful no-op. A feature
  must work in the desktop app and degrade cleanly in the browser.
- A new Rust command is a `#[tauri::command]` in its module, registered in
  `generate_handler![…]` in `src-tauri/src/lib.rs`.
- Platform-specific code is gated (`#[cfg(windows)]`, `#[cfg(target_os =
  "macos")]`) with a stub for the other platforms, so every target builds.
- The npm `@tauri-apps/plugin-*` packages and their Rust crates must stay on
  the same major.minor version. A mismatch breaks the release build.

### Keyboard

- On macOS, **Ctrl belongs to the terminal** (`⌃C`, `⌃X`, `⌃A`…). Canvas
  shortcuts use ⌘ on macOS and Ctrl elsewhere.
- Shortcuts that must work while typing in a terminal listen in the **capture
  phase** (`addEventListener('keydown', fn, true)`) and stop propagation.
- Bare-key shortcuts (`L`, `F`, `\`) must not fire while the user is typing in
  an input, a contenteditable or a terminal, and a terminal running emacs keeps
  its keys (`inEmacs`).

### Styling

- Use the tokens in `:root` in `src/styles/global.css` (`--bg`, `--panel`,
  `--ink`, `--accent`, `--led-*`, …). Don't hard-code colours in components:
  the six palettes (`data-palette`) restyle the app by overriding these tokens.
- Respect `prefers-reduced-motion` for any animation you add.
- Plain CSS with BEM-ish class names (`.widget__bar`, `.pcard--live`). No
  CSS-in-JS and no new styling libraries.

### Security and privacy

- The local backends can read files and run commands. Don't widen what they
  accept (hosts, origins, paths, commands) without saying so explicitly.
- Never log or persist what a user is doing in other apps (track names,
  window contents, transcripts) beyond what the feature needs in memory.
- Scripts that talk to other apps (AppleScript in `nowplaying.ts`) must check
  the app is already running first, so they never launch it.
- Never commit secrets. Signing keys live in GitHub Actions secrets; `.env*`
  is git-ignored.

## Code style

- **Write for the next reader.** Each non-trivial file opens with a comment
  saying what it is and how it fits in. Comments explain *why* (a constraint,
  a platform quirk, an ordering that matters), not what the next line does.
- **Match what's around you** before reaching for a new pattern, library or
  abstraction. Prefer extending an existing module over adding a parallel one.
- **Small, named pieces.** Pure helpers (geometry, layer rules) live in
  `src/lib/` without React or the store, so they're easy to reason about.
- **No dead code.** Don't leave commented-out blocks, unused exports, or
  "removed" placeholder comments. Delete it; git remembers.
- **No silent catch-alls.** `catch {}` is fine only where failure is expected
  and harmless (storage quota, a cancelled dialog); say so in a comment.
- **Types over casts.** Avoid `any` and `as` unless a browser or Tauri API
  forces it, and keep those at the boundary.
- **TypeScript:** 2-space indent, single quotes, no semicolons, trailing
  commas. **Rust:** whatever `cargo fmt` produces.

## Git and releases

- **Commits:** an imperative subject under about 70 characters ("Add focus
  mode", not "Added…"), then a body that explains why. One logical change per
  commit.
- **Do not add AI attribution.** No `Co-Authored-By: Claude …` or similar AI
  co-author trailers, and no "Generated with …" lines, in commits, PRs or
  files. The maintainer removed these from the history on purpose. Credit
  human contributors with their own `Co-authored-by:` trailer when you
  include their work.
- **Never commit** `ccanvas.ccnvs` (the maintainer's own canvas autosave),
  `dist/`, `src-tauri/target/`, or `.claude/settings.local.json`.
- **Branches:** work on a topic branch, not `main`, unless told otherwise.
  Never force-push, rewrite history or move tags without explicit permission.
- **Releases** are tag-driven: pushing `vX.Y.Z` builds and publishes every
  platform, and installed apps **update themselves** to it. A release
  reaches every user, so it needs the maintainer's go-ahead. The steps are in
  `.claude/skills/release/SKILL.md`.

## Docs

- `README.md` covers the current release only. Older release notes go in
  `CHANGELOG.md`.
- New user-facing features get a line in the README's feature table and, if
  they have one, their shortcut in the Keyboard table.
- Write plainly: say what something does for the user, in sentence case,
  without marketing words.
