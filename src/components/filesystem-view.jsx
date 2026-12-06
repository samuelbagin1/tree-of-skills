import { useMemo, useState } from 'react'
import { ChevronRight, FileText, Folder, FolderOpen, FolderTree, Link2, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { SourceBadge, SourceMark } from '@/components/skill-row'
import { cn } from '@/lib/utils'

function filterTree(nodes, query, skills) {
  return nodes.flatMap(node => {
    const skill = skills.get(node.skillId)
    if (node.path.toLowerCase().includes(query) || skill?.name.toLowerCase().includes(query)) return [node]
    const children = filterTree(node.children ?? [], query, skills)
    return children.length ? [{ ...node, children }] : []
  })
}

function TreeRow({ node, depth, expanded, collapsedMatches, selected, matches, onToggle, onSelect, onOpen, skillById, counts }) {
  const folder = node.kind === 'directory'
  const canExpand = folder && Boolean(node.children?.length)
  const open = canExpand && (matches ? !collapsedMatches.has(node.id) : expanded.has(node.id))
  const Icon = node.kind === 'link' ? Link2 : folder ? (open ? FolderOpen : Folder) : FileText
  const skill = skillById.get(node.skillId)
  const count = counts.get(node.id)
  const source = depth === 0 && node.id !== 'shared' ? node.id : null

  return (
    <li>
      <button
        type="button"
        className={cn('flex min-h-8 w-full items-center gap-2 rounded-md py-1 pr-2 text-left text-xs hover:bg-accent/70 focus-visible:outline-offset-[-2px]', selected === node.id && 'bg-primary/10 text-primary')}
        style={{ paddingLeft: 8 + Math.min(depth, 14) * 15 }}
        aria-expanded={canExpand ? open : undefined}
        aria-current={selected === node.id ? 'true' : undefined}
        onClick={() => {
          onSelect(node)
          if (canExpand) onToggle(node.id, matches)
          if (!folder && skill) onOpen(skill)
        }}
      >
        <ChevronRight className={cn('size-3 shrink-0 text-muted-foreground transition-transform', !canExpand && 'invisible', open && 'rotate-90')} aria-hidden="true" />
        {source ? <SourceMark source={source} className="size-3.5" /> : <Icon aria-hidden="true" className={cn('size-3.5 shrink-0', folder ? 'text-[#a6a4db]' : 'text-muted-foreground', skill && !folder && 'text-primary')} />}
        <span className="truncate font-mono" title={node.name}>{node.name}</span>
        {node.link && node.kind !== 'link' && <Link2 aria-label="Symbolic link" className="size-3 shrink-0 text-muted-foreground" />}
        {folder && (skill || count > 0) && <span aria-hidden="true" className="ml-auto shrink-0 font-mono text-[9px] text-muted-foreground">{skill ? 'SKILL' : count.toLocaleString()}</span>}
      </button>
      {open && <ul>
        {node.children.map(child => <TreeRow key={child.id} node={child} depth={depth + 1} {...{ expanded, collapsedMatches, selected, matches, onToggle, onSelect, onOpen, skillById, counts }} />)}
      </ul>}
    </li>
  )
}

export function FilesystemView({ tree, skills, warnings, onOpenSkill }) {
  const [query, setQuery] = useState('')
  const [source, setSource] = useState('all')
  const [selected, setSelected] = useState(null)
  const [expanded, setExpanded] = useState(() => new Set(['codex', 'claude', 'shared']))
  const [collapsedMatches, setCollapsedMatches] = useState(() => new Set())
  const skillById = useMemo(() => new Map(skills.map(skill => [skill.id, skill])), [skills])
  const counts = useMemo(() => {
    const result = new Map()
    function count(node) {
      if (node.kind === 'file') return Number(Boolean(node.skillId))
      const total = (node.children ?? []).reduce((sum, child) => sum + count(child), 0)
      result.set(node.id, total)
      return total
    }
    tree.forEach(count)
    return result
  }, [tree])
  const roots = tree.filter(node => source === 'all' || node.id === source || (source === 'codex' && node.id === 'shared'))
  const matches = query.trim().toLowerCase()
  const displayed = matches ? filterTree(roots, matches, skillById) : roots
  const selectedSkill = skillById.get(selected?.skillId)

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
        <h1 className="text-[32px] leading-none font-semibold tracking-[-0.06em] sm:text-[39px]">Filesystem</h1>
        <p className="mt-3 text-[13px] leading-5 text-muted-foreground sm:text-sm">Browse installed skills and their files in the folders where they live.</p>
      </section>
      <Card className="gap-0 overflow-hidden rounded-xl border bg-card py-0 shadow-none">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
          <div className="flex flex-wrap gap-1" role="group" aria-label="Filter by source">
            {[['all', 'All sources'], ['codex', 'Codex'], ['claude', 'Claude']].map(([value, name]) => (
              <Button key={value} variant={source === value ? 'secondary' : 'ghost'} size="sm" aria-pressed={source === value} onClick={() => { setSource(value); setSelected(null) }}>
                {value !== 'all' && <SourceMark source={value} />}{name}
              </Button>
            ))}
          </div>
          <label className="relative w-full sm:max-w-64">
            <Search aria-hidden="true" className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
            <Input placeholder="Filter by name or path" aria-label="Filter by name or path" type="search" value={query} onChange={event => { setQuery(event.target.value); setCollapsedMatches(new Set()) }} className="pl-8" />
          </label>
        </header>
        <div className="grid md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <section aria-label="Installed skill files" className="min-w-0 border-b md:border-r md:border-b-0">
            {displayed.length ? <ul className="max-h-[55vh] min-w-0 overflow-auto p-2.5 md:h-[465px] md:max-h-[65vh]">
              {displayed.map(node => <TreeRow key={node.id} node={node} depth={0} expanded={expanded} collapsedMatches={collapsedMatches} matches={matches} selected={selected?.id} onToggle={toggle} onSelect={setSelected} onOpen={onOpenSkill} skillById={skillById} counts={counts} />)}
            </ul> : <p className="px-5 py-8 text-sm text-muted-foreground">No folders or skills match this filter.</p>}
          </section>
          <section aria-label="Filesystem details" className="min-w-0 px-4 py-5 sm:px-5">
            {selected ? <div className="space-y-3">
              <div className="flex items-center gap-2">
                {selected.kind === 'directory' ? <FolderOpen className="size-4 shrink-0 text-primary" aria-hidden="true" /> : <FileText className="size-4 shrink-0 text-primary" aria-hidden="true" />}
                <h2 className="min-w-0 font-mono text-sm break-all">{selected.name}</h2>
              </div>
              <p className="rounded-md border bg-background/60 p-2.5 font-mono text-[11px] leading-5 break-all text-muted-foreground">~/{selected.path}</p>
              {selected.link && <p className="flex items-start gap-2 text-xs leading-5 break-all text-muted-foreground"><Link2 aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{selected.link}</p>}
              {selectedSkill ? <div className="space-y-3">
                <SourceBadge source={selectedSkill.source} />
                {selectedSkill.description && <p className="text-sm leading-6 text-muted-foreground">{selectedSkill.description}</p>}
                <Button variant="outline" size="sm" onClick={() => onOpenSkill(selectedSkill)}><FileText /> Read SKILL.md</Button>
              </div> : selected.children && <p className="text-xs text-muted-foreground">{selected.children.length} entries</p>}
            </div> : <div className="flex flex-col items-start gap-2 text-muted-foreground">
              <FolderTree aria-hidden="true" className="size-5 text-primary" />
              <h2 className="mt-1 text-sm font-medium text-foreground">File details</h2>
              <p className="text-sm leading-6">Select a folder or file to see its path. Open a SKILL.md file to read its instructions.</p>
            </div>}
          </section>
        </div>
        {warnings.length > 0 && <details className="border-t px-4 py-3 text-xs text-muted-foreground"><summary className="cursor-pointer">{warnings.length} scan {warnings.length === 1 ? 'notice' : 'notices'}</summary><ul className="mt-2 max-h-40 space-y-1 overflow-auto wrap-anywhere">{warnings.map(message => <li key={message}>{message}</li>)}</ul></details>}
      </Card>
    </div>
  )
}
