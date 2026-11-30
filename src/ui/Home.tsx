import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../store/workspace'
import { loadProjects, forgetProject, summarize, snapshotShapes, type MiniShape } from '../lib/projects'
import { makeGreeting, loadFirstName, type Greeting } from '../lib/greeting'
import { IconFolder, IconPlus, IconClose, IconSearch, IconMark, IconAgent, IconTerminal } from './icons'

// Home screen: every project you've worked in, each with a minimap of its
// canvas. Shown on launch and from the logo in the top bar. It sits over the
// canvas (which stays mounted, so live terminals keep running underneath).

type Card = {
  key: string
  dir?: string
  tabId?: string
  name: string
  lastOpened: number
  shapes: MiniShape[]
  agents: number
  terminals: number
  widgets: number
  live: boolean
}

const HOME_RE = /^(\/Users\/[^/]+|\/home\/[^/]+|[A-Za-z]:\\Users\\[^\\]+)/
const prettyPath = (p: string) => p.replace(HOME_RE, '~')

function ago(ts: number): string {
  const s = Math.max(0, (Date.now() - ts) / 1000)
  if (s < 60) return 'just now'
  const m = s / 60
  if (m < 60) return `${Math.floor(m)}m ago`
  const h = m / 60
  if (h < 24) return `${Math.floor(h)}h ago`
  const d = h / 24
  if (d < 7) return `${Math.floor(d)}d ago`
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export function Home() {
  const open = useStore((s) => s.homeOpen)
  if (!open) return null
  return <HomeScreen />
}

function HomeScreen() {
  const tabs = useStore((s) => s.tabs)
  const setHomeOpen = useStore((s) => s.setHomeOpen)
  const openProject = useStore((s) => s.openProject)
  const newTab = useStore((s) => s.newTab)
  const switchTab = useStore((s) => s.switchTab)
  const [q, setQ] = useState('')
  const [rev, setRev] = useState(0) // bump after forgetting a project
  const [greeting, setGreeting] = useState<Greeting | null>(null)

  useEffect(() => {
    let live = true
    loadFirstName().then((name) => live && setGreeting(makeGreeting(name)))
    return () => {
      live = false
    }
  }, [])

  // Esc returns to the canvas
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (q) return setQ('')
      e.stopPropagation()
      setHomeOpen(false)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [q, setHomeOpen])

  const cards = useMemo<Card[]>(() => {
    const saved = loadProjects()
    const savedByDir = new Map(saved.map((p) => [p.dir, p]))
    const out: Card[] = []
    const seen = new Set<string>()
    // open tabs first-class: their minimaps are live
    for (const t of tabs) {
      if (t.elements.some((e) => e.type === 'widget' && e.kind === 'claude')) continue
      const s = summarize(t)
      if (s) {
        if (seen.has(s.dir)) continue
        seen.add(s.dir)
        out.push({
          key: s.dir,
          tabId: t.id,
          ...s,
          lastOpened: savedByDir.get(s.dir)?.lastOpened ?? t.createdAt,
          live: true,
        })
      } else if (t.elements.length) {
        // an unsaved, folderless canvas with work on it
        let agents = 0
        let terminals = 0
        let widgets = 0
        for (const e of t.elements)
          if (e.type === 'widget') {
            widgets++
            if (e.kind === 'agent') agents++
            else if (e.kind === 'terminal') terminals++
          }
        out.push({
          key: t.id,
          tabId: t.id,
          name: t.name,
          lastOpened: t.createdAt,
          shapes: snapshotShapes(t.elements),
          agents,
          terminals,
          widgets,
          live: true,
        })
      }
    }
    for (const p of saved) if (!seen.has(p.dir)) out.push({ key: p.dir, ...p, live: false })
    return out.sort((a, b) => b.lastOpened - a.lastOpened)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabs, rev])

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase()
    if (!needle) return cards
    return cards.filter(
      (c) => c.name.toLowerCase().includes(needle) || c.dir?.toLowerCase().includes(needle),
    )
  }, [cards, q])

  const openCard = (c: Card) => {
    if (c.tabId) {
      switchTab(c.tabId)
      setHomeOpen(false)
    } else if (c.dir) void openProject(c.dir)
  }

  const liveCount = cards.filter((c) => c.live).length

  return (
    <div className="home">
      <div className="home__inner">
        <header className="home__head fade-up">
          <div>
            <div className="home__eyebrow">
              <span className="home__mark">
                <IconMark />
              </span>
              ccanvas
            </div>
            <h1 className="home__title">{greeting?.title ?? ' '}</h1>
            <p className="home__sub">
              {cards.length
                ? `${cards.length} project${cards.length === 1 ? '' : 's'}${liveCount ? ` · ${liveCount} open` : ''}. Pick up where you left off.`
                : 'Open a project folder to get started.'}
            </p>
          </div>
          <div className="home__actions">
            <button className="home__btn home__btn--primary" onClick={() => void newTab()}>
              <IconFolder />
              Open folder
            </button>
            <button className="home__btn" onClick={() => setHomeOpen(false)} title="Back to canvas (Esc)">
              Canvas <span className="kbd">esc</span>
            </button>
          </div>
        </header>

        {cards.length > 6 && (
          <label className="home__search fade-up">
            <IconSearch />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Filter projects"
              spellCheck={false}
            />
          </label>
        )}

        {cards.length === 0 ? (
          <button className="home__empty fade-up" onClick={() => void newTab()}>
            <span className="home__empty-icon">
              <IconPlus />
            </span>
            <span className="home__empty-title">No projects yet</span>
            <span className="home__empty-sub">Choose a folder — its canvas will live there as a .ccnvs file.</span>
          </button>
        ) : (
          <div className="home__grid">
            {shown.map((c, i) => (
              <div
                key={c.key}
                className={`pcard${c.live ? ' pcard--live' : ''}`}
                style={{ animationDelay: `${Math.min(i, 12) * 28}ms` }}
              >
                <button className="pcard__hit" onClick={() => openCard(c)} title={c.dir ?? c.name}>
                  <div className="pcard__map">
                    <ProjectMap shapes={c.shapes} />
                    {c.live && <span className="pcard__badge">open</span>}
                  </div>
                  <div className="pcard__body">
                    <div className="pcard__name">{c.name}</div>
                    <div className="pcard__path">{c.dir ? prettyPath(c.dir) : 'not saved to a folder'}</div>
                    <div className="pcard__meta">
                      <span>{c.live && c.tabId ? 'in a tab' : ago(c.lastOpened)}</span>
                      {c.agents > 0 && (
                        <span className="pcard__stat" title="Claude agents">
                          <IconAgent size={11} />
                          {c.agents}
                        </span>
                      )}
                      {c.terminals > 0 && (
                        <span className="pcard__stat" title="Terminals">
                          <IconTerminal size={11} />
                          {c.terminals}
                        </span>
                      )}
                      {c.widgets === 0 && <span className="pcard__dim">empty canvas</span>}
                    </div>
                  </div>
                </button>
                {!c.live && c.dir && (
                  <button
                    className="pcard__forget"
                    title="Remove from home (the folder is untouched)"
                    onClick={() => {
                      forgetProject(c.dir!)
                      setRev((r) => r + 1)
                    }}
                  >
                    <IconClose />
                  </button>
                )}
              </div>
            ))}
            {!q && (
              <button className="pcard pcard--new" onClick={() => void newTab()}>
                <span className="pcard__new-icon">
                  <IconPlus />
                </span>
                <span>New project</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

// The canvas in miniature: widgets as little windows with a title strip,
// frames as dashed outlines, drawings/text as faint marks.
function ProjectMap({ shapes }: { shapes: MiniShape[] }) {
  if (!shapes.length)
    return (
      <div className="pcard__blank">
        <IconMark />
      </div>
    )
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const s of shapes) {
    minX = Math.min(minX, s.x)
    minY = Math.min(minY, s.y)
    maxX = Math.max(maxX, s.x + s.w)
    maxY = Math.max(maxY, s.y + s.h)
  }
  const w = Math.max(maxX - minX, 400)
  const h = Math.max(maxY - minY, 250)
  const pad = Math.max(w, h) * 0.08
  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2
  const vb = [cx - w / 2 - pad, cy - h / 2 - pad, w + pad * 2, h + pad * 2]
  const unit = Math.max(vb[2], vb[3]) / 200 // ≈1px at card size
  const order = [...shapes].sort((a, b) => rank(a) - rank(b))
  return (
    <svg className="pcard__svg" viewBox={vb.join(' ')} preserveAspectRatio="xMidYMid meet">
      {order.map((s, i) => {
        const r = Math.min(unit * 3, s.w / 6, s.h / 6)
        if (s.kind === 'frame')
          return (
            <rect
              key={i}
              x={s.x}
              y={s.y}
              width={s.w}
              height={s.h}
              rx={r}
              fill="none"
              stroke="var(--ink-ghost)"
              strokeWidth={unit}
              strokeDasharray={`${unit * 3} ${unit * 2}`}
            />
          )
        if (s.kind === 'mark')
          return (
            <rect key={i} x={s.x} y={s.y} width={s.w} height={s.h} rx={r} fill="var(--ink-faint)" opacity={0.28} />
          )
        const bar = Math.min(s.h * 0.22, Math.max(28, unit * 5))
        // depth: a dark slab under each pane so the tilted map reads as 3D
        const depth = unit * 5
        // blanked-out "text" lines filling the pane body
        const lh = Math.max(unit * 2.4, 6)
        const gap = lh * 1.9
        const inset = Math.min(s.w * 0.08, unit * 5)
        const lines: number[] = []
        for (let y = s.y + bar + inset; y + lh < s.y + s.h - inset && lines.length < 9; y += gap)
          lines.push(y)
        return (
          <g key={i}>
            <rect
              x={s.x + depth * 0.4}
              y={s.y + depth}
              width={s.w}
              height={s.h}
              rx={r}
              fill="#000"
              opacity={0.45}
            />
            <rect x={s.x} y={s.y} width={s.w} height={s.h} rx={r} fill="var(--panel-hi)" />
            <rect
              x={s.x}
              y={s.y}
              width={s.w}
              height={s.h}
              rx={r}
              fill={s.color}
              fillOpacity={0.1}
              stroke={s.color}
              strokeOpacity={0.75}
              strokeWidth={unit}
            />
            <path
              d={`M${s.x} ${s.y + bar}V${s.y + r}q0 ${-r} ${r} ${-r}H${s.x + s.w - r}q${r} 0 ${r} ${r}V${s.y + bar}z`}
              fill={s.color}
              opacity={0.9}
            />
            {lines.map((y, j) => (
              <rect
                key={j}
                x={s.x + inset}
                y={y}
                width={(s.w - inset * 2) * LINE_W[(i * 3 + j) % LINE_W.length]}
                height={lh}
                rx={lh / 2}
                fill={j === 0 ? s.color : 'var(--ink-faint)'}
                opacity={j === 0 ? 0.55 : 0.28}
              />
            ))}
          </g>
        )
      })}
    </svg>
  )
}

// widths of the placeholder lines, cycled so panes don't look identical
const LINE_W = [0.62, 0.88, 0.74, 0.5, 0.92, 0.68, 0.8, 0.42]

const rank = (s: MiniShape) => (s.kind === 'frame' ? 0 : s.kind === 'mark' ? 1 : 2)
