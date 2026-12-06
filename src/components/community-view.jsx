import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle, ArrowUpRight, Boxes, CodeXml, FileText, FolderOpen, Gamepad2, Hand,
  Layers3, Maximize, Minus, Network, Palette, Plus, Search, Sigma, Sparkles, Workflow,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { sourceLabels } from '@/components/skill-row'
import { layoutSkillGraph } from '@/lib/skill-graph-layout'
import './skill-graph.css'

const communityIcons = {
  Frontend: CodeXml,
  Engineering: Workflow,
  'Search & Discovery': Search,
  'Visual & Media': Palette,
  'Game Development': Gamepad2,
  'Writing & Documents': FileText,
  'Data & Research': Sigma,
  Workspace: FolderOpen,
}

const zoomLimits = { min: 0.25, max: 1.65 }

function graphZoom(value) {
  return Math.min(zoomLimits.max, Math.max(zoomLimits.min, value))
}

function fitWidth(width, graphWidth) {
  return graphZoom(Math.min(1, width / graphWidth))
}

function LibraryMetrics({ groups, skills }) {
  const classified = groups.filter(group => group.id !== 'unassigned')
  const topics = classified.reduce((total, group) => total + group.topics.length, 0)
  const counts = [[skills.length, 'Installed skills'], [classified.length, 'Communities'], [topics, 'Topics']]

  return (
    <dl className="skill-graph-metrics" aria-label="Library totals">
      {counts.map(([count, label]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{count.toLocaleString()}</dd>
        </div>
      ))}
    </dl>
  )
}

function GraphNode({ node, expanded, onActivate }) {
  const { kind, item, name, x, y, width, height, id, parentId } = node
  const isSkill = kind === 'skill'
  const Icon = {
    library: Boxes,
    community: communityIcons[name] ?? Network,
    topic: Layers3,
    skill: FileText,
  }[kind]
  const count = kind === 'topic' ? item.skills.length : item.size
  const source = isSkill ? sourceLabels[item.source] : null

  return (
    <button
      type="button"
      className="skill-graph-node"
      data-graph-node={kind}
      data-node-id={id}
      data-parent={parentId}
      style={{ left: x, top: y, width, height }}
      aria-expanded={isSkill ? undefined : expanded}
      aria-label={isSkill ? `${name}, ${source}, ~/${item.path}` : undefined}
      title={isSkill ? `~/${item.path}` : name}
      onClick={() => onActivate(node)}
    >
      <Icon aria-hidden="true" />
      <span className="skill-graph-node-text">
        <span className="skill-graph-node-name">{name}</span>
        {isSkill && <span className="skill-graph-node-origin">{source} · ~/{item.path}</span>}
      </span>
      {isSkill ? <ArrowUpRight aria-hidden="true" className="skill-graph-node-detail" /> : <span className="skill-graph-node-count">{count.toLocaleString()}</span>}
    </button>
  )
}

function GraphConnections({ layout }) {
  const active = new Set([layout.openedGroup?.id, layout.openedTopic?.id])

  return (
    <svg aria-hidden="true" className="skill-graph-connections" width={layout.width} height={layout.height}>
      {layout.edges.map(({ parent, trunk, branches }) => (
        <g key={parent.id}>
          <path d={trunk} data-active={active.has(parent.id) || undefined} />
          {branches.map(({ child, path }) => (
            <path key={child.id} d={path} data-graph-edge={child.kind} data-parent={parent.id} data-child={child.id} data-active={active.has(child.id) || active.has(parent.id) || undefined} />
          ))}
        </g>
      ))}
    </svg>
  )
}

function GraphCanvas({ groups, skills, onOpenSkill }) {
  const [selection, setSelection] = useState({ group: undefined, topic: undefined })
  const [viewportWidth, setViewportWidth] = useState(0)
  const [manualZoom, setManualZoom] = useState(null)
  const viewport = useRef(null)
  const gesture = useRef(null)
  const suppressClick = useRef(false)
  const revealBranch = useRef(null)
  const zoomAnchor = useRef(null)
  const group = selection.group === null ? undefined : groups.find(group => group.name === selection.group) ?? groups[0]
  const topic = selection.topic === null ? undefined : group?.topics.find(topic => topic.name === selection.topic) ?? group?.topics[0]
  const layout = useMemo(() => layoutSkillGraph(groups, group, topic, skills.length), [groups, group, topic, skills.length])
  const zoom = manualZoom ?? (viewportWidth >= 700 ? fitWidth(viewportWidth, layout.width) : 1)

  useLayoutEffect(() => {
    const element = viewport.current
    const measure = () => {
      if (element.clientWidth) setViewportWidth(element.clientWidth)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useLayoutEffect(() => {
    const element = viewport.current
    const anchor = zoomAnchor.current
    if (anchor) {
      element.scrollTo(anchor.worldX * zoom - anchor.x, anchor.worldY * zoom - anchor.y)
      zoomAnchor.current = null
    }

    const reveal = revealBranch.current
    if (!reveal) return
    revealBranch.current = null
    const next = reveal === 'community' ? layout.nextGroupNode : layout.nextTopicNode
    if (!next) return

    const margin = 16
    const left = next.x * zoom - margin
    const right = (next.x + next.width) * zoom + margin
    const top = next.y * zoom - margin
    const bottom = (next.y + next.height) * zoom + margin
    const currentRight = element.scrollLeft + element.clientWidth
    const currentBottom = element.scrollTop + element.clientHeight
    const x = left < element.scrollLeft ? left : right > currentRight ? right - element.clientWidth : element.scrollLeft
    const y = top < element.scrollTop ? top : bottom > currentBottom ? bottom - element.clientHeight : element.scrollTop
    element.scrollTo(x, y)
  }, [layout, zoom])

  function activateNode(node) {
    if (node.kind === 'skill') {
      onOpenSkill(node.item)
    } else if (node.kind === 'topic') {
      const collapse = topic?.id === node.id
      if (!collapse) revealBranch.current = 'topic'
      setSelection({ group: group.name, topic: collapse ? null : node.name })
    } else if (node.kind === 'community') {
      const collapse = group?.id === node.id
      if (!collapse) revealBranch.current = 'community'
      setSelection({ group: collapse ? null : node.name, topic: null })
    } else {
      setSelection(group ? { group: null, topic: null } : { group: undefined, topic: undefined })
    }
  }

  function changeZoom(amount) {
    const next = graphZoom(zoom + amount)
    if (next === zoom) return
    const element = viewport.current
    const x = element.clientWidth / 2
    const y = element.clientHeight / 2
    zoomAnchor.current = { x, y, worldX: (element.scrollLeft + x) / zoom, worldY: (element.scrollTop + y) / zoom }
    setManualZoom(next)
  }

  function fit() {
    zoomAnchor.current = null
    setManualZoom(fitWidth(viewport.current.clientWidth, layout.width))
    viewport.current.scrollTo(0, 0)
  }

  function beginPan(event) {
    suppressClick.current = false
    if (event.pointerType === 'touch' || event.button !== 0 || !event.isPrimary) return
    const element = event.currentTarget
    gesture.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, left: element.scrollLeft, top: element.scrollTop, moved: false }
  }

  function movePan(event) {
    const start = gesture.current
    if (!start || start.pointerId !== event.pointerId) return
    const element = event.currentTarget
    const dx = event.clientX - start.x
    const dy = event.clientY - start.y
    if (!start.moved) {
      if (Math.hypot(dx, dy) < 4) return
      start.moved = true
      suppressClick.current = true
      element.setPointerCapture(event.pointerId)
      element.dataset.dragging = 'true'
    }
    element.scrollTo(start.left - dx, start.top - dy)
  }

  function endPan(event) {
    if (gesture.current?.pointerId !== event.pointerId) return
    gesture.current = null
    delete event.currentTarget.dataset.dragging
  }

  function panWithKeyboard(event) {
    if (event.target !== event.currentTarget || event.altKey || event.metaKey || event.ctrlKey) return
    const step = event.shiftKey ? 240 : 70
    const direction = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key]
    if (!direction) return
    event.preventDefault()
    event.currentTarget.scrollBy(...direction)
  }

  return (
    <>
      <div className="skill-graph-toolbar">
        <p id="skill-graph-instructions"><Hand aria-hidden="true" /> <span className="skill-graph-drag-hint">Drag to pan</span><span className="skill-graph-swipe-hint">Swipe to pan</span><span className="sr-only">. Use the arrow keys to pan when the canvas is focused.</span></p>
        <div className="skill-graph-controls" role="group" aria-label="Graph zoom">
          <Button size="icon-sm" variant="ghost" aria-label="Zoom out" title="Zoom out" onClick={() => changeZoom(-0.15)} disabled={zoom <= zoomLimits.min}><Minus /></Button>
          <span aria-live="polite">{Math.round(zoom * 100)}%</span>
          <Button size="icon-sm" variant="ghost" aria-label="Zoom in" title="Zoom in" onClick={() => changeZoom(0.15)} disabled={zoom >= zoomLimits.max}><Plus /></Button>
          <Button size="icon-sm" variant="ghost" aria-label="Fit graph width" title="Fit graph width" onClick={fit}><Maximize /></Button>
        </div>
      </div>
      <div
        ref={viewport}
        className="skill-graph-viewport"
        role="region"
        aria-label="Skill graph canvas"
        aria-describedby="skill-graph-instructions"
        tabIndex={0}
        onPointerDown={beginPan}
        onPointerMove={movePan}
        onPointerUp={endPan}
        onPointerCancel={endPan}
        onLostPointerCapture={endPan}
        onPointerLeave={event => { if (!gesture.current?.moved) endPan(event) }}
        onClickCapture={event => {
          if (suppressClick.current && event.detail) {
            event.stopPropagation()
            event.preventDefault()
          }
        }}
        onKeyDown={panWithKeyboard}
      >
        <div className="skill-graph-bounds" style={{ width: layout.width * zoom, height: layout.height * zoom }}>
          <div className="skill-graph-world" style={{ width: layout.width, height: layout.height, transform: `scale(${zoom})` }}>
            <div className="skill-graph-levels" aria-hidden="true">
              {Object.values(layout.columns).map(column => <span key={column.label} style={{ left: column.x }}>{column.label}</span>)}
            </div>
            <GraphConnections layout={layout} />
            {layout.nodes.map(node => <GraphNode key={node.id} node={node} expanded={node.kind === 'library' ? Boolean(group) : node.id === group?.id || node.id === topic?.id} onActivate={activateNode} />)}
          </div>
        </div>
      </div>
    </>
  )
}

export function CommunityView({ groups, skills, graphError, onOpenSkill, onRun }) {
  return (
    <div className="skill-graph-view">
      <header className="skill-graph-header">
        <div>
          <h1 className="font-title">Skill graph</h1>
          <LibraryMetrics groups={groups} skills={skills} />
        </div>
        <Button size="sm" onClick={onRun}><Sparkles /> Run curator</Button>
      </header>
      {graphError && <p role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/35 bg-destructive/10 p-3 text-sm text-destructive"><AlertCircle className="mt-0.5 size-4 shrink-0" />{graphError} in data/communities.md</p>}
      <section className="skill-graph-panel" aria-label="Community map">
        {groups.length ? <GraphCanvas {...{ groups, skills, onOpenSkill }} /> : (
          <div className="skill-graph-empty">
            <Network aria-hidden="true" />
            <p className="font-medium">No communities to display</p>
            <p className="text-sm text-muted-foreground">Install skills, then run the curator to organize them.</p>
          </div>
        )}
      </section>
    </div>
  )
}
