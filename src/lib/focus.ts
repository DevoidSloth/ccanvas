// Focus mode geometry and helpers. The store keeps which widgets are focused
// (FocusState); WidgetFrame lays each focused widget over its pane box, and
// FocusStrip draws the bar on top and the dividers between panes.
//
// A focused widget stays where it is in the DOM (so a terminal keeps its
// session and only reflows) and is laid out at its pane's size with
// `scale(1 / zoom)`, which cancels the canvas zoom: it reads at 100%.

import { useEffect, useState } from 'react'
import { useStore, selectActive, MAX_FOCUS_PANES } from '../store/workspace'
import type { Camera, WidgetElement } from './types'
import { orderedTerminals, viewport } from './view'
import { activeLayerElements } from './layers'

export type Box = { x: number; y: number; w: number; h: number }

/** Height of the strip along the top of focus mode. */
export const FOCUS_STRIP_H = 40
/** Gap between panes (the divider sits in it). */
export const PANE_GAP = 10
/** Narrowest a pane may be dragged to, in px. */
export const MIN_PANE_W = 240
const MARGIN = 12

/** The area focused widgets fill, in canvas-local screen px. */
export function focusBox(vw: number, vh: number): Box {
  return {
    x: MARGIN,
    y: FOCUS_STRIP_H + 6,
    w: Math.max(200, vw - MARGIN * 2),
    h: Math.max(150, vh - FOCUS_STRIP_H - 6 - MARGIN),
  }
}

/** Each pane's box: the focus box cut into columns by `sizes`. */
export function paneBoxes(box: Box, sizes: number[]): Box[] {
  const n = sizes.length
  if (n <= 1) return [box]
  const free = box.w - PANE_GAP * (n - 1)
  const out: Box[] = []
  let x = box.x
  sizes.forEach((s, i) => {
    // the last pane takes what's left, so rounding never leaves a sliver
    const w = i === n - 1 ? box.x + box.w - x : free * s
    out.push({ x, y: box.y, w, h: box.h })
    x += w + PANE_GAP
  })
  return out
}

/** Drag the divider after pane `i` by `dx` px: the panes either side trade
 *  width, neither going under MIN_PANE_W. */
export function dragDivider(sizes: number[], i: number, dx: number, boxW: number): number[] {
  if (i < 0 || i >= sizes.length - 1) return sizes
  const free = boxW - PANE_GAP * (sizes.length - 1)
  if (free <= 0) return sizes
  const pair = sizes[i] + sizes[i + 1]
  const min = Math.min(MIN_PANE_W / free, pair / 2)
  const a = Math.min(pair - min, Math.max(min, sizes[i] + dx / free))
  const out = sizes.slice()
  out[i] = a
  out[i + 1] = pair - a
  return out
}

/** Where a focused widget sits in world coordinates so that, scaled by
 *  1 / zoom inside the camera transform, it covers `b` on screen. */
export function worldStyle(b: Box, cam: Camera): React.CSSProperties {
  return {
    left: (b.x - cam.x) / cam.zoom,
    top: (b.y - cam.y) / cam.zoom,
    width: b.w,
    height: b.h,
    transform: `scale(${1 / cam.zoom})`,
    transformOrigin: '0 0',
  }
}

/** The canvas area's size, re-rendering when the window resizes. */
export function useViewportSize(on = true) {
  const [size, setSize] = useState(viewport)
  useEffect(() => {
    if (!on) return
    const update = () =>
      setSize((s) => {
        const n = viewport()
        return n.vw === s.vw && n.vh === s.vh ? s : n
      })
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [on])
  return size
}

/** The widget focus mode would act on: the one you're in, else the selection. */
function currentWidget(): WidgetElement | null {
  const st = useStore.getState()
  const els = selectActive(st).elements
  const focusedDom = (document.activeElement as HTMLElement | null)
    ?.closest?.('[data-widget-id]')
    ?.getAttribute('data-widget-id')
  const ids = [focusedDom, st.activeWidgetId, st.selection.length === 1 ? st.selection[0] : null]
  for (const id of ids) {
    const el = id && els.find((e) => e.id === id)
    if (el && el.type === 'widget') return el
  }
  return null
}

/** ⌘⇧↵ / F: focus the current widget, or leave focus. */
export function toggleFocus(): boolean {
  const st = useStore.getState()
  if (st.focus) {
    st.exitFocus()
    return true
  }
  const el = currentWidget() ?? orderedTerminals()[0]
  if (!el) return false
  st.enterFocus(el.id)
  return true
}

/** Widgets that could go beside the focused ones: terminals and agents first
 *  (in ⌘1–9 order), then everything else. */
export function splitCandidates(): WidgetElement[] {
  const st = useStore.getState()
  const inFocus = new Set(st.focus?.panes ?? [])
  const terms = orderedTerminals()
  const termIds = new Set(terms.map((t) => t.id))
  const rest = activeLayerElements(selectActive(st)).filter(
    (e): e is WidgetElement => e.type === 'widget' && !termIds.has(e.id) && e.kind !== 'claude',
  )
  return [...terms, ...rest].filter((w) => !inFocus.has(w.id))
}

/** ⌘\: put the next widget beside the focused one. */
export function splitNext(): boolean {
  const st = useStore.getState()
  if (!st.focus || st.focus.panes.length >= MAX_FOCUS_PANES) return false
  const next = splitCandidates()[0]
  if (!next) return false
  st.splitFocus(next.id)
  return true
}
