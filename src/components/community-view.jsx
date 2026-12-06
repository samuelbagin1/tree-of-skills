import { useState } from 'react'
import {
  Boxes, CodeXml, FileText, FolderOpen, Gamepad2, GitFork, Layers3, Network,
  Palette, Search, Sigma, Workflow, ChevronRight, AlertCircle, Sparkles,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { SkillRow, SourceBadge } from '@/components/skill-row'
import { cn } from '@/lib/utils'

const communityStyles = {
  Frontend: [CodeXml, '#bda7ff'],
  Engineering: [Workflow, '#83bdff'],
  'Search & Discovery': [Search, '#82dfc4'],
  'Visual & Media': [Palette, '#f8ae95'],
  'Game Development': [Gamepad2, '#c9df8b'],
  'Writing & Documents': [FileText, '#efacda'],
  'Data & Research': [Sigma, '#f3ca82'],
  Workspace: [FolderOpen, '#a4b4d2'],
}

function GraphNode({ label, count, icon: Icon, tone, active, onClick }) {
  const content = <>
    <Icon aria-hidden="true" className="size-3.5 shrink-0" style={{ color: tone }} />
    <span className="graph-node-label">{label}</span>
    <span className="graph-count">{count}</span>
  </>
  return onClick ? <button type="button" aria-pressed={active} className="graph-node" onClick={onClick}>{content}</button>
    : <div className="graph-node">{content}</div>
}

function StatCard({ icon: Icon, label, value, tone }) {
  return (
    <Card className="flex items-start gap-2 rounded-xl border bg-card px-2.5 py-3 shadow-none sm:flex-row sm:items-center sm:gap-3.5 sm:px-4 sm:py-3.5">
      <span className="grid size-7 shrink-0 place-items-center rounded-lg border border-border bg-background/65 sm:size-9" style={{ color: tone }}><Icon className="size-3.5 sm:size-4" aria-hidden="true" /></span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="font-mono text-[17px] leading-5 font-semibold tabular-nums sm:text-[19px]">{value.toLocaleString()}</span>
        <span className="text-[11px] leading-4 text-muted-foreground sm:text-xs">{label}</span>
      </span>
    </Card>
  )
}

export function CommunityView({ groups, skills, graphError, onOpenSkill, onRun }) {
  const [selectedGroup, setSelectedGroup] = useState(null)
  const [selectedTopic, setSelectedTopic] = useState(null)
  const group = groups.find(item => item.name === selectedGroup) ?? groups[0]
  const topic = group?.topics.find(item => item.name === selectedTopic) ?? group?.topics[0]
  const groupIndex = groups.indexOf(group)
  const offset = (groupIndex - (groups.length - 1) / 2) * 50
  const totalTopics = groups.reduce((count, item) => count + item.topics.length, 0)

  function selectGroup(item) {
    setSelectedGroup(item.name)
    setSelectedTopic(null)
  }

  return (
    <div className="space-y-5 lg:space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[32px] leading-none font-semibold tracking-[-0.06em] sm:text-[39px]">Skill communities</h1>
          <p className="mt-3 text-[13px] leading-5 text-muted-foreground sm:text-sm">Explore how your installed skills relate by community and topic.</p>
        </div>
        <Button onClick={onRun} className="h-9 shadow-[0_1px_15px_#9e7dea24]"><Sparkles /> Run curator</Button>
      </section>

      <section aria-label="Library totals" className="grid grid-cols-3 gap-2 sm:gap-3.5">
        <StatCard icon={Boxes} label="Installed skills" value={skills.length} tone="#bda7ff" />
        <StatCard icon={Network} label="Communities" value={groups.filter(item => item.id !== 'unassigned').length} tone="#8accc7" />
        <StatCard icon={Layers3} label="Topics" value={totalTopics - Number(groups.some(item => item.id === 'unassigned'))} tone="#a1b9ff" />
      </section>

      {graphError && <p role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/35 bg-destructive/10 p-3 text-sm text-destructive"><AlertCircle className="mt-0.5 size-4 shrink-0" />{graphError} in data/communities.md</p>}

      <Card className="gap-0 overflow-hidden rounded-xl border bg-card py-0 shadow-none">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3.5 sm:px-5">
          <div className="flex items-center gap-2.5">
            <GitFork aria-hidden="true" className="size-4 text-primary" />
            <h2 className="text-sm font-semibold">Community map</h2>
          </div>
          <span className="flex items-center gap-1.5 rounded-md border bg-background/50 px-2 py-1 font-mono text-[10px] text-muted-foreground"><FileText aria-hidden="true" className="size-3" /> communities.md</span>
        </header>
        <div className="grid min-w-0 xl:grid-cols-[minmax(0,1fr)_273px] 2xl:grid-cols-[minmax(0,1fr)_310px]">
          {group ? <div className="graph-canvas min-w-0 overflow-x-auto" tabIndex={0} role="region" aria-label="Scrollable community map">
            <div className="flex flex-col px-3 pt-4 pb-5 sm:min-h-[462px] sm:min-w-[518px] sm:px-6 xl:min-h-[488px]">
              <div className="graph-layout graph-labels mb-4 text-[10px] font-medium tracking-[0.075em] text-muted-foreground uppercase">
                <span>Library</span><span>Communities</span><span>Topics</span>
              </div>
              <div className="graph-layout" style={{ '--branch-offset': `${offset}px`, '--branch-height': `${Math.abs(offset)}px` }}>
                <div className="graph-root">
                  <GraphNode icon={Boxes} tone="#bda7ff" label="All skills" count={skills.length} />
                </div>
                <ul className="graph-column" aria-label="Communities">
                  {groups.map(item => {
                    const [Icon, tone] = communityStyles[item.name] ?? [Network, '#bda7ff']
                    return <li key={item.id} data-active={group.id === item.id}>
                      <GraphNode icon={Icon} tone={tone} label={item.name} count={item.size} active={group.id === item.id} onClick={() => selectGroup(item)} />
                    </li>
                  })}
                </ul>
                <ul className="graph-column graph-topics" aria-label={`Topics in ${group.name}`}>
                  {group.topics.map(item => <li key={item.id} data-active={topic?.id === item.id}>
                    <GraphNode icon={Layers3} tone="#bda7ff" label={item.name} count={item.skills.length} active={topic?.id === item.id} onClick={() => setSelectedTopic(item.name)} />
                  </li>)}
                </ul>
              </div>
            </div>
          </div> : <div className="graph-canvas grid min-h-72 place-content-center px-6 text-center">
            <Network aria-hidden="true" className="mx-auto mb-3 size-8 text-primary/70" />
            <p className="font-medium">No communities to display</p>
            <p className="mt-1 text-sm text-muted-foreground">Install skills, then run the curator to organize them.</p>
          </div>}

          {topic && <aside aria-label="Skills in the selected topic" className="flex min-w-0 flex-col overflow-hidden border-t xl:border-t-0 xl:border-l">
            <div className="border-b px-4 pt-4 pb-3.5">
              <div className="mb-2 flex items-center gap-1 text-[11px] text-muted-foreground"><span className="truncate">{group.name}</span><ChevronRight aria-hidden="true" className="size-3 shrink-0" /><span>Topic</span></div>
              <h3 className="text-base leading-5 font-semibold tracking-tight">{topic.name}</h3>
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                <span className="mr-0.5">{topic.skills.length} {topic.skills.length === 1 ? 'skill' : 'skills'}</span>
                {['codex', 'claude'].filter(source => topic.skills.some(skill => skill.source === source)).map(source => <SourceBadge key={source} source={source} />)}
              </div>
            </div>
            <ul key={topic.id} className={cn('min-w-0 overflow-auto px-1.5 py-1.5', 'max-h-[320px] xl:max-h-[390px]')} aria-label={topic.name}>
              {topic.skills.map(skill => <SkillRow key={skill.id} skill={skill} onOpen={onOpenSkill} />)}
            </ul>
          </aside>}
        </div>
      </Card>
    </div>
  )
}
