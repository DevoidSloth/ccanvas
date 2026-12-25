import type { CanvasElement, Workspace } from './types'
import { WIDGET_ACCENT } from './types'
import { elementBounds } from './geometry'

// A small registry of project folders the user has worked in, so the home
// screen can list them (with a minimap) even after their tab was closed.
// Lives in localStorage; each entry keeps a compact snapshot of the canvas
// layout (just coloured rectangles) rather than the full elements.

const KEY = 'ccanvas:projects:v1'
const MAX = 40
const MAX_SHAPES = 160

/** One rectangle on a project's minimap, in world coordinates. */
export type MiniShape = {
  x: number
  y: number
  w: number
  h: number
  color: string
  /** widgets draw as filled panes; drawings/frames as outlines */
  kind: 'widget' | 'frame' | 'mark'
}

export type ProjectEntry = {
  dir: string
  name: string
  lastOpened: number
  shapes: MiniShape[]
  agents: number
  terminals: number
  widgets: number
}

export function snapshotShapes(elements: CanvasElement[]): MiniShape[] {
  const out: MiniShape[] = []
  for (const el of elements) {
    const b = elementBounds(el)
    if (!Number.isFinite(b.x) || !Number.isFinite(b.y)) continue
    const kind: MiniShape['kind'] =
      el.type === 'widget' ? 'widget' : el.type === 'frame' ? 'frame' : 'mark'
    const color =
      el.type === 'widget'
        ? (el.color ?? WIDGET_ACCENT[el.kind] ?? '#8f8c83')
        : el.type === 'image'
          ? '#6cc3d1'
          : '#8f8c83'
    out.push({ x: b.x, y: b.y, w: b.w, h: b.h, color, kind })
  }
  // keep the biggest pieces when a canvas is very busy
  if (out.length > MAX_SHAPES) out.sort((a, b) => b.w * b.h - a.w * a.h).length = MAX_SHAPES
  return out
}

export function summarize(ws: Workspace): Omit<ProjectEntry, 'lastOpened'> | null {
  if (!ws.dir) return null
  let agents = 0
  let terminals = 0
  let widgets = 0
  for (const e of ws.elements) {
    if (e.type !== 'widget') continue
    widgets++
    if (e.kind === 'agent') agents++
    else if (e.kind === 'terminal') terminals++
  }
  return { dir: ws.dir, name: ws.name, shapes: snapshotShapes(ws.elements), agents, terminals, widgets }
}

export function loadProjects(): ProjectEntry[] {
  try {
    const raw = localStorage.getItem(KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? (parsed as ProjectEntry[]) : []
  } catch {
    return []
  }
}

function store(list: ProjectEntry[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)))
  } catch {
    /* quota / private mode: ignore */
  }
}

/**
 * Record the current state of folder-bound tabs. `touch` lists dirs whose
 * lastOpened should move to now (the tab the user is looking at).
 */
export function recordProjects(tabs: Workspace[], touch: string[] = []) {
  const list = loadProjects()
  const byDir = new Map(list.map((p) => [p.dir, p]))
  const now = Date.now()
  for (const t of tabs) {
    const s = summarize(t)
    if (!s) continue
    const prev = byDir.get(s.dir)
    byDir.set(s.dir, {
      ...s,
      lastOpened: touch.includes(s.dir) ? now : (prev?.lastOpened ?? now),
    })
  }
  store([...byDir.values()].sort((a, b) => b.lastOpened - a.lastOpened))
}

export function forgetProject(dir: string) {
  store(loadProjects().filter((p) => p.dir !== dir))
}
