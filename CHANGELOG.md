# Changelog

Installers for every version are on the
[releases page](https://github.com/DevoidSloth/ccanvas/releases).

## 2.3

- **Home screen.** ccanvas opens on a screen of every project you've worked
  in, each with a tilted minimap of its canvas. Click one to open it; the logo
  in the top bar brings the screen back.
- **Layers.** Several planes on one canvas, all in the same folder, for
  keeping different work apart. `L` opens an overview of the stack, `⌥1–9`
  and `⌥↑`/`⌥↓` switch layers, and right-click moves widgets between them.
  Widgets on hidden layers keep running. By [Ryan Cheng](https://github.com/rzcheng).
- **Focus mode.** `F` or `⌘⇧↵` makes a widget fill the window. `⌘\` splits it
  into up to four resizable panes, and a strip along the top switches between
  your terminals. Based on Ryan Cheng's design.
- **Now playing.** A Spotify and Apple Music player widget with artwork, seek,
  shuffle, repeat and volume, on macOS and Windows. By Ryan Cheng.

## 2.2

- **Updates itself.** The desktop app checks for new releases on launch and
  every few hours, downloads them in the background, and offers *Restart to
  update* when one is ready. It never restarts on its own, since that would
  end running terminals.

## 2.1

- **Codex agents.** Settings → Agents picks which CLI new agents launch:
  Claude Code or OpenAI's Codex. Each agent remembers its CLI, so existing
  agents and older canvases keep opening Claude.
- **Canvases live in their folder.** A canvas bound to a folder autosaves to
  `<folder>/<name>.ccnvs` as you work. Choosing that folder again reopens it,
  or switches to the tab that already has it open.
- **Links open on the canvas.** Double-click a link in a terminal or agent to
  open it in a web widget beside it; ⌘/Ctrl-click opens it in your browser.

## 2.0

- **Fast with many agents.** Scrolling, typing, switching tabs and clicking
  stay responsive with lots of tabs and agents open. Each agent's transcript is
  read a little at a time as it grows instead of in full every few seconds,
  and file reads, `git` and the usage scan no longer hold up the window.
- **Emacs keeps its keys.** When emacs runs in the focused terminal, shortcuts
  like `⌃X ⌃F` go to emacs instead of ccanvas.
- **A more accurate waiting dot.** An agent shows as waiting only when Claude
  is actually asking you something, such as a permission prompt or a choice
  menu, not when a reply merely ends with a question.

## 1.x

- **Settings and colour palettes.** A Settings panel (the gear in the top bar,
  or `⌘,` on macOS) with six palettes (Claude, Ember, Moss, Slate, Plum and
  Mono) and the keys that open the tab finder.
- **Tab finder.** `⌃X ⌃F` opens a bar at the bottom of the window to jump to
  any tab by name, with Tab completion. Vim keys (`:`, `gt`, `gT`) or a
  shortcut of your own can be switched on in Settings.
- **Tabs you can arrange.** Drag tabs to reorder them. A crowded strip
  squeezes its tabs before it scrolls and keeps the active one in view.
- **A just-finished dot.** An agent's dot turns purple for two minutes after it
  finishes a turn, in its title bar, the roster and its zoomed-out card.
- **Path autocomplete in the editor.** The editor's file box lists matching
  files and folders as you type.
- **VS Code, embedded.** `⌘⇧V` opens the real VS Code (`code serve-web`) as a
  widget scoped to the canvas folder.
- **Drag and drop into agents**, **your own terminal theme** on macOS, the
  **memory panel**, **terminal jump numbers** on held ⌘, and **agent titles
  that follow `/rename`**.
- The vector-drawing tools and GitHub-issue widgets were removed from the
  toolbar, leaving agents, shells and the files between them.
