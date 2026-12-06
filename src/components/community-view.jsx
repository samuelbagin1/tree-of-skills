import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle, ArrowUpRight, Boxes, CodeXml, FileText, FolderOpen, Gamepad2, Hand,
  Layers3, Maximize, Minus, Network, Plug, Plus, Search, Sigma, Sparkles, Workflow, Palette, X,
} from 'lucide-react'
import { GraphEditor } from '@/components/graph-editor'
import { McpPreview, mcpProviderNames } from '@/components/mcp-view'
import { SkillPreview } from '@/components/skill-preview'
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
  'MCP servers': Plug,
}

const zoomLimits = { min: 0.25, max: 1.65 }

function graphZoom(value) {
  return Math.min(zoomLimits.max, Math.max(zoomLimits.min, value))
}

function fitWidth(width, graphWidth) {
  return graphZoom(Math.min(1, width / graphWidth))
}

function LibraryMetrics({ groups, skills }) {
  const classified = groups.filter(group => group.id !== 'unassigned' && group.id !== 'mcp-servers')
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

function GraphNode({ node, expanded, selected, onActivate, onEdit }) {
  const { kind, item, name, x, y, width, height, id, parentId } = node
  const isLeaf = kind === 'skill'
  const isMcp = item.kind === 'mcp'
  const canEdit = /^(community|topic)$/u.test(kind) && id.startsWith('community-')
  const Icon = {
    library: Boxes,
    community: communityIcons[name] ?? Network,
    topic: Layers3,
    skill: isMcp ? Plug : FileText,
  }[kind]
  const count = kind === 'topic' ? item.skills.length : item.size
  const detail = isMcp ? `${mcpProviderNames[item.provider]} · ${item.enabled ? 'On' : 'Off'}` : `${sourceLabels[item.source]} · ~/${item.path}`

  return (
    <button
      type="button"
      className="skill-graph-node"
      data-graph-node={isMcp ? 'mcp' : kind}
      data-node-id={id}
      data-parent={parentId}
      style={{ left: x, top: y, width, height }}
      aria-expanded={isLeaf ? undefined : expanded}
      aria-pressed={isLeaf ? selected : undefined}
      aria-keyshortcuts={canEdit ? 'F2' : undefined}
      aria-label={isLeaf ? `${name}, ${detail}` : undefined}
      title={isLeaf ? (isMcp ? detail : `~/${item.path}`) : [name, item.description, canEdit && 'Double-click to edit'].filter(Boolean).join('\n')}
      onClick={event => { if (!canEdit || event.detail < 2) onActivate(node, event) }}
      onDoubleClick={canEdit ? () => onEdit(node) : undefined}
      onKeyDown={canEdit ? event => {
        if (event.key === 'F2') { event.preventDefault(); onEdit(node) }
      } : undefined}
    >
      <Icon aria-hidden="true" />
      <span className="skill-graph-node-text">
        <span className="skill-graph-node-name">{name}</span>
        {isLeaf && <span className="skill-graph-node-origin">{detail}</span>}
        {!isLeaf && item.description && <span className="skill-graph-node-origin">{item.description}</span>}
      </span>
      {isLeaf ? <ArrowUpRight aria-hidden="true" className="skill-graph-node-detail" /> : <span className="skill-graph-node-count">{count.toLocaleString()}</span>}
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

function GraphCanvas({ groups, count, previewedSkill, onPreview, revision, onSaveNode }) {
  const [selection, setSelection] = useState({ group: undefined, topic: undefined })
  const [editor, setEditor] = useState(null)
  const [viewportWidth, setViewportWidth] = useState(0)
  const [manualZoom, setManualZoom] = useState(null)
  const viewport = useRef(null)
  const gesture = useRef(null)
  const suppressClick = useRef(false)
  const revealBranch = useRef(null)
  const revealedSkill = useRef(null)
  const zoomAnchor = useRef(null)
  const geometry = useRef(null)
  const group = selection.group === null ? undefined : groups.find(group => group.id === selection.group) ?? groups[0]
  const topic = selection.topic === null ? undefined : group?.topics.find(topic => topic.id === selection.topic) ?? group?.topics[0]
  const layout = useMemo(() => layoutSkillGraph(groups, group, topic, count), [groups, group, topic, count])
  const zoom = manualZoom ?? (viewportWidth >= 700 ? fitWidth(viewportWidth, layout.width) : 1)
  const panMargin = Math.max(120, Math.round(viewportWidth * 0.30))
  const sceneWidth = Math.max(viewportWidth, layout.width * zoom)
  const worldLeft = panMargin + (sceneWidth - layout.width * zoom) / 2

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
    const previousLeft = geometry.current
    geometry.current = worldLeft
    if (anchor?.fit) {
      element.scrollTo(panMargin, 0)
      zoomAnchor.current = null
    } else if (anchor) {
      element.scrollTo(worldLeft + anchor.worldX * zoom - anchor.x, anchor.worldY * zoom - anchor.y)
      zoomAnchor.current = null
    } else if (previousLeft === null) {
      element.scrollLeft = panMargin
    } else if (previousLeft !== worldLeft) {
      element.scrollLeft += worldLeft - previousLeft
    }

    const reveal = revealBranch.current
    const skillChanged = previewedSkill !== revealedSkill.current
    revealedSkill.current = previewedSkill
    revealBranch.current = null
    const next = skillChanged && previewedSkill ? layout.nodes.find(node => node.id === previewedSkill)
      : reveal === 'community' ? layout.nextGroupNode
        : reveal === 'topic' ? layout.nextTopicNode : null
    if (!next) return

    const margin = 16
    const left = worldLeft + next.x * zoom - margin
    const right = worldLeft + (next.x + next.width) * zoom + margin
    const top = next.y * zoom - margin
    const bottom = (next.y + next.height) * zoom + margin
    const currentRight = element.scrollLeft + element.clientWidth
    const currentBottom = element.scrollTop + element.clientHeight
    const x = left < element.scrollLeft ? left : right > currentRight ? right - element.clientWidth : element.scrollLeft
    const y = top < element.scrollTop ? top : bottom > currentBottom ? bottom - element.clientHeight : element.scrollTop
    element.scrollTo(x, y)
  }, [layout, previewedSkill, zoom, worldLeft, panMargin])

  function activateNode(node, event) {
    const keyboard = event.detail === 0
    if (node.kind === 'skill') {
      onPreview(node.item, event.currentTarget, keyboard)
    } else if (node.kind === 'topic') {
      const collapse = topic?.id === node.id
      if (!collapse && keyboard) revealBranch.current = 'topic'
      setSelection({ group: group.id, topic: collapse ? null : node.id })
    } else if (node.kind === 'community') {
      const collapse = group?.id === node.id
      if (!collapse && keyboard) revealBranch.current = 'community'
      setSelection({ group: collapse ? null : node.id, topic: null })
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
    zoomAnchor.current = { x, y, worldX: (element.scrollLeft + x - worldLeft) / zoom, worldY: (element.scrollTop + y) / zoom }
    setManualZoom(next)
  }

  function fit() {
    const element = viewport.current
    const next = fitWidth(element.clientWidth, layout.width)
    if (next === zoom) element.scrollTo(panMargin, 0)
    else zoomAnchor.current = { fit: true }
    setManualZoom(next)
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
        <div className="skill-graph-bounds" style={{ width: sceneWidth + 2 * panMargin, height: layout.height * zoom }}>
          <div className="skill-graph-world" style={{ left: worldLeft, width: layout.width, height: layout.height, transform: `scale(${zoom})` }}>
            <div className="skill-graph-levels" aria-hidden="true">
              {Object.values(layout.columns).map(column => <span key={column.label} style={{ left: column.x }}>{column.label}</span>)}
            </div>
            <GraphConnections layout={layout} />
            {layout.nodes.map(node => <GraphNode key={node.id} node={node} expanded={node.kind === 'library' ? Boolean(group) : node.id === group?.id || node.id === topic?.id} selected={node.id === previewedSkill} onActivate={activateNode} onEdit={item => setEditor({ node: item, revision })} />)}
          </div>
        </div>
      </div>
      {editor && <GraphEditor {...editor} onSave={onSaveNode} onClose={() => setEditor(null)} />}
    </>
  )
}

export function CommunityView({ groups, skills, graphError, graphRevision, mcp, toggleMcp, onOpenSkill, onSaveNode, onRun }) {
  const [preview, setPreview] = useState(null)
  const trigger = useRef(null)
  const closeButton = useRef(null)
  const selectedSkill = preview && skills.find(skill => skill.id === preview.id)
  const selectedMcp = preview && mcp.servers.find(server => server.id === preview.id)
  const panelLabel = selectedMcp ? 'MCP server' : 'Skill preview'

  useLayoutEffect(() => {
    if (preview?.keyboard) closeButton.current?.focus({ preventScroll: true })
  }, [preview])

  function openPreview(skill, target, keyboard) {
    trigger.current = target
    setPreview({ id: skill.id, keyboard })
  }

  function closePreview() {
    setPreview(null)
    if (trigger.current?.isConnected) trigger.current.focus({ preventScroll: true })
  }

  return (
    <div className={selectedSkill || selectedMcp ? 'skill-graph-view skill-graph-has-preview' : 'skill-graph-view'}>
      <header className="skill-graph-header">
        <div>
          <h1 className="font-title">Skill graph</h1>
          <LibraryMetrics groups={groups} skills={skills} />
        </div>
        <Button size="sm" onClick={onRun}><Sparkles /> Run curator</Button>
      </header>
      {graphError && <p role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/35 bg-destructive/10 p-3 text-sm text-destructive"><AlertCircle className="mt-0.5 size-4 shrink-0" />{graphError} in data/communities.md</p>}
      <section className="skill-graph-panel" aria-label="Community map">
        {groups.length ? <GraphCanvas {...{ groups, onSaveNode }} count={skills.length + mcp.servers.length} revision={graphRevision} previewedSkill={selectedSkill?.id ?? selectedMcp?.id} onPreview={openPreview} /> : (
          <div className="skill-graph-empty">
            <Network aria-hidden="true" />
            <p className="font-medium">No communities to display</p>
            <p className="text-sm text-muted-foreground">Install skills, then run the curator to organize them.</p>
          </div>
        )}
      </section>
      {(selectedSkill || selectedMcp) && <aside aria-label={panelLabel} className="graph-skill-preview" data-enter-motion={preview.keyboard ? undefined : 'true'} onKeyDown={event => {
        if (event.key === 'Escape') { event.stopPropagation(); closePreview() }
      }}>
        <div className="mb-5 flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-muted-foreground">{panelLabel}</span>
          <Button ref={closeButton} type="button" size="icon-sm" variant="ghost" aria-label={`Close ${panelLabel.toLowerCase()}`} onClick={closePreview}><X /></Button>
        </div>
        {selectedMcp ? <McpPreview server={selectedMcp} onToggle={toggleMcp} busy={mcp.busy} error={mcp.error} /> : <SkillPreview skill={selectedSkill} onDetail={onOpenSkill} />}
      </aside>}
    </div>
  )
}
