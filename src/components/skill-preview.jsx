import { FileText, Link2 } from 'lucide-react'
import { SourceBadge } from '@/components/skill-row'
import { Button } from '@/components/ui/button'

export function SkillPreview({ skill, path = skill.path, link, onDetail }) {
  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <FileText aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          <h2 className="min-w-0 font-title text-lg leading-tight font-bold wrap-anywhere">{skill.name}</h2>
          <SourceBadge source={skill.source} />
        </div>
        <Button type="button" variant="secondary" size="sm" className="shrink-0" aria-haspopup="dialog" onClick={() => onDetail(skill)}>
          <FileText aria-hidden="true" />Detail
        </Button>
      </div>
      <p className="font-mono text-xs leading-5 wrap-anywhere text-muted-foreground">~/{path}</p>
      {link && <p className="flex items-start gap-2 text-xs leading-5 wrap-anywhere text-muted-foreground"><Link2 aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{link}</p>}
      <p className="text-sm leading-6 wrap-anywhere text-muted-foreground">{skill.description || 'No description provided.'}</p>
    </div>
  )
}
