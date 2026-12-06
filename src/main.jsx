import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Tabs, TabsList, TabsPanel, TabsTab } from '@ui-sdk/react/tabs'
import { CircleAlert, FolderTree, GitFork, LoaderCircle, Network, RefreshCw, Search, Settings2, Terminal } from 'lucide-react'
import '@fontsource-variable/geist/wght.css'
import '@fontsource-variable/geist-mono/wght.css'
import '@/index.css'
import { AgentDialog, SearchDialog, SettingsDialog, SkillDialog, activeRun } from '@/components/dialogs'
import { CommunityView } from '@/components/community-view'
import { FilesystemView } from '@/components/filesystem-view'
import { SourceMark } from '@/components/skill-row'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { parseCommunities, resolveCommunities } from '@/lib/community-markdown'
import { cn } from '@/lib/utils'

const empty = { tree: [], skills: [], warnings: [], markdown: '' }

function App() {
  const [catalog, setCatalog] = useState(null)
  const [loading, setLoading] = useState(true)
  const [problem, setProblem] = useState('')
  const [modal, setModal] = useState(null)
  const [skill, setSkill] = useState(null)
  const [job, setJob] = useState({ phase: 'idle' })
  const refreshId = useRef(0)
  const { tree, skills, warnings, markdown, graphError, scannedAt } = catalog ?? empty
  const groups = useMemo(() => resolveCommunities(graphError ? [] : parseCommunities(markdown), skills), [markdown, skills, graphError])
  const counts = useMemo(() => {
    const folders = { '.codex': 0, '.claude': 0, '.agents': 0 }
    for (const item of skills) folders[item.path.split('/', 1)[0]]++
    return folders
  }, [skills])
  const running = activeRun(job)

  const refresh = useCallback(async (rescan = true) => {
    const requestId = ++refreshId.current
    setLoading(true)
    setProblem('')
    try {
      const result = await api(`catalog${rescan ? '?refresh=1' : ''}`)
      if (requestId === refreshId.current) setCatalog(result)
    } catch (error) {
      if (requestId === refreshId.current) setProblem(error.message)
    } finally {
      if (requestId === refreshId.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
    const controller = new AbortController()
    api('agent', { signal: controller.signal }).then(setJob).catch(() => {})
    return () => controller.abort()
  }, [refresh])

  useEffect(() => {
    if (!running) return
    let cancelled = false
    let timer
    const controller = new AbortController()
    async function poll() {
      try {
        const result = await api('agent', { signal: controller.signal })
        if (cancelled) return
        setJob(result)
        if (result.phase === 'succeeded') void refresh(false)
        if (!activeRun(result)) return
      } catch {
        if (cancelled) return
      }
      timer = setTimeout(poll, 1200)
    }
    timer = setTimeout(poll, 500)
    return () => { cancelled = true; controller.abort(); clearTimeout(timer) }
  }, [running, refresh])

  useEffect(() => {
    function shortcut(event) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && !modal && !skill) {
        event.preventDefault()
        setModal('search')
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [modal, skill])

  const openSkill = item => { setModal(null); setSkill(item) }
  const openAgent = () => setModal('agent')
  const closeModal = open => { if (!open) setModal(null) }
  const date = scannedAt && new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(scannedAt))
  const pageState = !catalog && (loading ? <div role="status" className="flex min-h-64 items-center justify-center gap-2 text-sm text-muted-foreground"><LoaderCircle aria-hidden="true" className="size-4 animate-spin text-primary" /> Indexing local skill folders…</div> : null)

  return (
    <>
      <header className="flex min-h-[65px] items-center justify-between gap-3 border-b bg-[#14151d] px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-[#8e78ce]/50 bg-[#282039] text-[#cbb5ff]"><GitFork aria-hidden="true" className="size-[17px] rotate-180" /></span>
          <span className="truncate text-[15px] font-semibold tracking-[-0.035em]">Tree of Skills</span>
        </div>
        <div className="flex shrink-0 items-center gap-2.5 sm:gap-3.5">
          <span className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:flex"><span className="size-1.5 rounded-full bg-[#81d8ad] shadow-[0_0_8px_#81d8ad70]" />Local workspace</span>
          <Button variant="outline" size="sm" className="gap-2 border-border bg-background/45 text-muted-foreground hover:text-foreground" aria-label="Find a skill" onClick={() => setModal('search')} disabled={!catalog}>
            <Search /><span className="hidden sm:inline">Find a skill</span><kbd className="hidden rounded-sm border px-1 py-0.5 font-mono text-[9px] leading-none sm:inline">⌘K</kbd>
          </Button>
          <Button variant="ghost" size="icon-sm" onClick={() => void refresh()} disabled={loading} aria-label="Rescan installed skills" title="Rescan installed skills"><RefreshCw className={cn('text-muted-foreground', loading && 'animate-spin')} /></Button>
        </div>
      </header>

      <Tabs defaultValue="communities" orientation="vertical" className="grid min-h-[calc(100dvh-65px)] grid-cols-[minmax(0,1fr)] items-stretch lg:grid-cols-[217px_minmax(0,1fr)]">
        <aside className="flex min-w-0 flex-col gap-5 border-b bg-[#14151d] px-3 py-3 lg:border-r lg:border-b-0 lg:py-5">
          <div className="flex flex-wrap items-center justify-between gap-2 lg:block">
            <p className="mb-2 hidden px-2.5 text-[10px] font-medium tracking-[0.1em] text-muted-foreground uppercase lg:block">Workspace</p>
            <TabsList aria-label="Workspace views" className="flex flex-wrap gap-1 border-0 bg-transparent p-0 lg:w-full lg:flex-col lg:items-stretch">
              <TabsTab value="communities" className="workspace-tab flex h-9 min-w-0 flex-1 items-center justify-start gap-2.5 rounded-lg border-0 px-2.5 text-[12px] font-medium text-muted-foreground hover:bg-accent hover:text-foreground lg:flex-none"><Network aria-hidden="true" className="size-4 shrink-0" />Communities</TabsTab>
              <TabsTab value="filesystem" className="workspace-tab flex h-9 min-w-0 flex-1 items-center justify-start gap-2.5 rounded-lg border-0 px-2.5 text-[12px] font-medium text-muted-foreground hover:bg-accent hover:text-foreground lg:flex-none"><FolderTree aria-hidden="true" className="size-4 shrink-0" />Filesystem</TabsTab>
            </TabsList>
            <Button variant="ghost" size="sm" className="text-muted-foreground lg:mt-1 lg:h-9 lg:w-full lg:justify-start lg:gap-2.5 lg:px-2.5 lg:text-[12px]" onClick={() => setModal('settings')}><Settings2 /><span className="hidden sm:inline">Settings</span><span className="sr-only sm:hidden">Settings</span></Button>
          </div>
          <div className="hidden border-t pt-4 lg:block">
            <p className="mb-2 px-2.5 text-[10px] font-medium tracking-[0.1em] text-muted-foreground uppercase">Skill sources</p>
            <div className="grid gap-1">
              {[['codex', '.codex'], ['claude', '.claude'], ['codex', '.agents']].map(([source, root]) => (
                <div key={root} className="flex items-center gap-2.5 px-2.5 py-1.5">
                  <SourceMark source={source} className="size-3.5" />
                  <span className="font-mono text-[12px] text-muted-foreground">~/{root}</span>
                  <span className="ml-auto font-mono text-[11px] text-muted-foreground">{catalog ? counts[root].toLocaleString() : '—'}</span>
                </div>
              ))}
            </div>
          </div>
          {(running || ['succeeded', 'failed'].includes(job.phase)) && <Button variant="outline" size="sm" onClick={openAgent} className="w-fit justify-start bg-background/50 text-xs text-muted-foreground lg:mt-auto lg:w-full"><Terminal />{running ? 'Curator running…' : job.phase === 'failed' ? 'Curator failed' : 'Curator finished'}</Button>}
        </aside>

        <main className="min-w-0 bg-background px-4 py-6 sm:px-6 lg:px-7 lg:py-7 xl:px-8">
          <div className="mx-auto max-w-[1500px]">
            {problem && <p role="alert" className="mb-4 flex items-center gap-2 rounded-lg border border-destructive/35 bg-destructive/10 p-3 text-sm text-destructive"><CircleAlert aria-hidden="true" className="size-4 shrink-0" />{problem}<Button size="sm" variant="outline" className="ml-auto" onClick={() => void refresh()}>Retry</Button></p>}
            <TabsPanel value="communities" keepMounted className="outline-none">
              {catalog ? <CommunityView {...{ groups, skills, graphError }} onOpenSkill={openSkill} onRun={openAgent} /> : pageState}
            </TabsPanel>
            <TabsPanel value="filesystem" keepMounted className="outline-none">
              {catalog ? <FilesystemView {...{ tree, skills, warnings }} onOpenSkill={openSkill} /> : pageState}
            </TabsPanel>
            {catalog && <footer className="mt-3.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-muted-foreground">
              <span>{skills.length.toLocaleString()} indexed skill paths</span>
              <span>{loading ? 'Scanning…' : `Scanned at ${date}`}</span>
            </footer>}
          </div>
        </main>
      </Tabs>

      <SearchDialog open={modal === 'search'} onOpenChange={closeModal} {...{ skills }} onOpenSkill={openSkill} />
      <SettingsDialog open={modal === 'settings'} onOpenChange={closeModal} />
      <AgentDialog open={modal === 'agent'} onOpenChange={closeModal} {...{ job }} onUpdate={setJob} />
      <SkillDialog skill={skill} onClose={() => setSkill(null)} />
    </>
  )
}

createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>)
