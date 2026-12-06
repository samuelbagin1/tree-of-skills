import { ArrowUpRight, Box, Sparkles } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

export const sourceLabels = { codex: 'Codex', claude: 'Claude' }

export function SourceMark({ source, className }) {
  const Icon = source === 'claude' ? Sparkles : Box
  return <Icon aria-hidden="true" className={cn('size-4 shrink-0', source === 'claude' ? 'text-[#f4ad8b]' : 'text-[#a8b8ff]', className)} />
}

export function SourceBadge({ source }) {
  return <Badge variant="outline" className={cn('border-transparent px-1.5 py-0 font-mono text-[9px] font-medium', source === 'claude' ? 'bg-[#352722] text-[#ffc19e]' : 'bg-[#292b44] text-[#b9c1ff]')}>{sourceLabels[source]}</Badge>
}

export function SkillRow({ skill, onOpen, showPath = false }) {
  const subline = showPath ? skill.path : skill.description || skill.path
  return (
    <li className="min-w-0">
      <button type="button" className="group flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2.5 text-left hover:bg-accent/65 focus-visible:outline-offset-[-2px]" onClick={() => onOpen(skill)}>
        <SourceMark source={skill.source} className="mt-0.5 size-3.5" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[12px] leading-4 font-medium" title={skill.name}>{skill.name}</span>
          <span className={cn('mt-0.5 block truncate text-[11px] leading-4 text-muted-foreground', showPath && 'font-mono')} title={subline}>{subline}</span>
        </span>
        <ArrowUpRight aria-hidden="true" className="mt-0.5 size-3 shrink-0 text-muted-foreground opacity-45 group-hover:opacity-100" />
      </button>
    </li>
  )
}
