import { useMemo, useState } from 'react'
import { ChevronRight, FileText, Folder, FolderOpen, FolderTree, Link2, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { McpServerList } from '@/components/mcp-view'
import { SkillPreview } from '@/components/skill-preview'
import { SourceMark } from '@/components/skill-row'
import { cn } from '@/lib/utils'

function filterTree(nodes, query, skills) {
  return nodes.flatMap(node => {
    const skill = skills.get(node.skillId)
    if (node.path.toLowerCase().includes(query) || skill?.name.toLowerCase().includes(query)) return [node]
    const children = filterTree(node.children ?? [], query, skills)
    return children.length ? [{ ...node, children }] : []
  })
}

function TreeRow({ node, depth, expanded, collapsedMatches, selected, matches, onToggle, onSelect, skillById, counts }) {
  const folder = node.kind === 'directory'
  const canExpand = folder && Boolean(node.children?.length)
  const open = canExpand && (matches ? !collapsedMatches.has(node.id) : expanded.has(node.id))
  const Icon = node.kind === 'link' ? Link2 : folder ? (open ? FolderOpen : Folder) : FileText
  const skill = skillById.get(node.skillId)
  const count = counts.get(node.id)
  const source = depth === 0 ? node.source ?? (['codex', 'claude'].includes(node.id) ? node.id : null) : null

  return (
    <li>
      <button
        type="button"
        className={cn('flex min-h-10 w-full items-center gap-2 rounded-lg py-1 pr-2 text-left text-xs hover:bg-secondary/70 focus-visible:outline-offset-[-2px]', selected === node.id && 'bg-secondary text-foreground')}
        style={{ paddingLeft: 8 + Math.min(depth, 14) * 15 }}
        aria-expanded={canExpand ? open : undefined}
        aria-current={selected === node.id ? 'true' : undefined}
        onClick={() => {
          onSelect(node.id)
          if (canExpand) onToggle(node.id, matches)
        }}
      >
        <ChevronRight className={cn('size-3 shrink-0 text-muted-foreground transition-transform', !canExpand && 'invisible', open && 'rotate-90')} aria-hidden="true" />
        {source ? <SourceMark source={source} className="size-3.5" /> : <Icon aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />}
        <span className="truncate font-mono" title={node.name}>{node.name}</span>
        {node.link && node.kind !== 'link' && <Link2 aria-label="Symbolic link" className="size-3 shrink-0 text-muted-foreground" />}
        {folder && (skill || count > 0) && <span aria-hidden="true" className="ml-auto shrink-0 font-mono text-[9px] text-muted-foreground">{skill ? 'SKILL' : count.toLocaleString()}</span>}
        {node.mcpIds && <span className="ml-auto shrink-0 font-mono text-[9px] text-muted-foreground">MCP</span>}
      </button>
      {open && <ul>
        {node.children.map(child => <TreeRow key={child.id} node={child} depth={depth + 1} {...{ expanded, collapsedMatches, selected, matches, onToggle, onSelect, skillById, counts }} />)}
      </ul>}
    </li>
  )
}

export function FilesystemView({ tree, skills, warnings, mcp, toggleMcp, onOpenSkill }) {
  const [query, setQuery] = useState('')
  const [source, setSource] = useState('all')
  const [selectedId, setSelectedId] = useState(null)
  const [expanded, setExpanded] = useState(() => new Set(['codex', 'claude', 'shared']))
  const [collapsedMatches, setCollapsedMatches] = useState(() => new Set())
  const skillById = useMemo(() => new Map(skills.map(skill => [skill.id, skill])), [skills])
  const { counts, nodesById } = useMemo(() => {
    const counts = new Map()
    const nodesById = new Map()
    function count(node) {
      nodesById.set(node.id, node)
      if (node.kind === 'file') return Number(Boolean(node.skillId))
      const total = (node.children ?? []).reduce((sum, child) => sum + count(child), 0)
      counts.set(node.id, total)
      return total
    }
    tree.forEach(count)
    return { counts, nodesById }
  }, [tree])
  const roots = tree.filter(node => source === 'all' || node.id === source || node.source === source || (source === 'codex' && node.id === 'shared'))
  const matches = query.trim().toLowerCase()
  const displayed = matches ? filterTree(roots, matches, skillById) : roots
  const selected = nodesById.get(selectedId)
  const selectedSkill = skillById.get(selected?.skillId)
  const selectedMcp = selected?.mcpIds && mcp.servers.filter(server => selected.mcpIds.includes(server.id))

  function toggle(id, searching) {
    const update = searching ? setCollapsedMatches : setExpanded
    update(current => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  return (
    <div className="space-y-5 lg:space-y-6">
      <section>
        <h1 className="font-title text-[22px] leading-[1.12] font-bold tracking-[-0.03em] sm:text-[28px] xl:text-[36px]">Filesystem</h1>
        <p className="mt-3 text-[13px] leading-5 text-muted-foreground sm:text-sm">Browse installed skills and MCP configuration files in their local folders.</p>
      </section>
      <Card className="gap-0 overflow-hidden rounded-panel border-0 bg-card py-0 shadow-none ring-0">
        <header className="flex flex-wrap items-center justify-between gap-3 px-7 pt-7 pb-4 sm:px-10">
          <div className="flex flex-wrap gap-1" role="group" aria-label="Filter by source">
            {[['all', 'All sources'], ['codex', 'Codex'], ['claude', 'Claude']].map(([value, name]) => (
              <Button key={value} variant={source === value ? 'secondary' : 'ghost'} size="sm" aria-pressed={source === value} onClick={() => { setSource(value); setSelectedId(null) }}>
                {value !== 'all' && <SourceMark source={value} />}{name}
              </Button>
            ))}
          </div>
          <label className="relative w-full sm:max-w-64">
            <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="Filter by name or path" aria-label="Filter by name or path" type="search" value={query} onChange={event => { setQuery(event.target.value); setCollapsedMatches(new Set()) }} className="h-10 rounded-full border-transparent bg-muted pl-10 text-base sm:text-xs" />
          </label>
        </header>
        <div className="grid md:grid-cols-[minmax(0,.88fr)_minmax(0,1.12fr)]">
          <section aria-label="Installed skill files" className="min-w-0 border-b border-border/50 md:border-r md:border-b-0">
            {displayed.length ? <ul className="max-h-[42dvh] min-w-0 overflow-auto p-4 sm:max-h-[55dvh] md:h-[465px] md:max-h-[65dvh]">
              {displayed.map(node => <TreeRow key={node.id} node={node} depth={0} expanded={expanded} collapsedMatches={collapsedMatches} matches={matches} selected={selected?.id} onToggle={toggle} onSelect={setSelectedId} skillById={skillById} counts={counts} />)}
            </ul> : <p className="px-5 py-8 text-sm text-muted-foreground">No folders or skills match this filter.</p>}
          </section>
          <section aria-label="Filesystem details" className="min-w-0 px-7 py-7 sm:px-10">
            {selectedSkill ? <SkillPreview skill={selectedSkill} path={selected.path} link={selected.link} onDetail={onOpenSkill} /> : selected ? <div className="space-y-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2.5">
                  {selected.kind === 'directory' ? <FolderOpen className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" /> : <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
                  <h2 className="min-w-0 font-title text-lg leading-tight font-bold wrap-anywhere">{selected.name}</h2>
                </div>
                <p className="font-mono text-xs leading-5 wrap-anywhere text-muted-foreground">{selected.displayPath ?? `~/${selected.path}`}</p>
                {selected.link && <p className="flex items-start gap-2 text-xs leading-5 wrap-anywhere text-muted-foreground"><Link2 aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{selected.link}</p>}
              </div>
              {selectedMcp && <McpServerList servers={selectedMcp} onToggle={toggleMcp} busy={mcp.busy} />}
              {selectedMcp && mcp.error && <p role="alert" className="text-sm text-destructive">{mcp.error}</p>}
              {selected.children && <p className="text-xs text-muted-foreground">{selected.children.length} entries</p>}
            </div> : <div className="flex flex-col items-start gap-2 text-muted-foreground">
              <FolderTree aria-hidden="true" className="size-5" />
              <h2 className="mt-1 font-title text-lg font-bold text-foreground">File details</h2>
              <p className="text-sm leading-6">Select a SKILL.md file to preview its description.</p>
            </div>}
          </section>
        </div>
        {warnings.length > 0 && <details className="border-t border-border/50 px-7 pt-3 pb-5 text-xs text-muted-foreground sm:px-10"><summary className="cursor-pointer">{warnings.length} scan {warnings.length === 1 ? 'notice' : 'notices'}</summary><ul className="mt-2 max-h-40 space-y-1 overflow-auto wrap-anywhere">{warnings.map(message => <li key={message}>{message}</li>)}</ul></details>}
      </Card>
    </div>
  )
}
