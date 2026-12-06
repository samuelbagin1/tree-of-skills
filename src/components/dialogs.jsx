import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Check, CircleAlert, Copy, FileText, LoaderCircle, Search, Terminal } from 'lucide-react'
import { api } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { SkillRow, SourceBadge, SourceMark } from '@/components/skill-row'

export const activeRun = job => ['starting', 'running', 'saving'].includes(job.phase)
const cliNames = { claude: 'Claude Code CLI', codex: 'Codex CLI' }
const SkillMarkdown = lazy(() => import('@/components/skill-markdown'))

function ErrorText({ children }) {
  return <p role="alert" className="flex items-start gap-2 whitespace-pre-wrap rounded-md border border-destructive/30 bg-destructive/10 p-2.5 text-xs leading-5 break-words text-destructive"><CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{children}</p>
}

export function SettingsDialog({ open, onOpenChange }) {
  const [saved, setSaved] = useState(null)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [reload, setReload] = useState(0)

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    setSaved(null)
    setError('')
    setNotice('')
    api('prompt', { signal: controller.signal }).then(value => {
      setSaved(value)
      setDraft(value.markdown)
    }).catch(() => {
      if (!controller.signal.aborted) setError('Could not read the curator prompt from disk.')
    })
    return () => controller.abort()
  }, [open, reload])

  async function save(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const value = await api('prompt', { method: 'PUT', body: { markdown: draft, revision: saved.revision } })
      setSaved(value)
      setDraft(value.markdown)
      setNotice('Prompt saved to disk.')
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Curator settings</DialogTitle>
          <DialogDescription>Customize how the agent groups installed skills. Both CLI choices use the saved prompt.</DialogDescription>
        </DialogHeader>
        <form className="grid min-w-0 gap-4" onSubmit={save}>
          <label className="grid gap-2">
            <span className="flex items-center gap-2 text-sm font-medium"><FileText aria-hidden="true" className="size-4 text-primary" />Agent prompt</span>
            <Textarea value={saved ? draft : ''} onChange={event => { setDraft(event.target.value); setNotice('') }} placeholder={error ? 'Prompt unavailable' : 'Loading the prompt…'} disabled={!saved || busy} spellCheck={false} rows={12} className="min-h-36 resize-y font-mono text-[12px] leading-5" />
            <span className="font-mono text-[10px] text-muted-foreground">data/agent.md</span>
          </label>
          {error && <ErrorText>{error}</ErrorText>}
          {notice && <p role="status" className="flex items-center gap-1.5 text-xs text-success"><Check className="size-3.5" aria-hidden="true" />{notice}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setReload(value => value + 1)}>Reload from disk</Button>
            <Button disabled={!saved || !draft.trim() || saved.markdown === draft || busy}>{busy ? 'Saving…' : 'Save prompt'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function AgentDialog({ open, onOpenChange, job, onUpdate }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const running = activeRun(job)

  async function request(provider) {
    setBusy(true)
    setError('')
    try {
      onUpdate(await api(provider ? 'agent' : 'agent/cancel', { method: 'POST', body: provider ? { provider } : {} }))
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={value => { setError(''); onOpenChange(value) }}>
      <DialogContent className="max-h-[90dvh] overflow-auto">
        <DialogHeader>
          <DialogTitle>Run community curator</DialogTitle>
          <DialogDescription>Choose an installed CLI. It will send skill names and descriptions to its configured model and regenerate <code className="font-mono text-xs">data/communities.md</code>.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          {Object.entries(cliNames).map(([provider, name]) => (
            <Button key={provider} variant="outline" className="h-auto w-full justify-start gap-3 p-3 text-left" disabled={running || busy} onClick={() => request(provider)}>
              <span className="grid size-8 shrink-0 place-items-center rounded-md bg-muted"><SourceMark source={provider} /></span>
              <span className="min-w-0 flex-1"><span className="block">{name}</span><code className="block font-mono text-[10px] font-normal text-muted-foreground">{provider === 'codex' ? 'codex exec' : 'claude --print'}</code></span>
              <ArrowRight aria-hidden="true" className="size-3.5 text-muted-foreground" />
            </Button>
          ))}
        </div>
        {running && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle aria-hidden="true" className="size-4 animate-spin text-primary" />{job.phase === 'saving' ? 'Saving the community graph…' : `Running ${cliNames[job.provider]}…`}</p>}
        {job.phase === 'succeeded' && <p role="status" className="flex items-center gap-2 text-sm text-success"><Check className="size-4" aria-hidden="true" />Community map updated for {job.skills} skill paths.</p>}
        {job.phase === 'cancelled' && <p role="status" className="text-sm text-muted-foreground">Curator run cancelled.</p>}
        {(error || job.phase === 'failed') && <ErrorText>{error || job.message}</ErrorText>}
        {running && job.phase !== 'saving' && <DialogFooter><Button variant="outline" disabled={busy} onClick={() => request()}>Cancel run</Button></DialogFooter>}
      </DialogContent>
    </Dialog>
  )
}

export function SearchDialog({ open, onOpenChange, skills, onOpenSkill }) {
  const [query, setQuery] = useState('')
  const [grep, setGrep] = useState(null)
  const [morePending, setMorePending] = useState(false)
  const search = query.trim()
  const nameMatches = useMemo(() => {
    const terms = search.toLowerCase().split(/\s+/u).filter(Boolean)
    return terms.length ? skills.filter(skill => terms.every(term => skill.name.toLowerCase().includes(term))) : skills
  }, [search, skills])
  const grepMatches = open && grep?.query === search ? grep : null

  useEffect(() => {
    if (!open || !search) return
    setGrep(null)
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const result = await api(`search?q=${encodeURIComponent(search)}`, { signal: controller.signal })
        if (!controller.signal.aborted) setGrep({ query: search, ...result })
      } catch (error) {
        if (!controller.signal.aborted) setGrep({ query: search, error: error.message })
      }
    }, 170)
    return () => { clearTimeout(timer); controller.abort() }
  }, [open, search])

  function openMatch(item) {
    setQuery('')
    setGrep(null)
    onOpenSkill(item)
  }

  async function loadMore() {
    setMorePending(true)
    const offset = grepMatches.nextOffset
    try {
      const page = await api(`search?q=${encodeURIComponent(search)}&offset=${offset}`)
      setGrep(current => current?.query === search && current.nextOffset === offset ? {
        query: search, ...page, results: [...current.results, ...page.results],
      } : current)
    } catch (error) {
      setGrep(current => current?.query === search ? { ...current, moreError: error.message } : current)
    } finally {
      setMorePending(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={value => { if (!value) { setQuery(''); setGrep(null) } onOpenChange(value) }}>
      <DialogContent className="max-h-[84dvh] grid-rows-[auto_auto_minmax(0,1fr)] overflow-hidden sm:max-w-2xl">
        <DialogHeader><DialogTitle>Find a skill</DialogTitle><DialogDescription>Search skill names and references in installed SKILL.md files.</DialogDescription></DialogHeader>
        <label className="relative"><Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input autoFocus type="search" maxLength={160} value={query} onChange={event => setQuery(event.target.value)} onKeyDown={event => {
            const match = nameMatches[0] ?? grepMatches?.results?.[0]
            if (event.key === 'Enter' && match) openMatch(match)
          }} aria-label="Search skills" placeholder="Search skills…" className="pl-9" />
        </label>
        <div className="min-h-0 space-y-4 overflow-auto">
          <section aria-labelledby="search-name-heading">
            <h3 id="search-name-heading" className="px-2.5 pb-1 text-sm font-bold">{search ? 'Name matches' : 'Installed skills'}</h3>
            {nameMatches.length ? <ul>{nameMatches.slice(0, 50).map(skill => <SkillRow key={skill.id} skill={skill} showPath onOpen={openMatch} />)}</ul>
              : <p className="px-2.5 text-xs text-muted-foreground">No matching names.</p>}
            {nameMatches.length > 50 && <p className="px-2.5 text-xs text-muted-foreground">Showing 50 of {nameMatches.length} skills.</p>}
          </section>
          {search && <section aria-labelledby="search-grep-heading" className="border-t pt-3">
            <h3 id="search-grep-heading" className="px-2.5 pb-1 text-sm font-bold">Grep matches</h3>
            {!grepMatches ? <p role="status" className="px-2.5 text-xs text-muted-foreground">Searching skill content…</p>
              : grepMatches.error ? <ErrorText>{grepMatches.error}</ErrorText>
                : grepMatches.results.length ? <ul>{grepMatches.results.map(skill => <SkillRow key={skill.id} skill={skill} showPath excerpt={skill.line ? `Line ${skill.line} · ${skill.excerpt}` : skill.excerpt} onOpen={openMatch} />)}</ul>
                  : <p role="status" className="px-2.5 text-xs text-muted-foreground">No matching lines in SKILL.md files.</p>}
            {grepMatches?.moreError && <ErrorText>{grepMatches.moreError}</ErrorText>}
            {grepMatches?.hasMore && <Button type="button" variant="outline" size="sm" disabled={morePending} onClick={loadMore}>{morePending ? 'Searching…' : 'Show more grep matches'}</Button>}
          </section>}
        </div>
      </DialogContent>
    </Dialog>
  )
}

function SkillDetail({ skill }) {
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [raw, setRaw] = useState(false)
  const [copied, setCopied] = useState(false)
  const { id } = skill

  useEffect(() => {
    const controller = new AbortController()
    api(`skill?id=${encodeURIComponent(id)}`, { signal: controller.signal }).then(setResult).catch(failure => {
      if (!controller.signal.aborted) setError(failure.message)
    })
    return () => controller.abort()
  }, [id])

  return (
    <>
      <DialogHeader className="min-w-0 pr-10 text-left">
        <SourceBadge source={skill.source} />
        <DialogTitle className="font-title text-2xl leading-tight font-bold wrap-anywhere sm:text-[28px]">{skill.name}</DialogTitle>
        <p className="font-mono text-xs leading-5 wrap-anywhere text-muted-foreground">~/{skill.path}</p>
      </DialogHeader>
      <div className="min-h-0 min-w-0 space-y-4 overflow-auto">
        <DialogDescription className="text-[15px] leading-6 wrap-anywhere">
          {(result?.description ?? skill.description) || 'No description provided.'}
        </DialogDescription>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" disabled={!result} aria-pressed={raw} onClick={() => setRaw(value => !value)}><Terminal aria-hidden="true" />{raw ? 'Read Markdown' : 'View source'}</Button>
          <Button variant="ghost" size="sm" onClick={async () => {
            try { await navigator.clipboard.writeText(`~/${skill.path}`); setCopied(true) }
            catch { setError('Could not copy the path. You can select it above.') }
          }}><Copy aria-hidden="true" />{copied ? 'Copied' : 'Copy path'}</Button>
        </div>
        <div className="min-h-24 min-w-0 rounded-xl bg-background p-4 text-sm leading-6 text-muted-foreground sm:p-6">
          {error && <ErrorText>{error}</ErrorText>}
          {result ? <>
            {result.truncated && <p className="mb-3 text-xs text-muted-foreground">Showing the first 512 KB of this file.</p>}
            {raw ? (
              <pre className="font-mono text-xs leading-5 whitespace-pre-wrap wrap-anywhere">{result.markdown}</pre>
            ) : (
              <div className="markdown wrap-anywhere">
                <Suspense fallback={<p role="status">Rendering Markdown…</p>}>
                  <SkillMarkdown>{result.markdown.replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/u, '')}</SkillMarkdown>
                </Suspense>
              </div>
            )}
          </> : !error && <p role="status">Loading SKILL.md…</p>}
        </div>
      </div>
    </>
  )
}

export function SkillDialog({ skill, onClose }) {
  const trigger = useRef(null)

  return (
    <Dialog open={Boolean(skill)} onOpenChange={open => { if (!open) onClose() }}>
      <DialogContent
        className="max-h-[min(84dvh,calc(100dvh-2rem))] grid-rows-[auto_minmax(0,1fr)] gap-5 overflow-hidden rounded-xl border-0 bg-card p-5 sm:max-w-[min(60rem,calc(100%-2rem))] sm:rounded-panel sm:p-10"
        onOpenAutoFocus={() => { trigger.current = document.activeElement }}
        onCloseAutoFocus={event => {
          if (trigger.current instanceof HTMLElement && trigger.current.isConnected) {
            event.preventDefault()
            trigger.current.focus()
          }
        }}
      >
        {skill && <SkillDetail key={skill.id} skill={skill} />}
      </DialogContent>
    </Dialog>
  )
}
