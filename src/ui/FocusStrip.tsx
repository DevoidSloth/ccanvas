import { useRef } from 'react'
import { useStore, selectActive, MAX_FOCUS_PANES } from '../store/workspace'
import { useDisplayStatus } from '../lib/agents'
import { orderedTerminals } from '../lib/view'
import {
  FOCUS_STRIP_H,
  PANE_GAP,
  dragDivider,
  focusBox,
  paneBoxes,
  splitNext,
  splitCandidates,
  useViewportSize,
} from '../lib/focus'
import type { WidgetElement } from '../lib/types'
import { IconBack, IconSplit } from './icons'

// The bar along the top of focus mode: back to the canvas, a "jack" for every
// terminal and agent (numbered like ⌘1–9, with live status; click swaps it in,
// ⇧-click puts it beside), and the split button (⌘\). Also the draggable
// dividers between panes when focus is split.

export function FocusStrip() {
  const focus = useStore((s) => s.focus)
  // re-render when widgets come, go or are renamed
  useStore(selectActive)
  const vp = useViewportSize(!!focus)
  if (!focus) return null

  const st = useStore.getState()
  const terms = orderedTerminals()
  const canSplit = focus.panes.length < MAX_FOCUS_PANES && splitCandidates().length > 0
  const box = focusBox(vp.vw, vp.vh)
  const boxes = paneBoxes(box, focus.sizes)

  return (
    <>
      <div className="focus-strip" style={{ height: FOCUS_STRIP_H }}>
        <button className="focus-strip__back" onClick={() => st.exitFocus()} title="Back to the canvas (esc)">
          <IconBack />
          Canvas
          <span className="kbd">esc</span>
        </button>
        <span className="focus-strip__sep" />
        <div className="focus-strip__jacks">
          {terms.map((t, i) => (
            <Jack key={t.id} el={t} n={i < 9 ? i + 1 : null} />
          ))}
        </div>
        <span className="focus-strip__spacer" />
        {focus.panes.length > 1 && (
          <span className="focus-strip__count">
            {focus.panes.length} panes
          </span>
        )}
        <button
          className="focus-strip__btn"
          disabled={!canSplit}
          onClick={() => splitNext()}
          title={canSplit ? 'Split: put the next widget beside this one (⌘\\)' : `Up to ${MAX_FOCUS_PANES} panes`}
        >
          <IconSplit />
          Split
        </button>
      </div>
      {boxes.slice(0, -1).map((b, i) => (
        <Divider key={i} i={i} x={b.x + b.w} y={b.y} h={b.h} boxW={box.w} />
      ))}
    </>
  )
}

function Jack({ el, n }: { el: WidgetElement; n: number | null }) {
  const status = useDisplayStatus(el.id) ?? 'off'
  const inFocus = useStore((s) => s.focus?.panes.includes(el.id) ?? false)
  const current = useStore((s) => s.focus?.id === el.id)
  return (
    <button
      className={`focus-jack focus-jack--${status}${inFocus ? ' is-in' : ''}${current ? ' is-current' : ''}`}
      title={`${el.title}${n ? ` (⌘${n})` : ''}\nClick to focus · ⇧-click to put beside`}
      onClick={(e) => {
        const st = useStore.getState()
        if (e.shiftKey) st.splitFocus(el.id)
        else st.swapFocus(el.id)
      }}
    >
      {n != null && <span className="focus-jack__n">{n}</span>}
      <span className="focus-jack__dot" />
      <span className="focus-jack__name">{el.title}</span>
    </button>
  )
}

function Divider({ i, x, y, h, boxW }: { i: number; x: number; y: number; h: number; boxW: number }) {
  const drag = useRef<{ x: number; sizes: number[] } | null>(null)
  return (
    <div
      className="focus-divider"
      style={{ left: x, top: y, width: PANE_GAP, height: h }}
      onPointerDown={(e) => {
        const f = useStore.getState().focus
        if (!f || e.button !== 0) return
        e.preventDefault()
        e.stopPropagation()
        ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
        drag.current = { x: e.clientX, sizes: f.sizes }
        document.body.classList.add('is-col-resizing')
      }}
      onPointerMove={(e) => {
        const d = drag.current
        if (!d) return
        useStore.getState().setFocusSizes(dragDivider(d.sizes, i, e.clientX - d.x, boxW))
      }}
      onPointerUp={() => {
        drag.current = null
        document.body.classList.remove('is-col-resizing')
      }}
      onPointerCancel={() => {
        drag.current = null
        document.body.classList.remove('is-col-resizing')
      }}
      onDoubleClick={() => {
        const f = useStore.getState().focus
        if (f) useStore.getState().setFocusSizes(f.sizes.map(() => 1 / f.sizes.length))
      }}
      title="Drag to resize · double-click to even out"
    />
  )
}
