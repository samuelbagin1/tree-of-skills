import { StrictMode, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { Tabs, TabsList, TabsPanel, TabsTab } from '@ui-sdk/react/tabs'
import { CircleAlert, FolderTree, LoaderCircle, Network, Plug, RefreshCw, Search, Settings2, Terminal } from 'lucide-react'
import '@/index.css'
import logoUrl from '@/assets/tree-of-skills-logo.png'
import { AgentDialog, SearchDialog, SettingsDialog, SkillDialog, activeRun } from '@/components/dialogs'
import { CommunityView } from '@/components/community-view'
import { FilesystemView } from '@/components/filesystem-view'
import { McpView } from '@/components/mcp-view'
import { SourceMark } from '@/components/skill-row'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { parseCommunities, resolveCommunities } from '@/lib/community-markdown'
import { withMcpBranch, withMcpFiles } from '@/lib/mcp-tree'
import { cn } from '@/lib/utils'

const empty = { tree: [], skills: [], warnings: [], markdown: '' }
const emptyMcp = { servers: [], warnings: [], loading: true, busy: '', error: '' }
const desktopLayout = window.matchMedia('(min-width: 1024px)')
import.meta.glob('./design-system.local/fonts.css', { eager: true })

function subscribeToDesktopLayout(onChange) {
  desktopLayout.addEventListener('change', onChange)
  return () => desktopLayout.removeEventListener('change', onChange)
}

function WorkspaceBrand({ className }) {
  return (
    <div className={cn('flex min-w-0 items-center gap-3', className)}>
      <img src={logoUrl} alt="" width={36} height={36} className="size-9 shrink-0 rounded-lg border border-border object-contain" />
      <span className="sr-only truncate font-title text-[17px] font-bold leading-tight tracking-[-0.03em] lg:not-sr-only">Tree of Skills</span>
    </div>
  )
}

function App() {
  const [catalog, setCatalog] = useState(null)
  const [loading, setLoading] = useState(true)
  const [problem, setProblem] = useState('')
  const [modal, setModal] = useState(null)
  const [skill, setSkill] = useState(null)
  const [job, setJob] = useState({ phase: 'idle' })
  const [mcp, setMcp] = useState(emptyMcp)
  const isDesktop = useSyncExternalStore(subscribeToDesktopLayout, () => desktopLayout.matches)
  const refreshId = useRef(0)
  const mcpRequest = useRef(0)
  const changingMcp = useRef(false)
  const { tree, skills, warnings, markdown, graphError, graphRevision, scannedAt } = catalog ?? empty
  const groups = useMemo(() => resolveCommunities(graphError ? [] : parseCommunities(markdown), skills), [markdown, skills, graphError])
  const graphGroups = useMemo(() => withMcpBranch(groups, mcp.servers), [groups, mcp.servers])
  const filesystem = useMemo(() => withMcpFiles(tree, mcp.servers), [tree, mcp.servers])
  const counts = useMemo(() => {
    const folders = { '.codex': 0, '.claude': 0, '.agents': 0 }
    for (const item of skills) folders[item.path.split('/', 1)[0]]++
    return folders
  }, [skills])
  const running = activeRun(job)

  const loadMcp = useCallback(async () => {
    if (changingMcp.current) return
    const request = ++mcpRequest.current
    try {
      const result = await api('mcp')
      if (request === mcpRequest.current) setMcp({ ...emptyMcp, ...result, loading: false })
    } catch (error) {
      if (request === mcpRequest.current) setMcp(current => ({ ...current, loading: false, error: error.message }))
    }
  }, [])

  async function toggleMcp(server) {
    if (changingMcp.current) return
    changingMcp.current = true
    mcpRequest.current++
    setMcp(current => ({ ...current, busy: server.id, error: '' }))
    try {
      const result = await api('mcp', { method: 'PUT', body: { id: server.id, enabled: !server.enabled, revision: server.revision } })
      setMcp({ ...emptyMcp, ...result, loading: false })
    } catch (error) {
      setMcp(current => ({ ...current, busy: '', error: error.message }))
    } finally {
      changingMcp.current = false
    }
  }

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
    void loadMcp()
    const controller = new AbortController()
    api('agent', { signal: controller.signal }).then(setJob).catch(() => {})
    return () => controller.abort()
  }, [refresh, loadMcp])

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
  async function saveGraphNode(update) {
    const graph = await api('graph-node', { method: 'PUT', body: update })
    setCatalog(current => ({ ...current, ...graph, graphError: undefined }))
  }
  const openAgent = () => setModal('agent')
  const closeModal = open => { if (!open) setModal(null) }
  const date = scannedAt && new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(scannedAt))
  const pageState = !catalog && (loading ? <div role="status" className="flex min-h-64 items-center justify-center gap-2 text-sm text-muted-foreground"><LoaderCircle aria-hidden="true" className="size-4 animate-spin text-primary" /> Indexing local skill folders…</div> : null)

  return (
    <>
      <header className="workspace-navbar">
        <WorkspaceBrand className="lg:hidden" />
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="col-start-2 h-(--ds-search-height) min-h-0 w-full max-w-[632px] justify-self-center justify-start gap-2.5 bg-card pr-3.5 pl-4 text-(length:--ds-search-font-size) text-muted-foreground hover:bg-secondary hover:text-foreground"
          aria-haspopup="dialog"
          onClick={() => setModal('search')}
          disabled={!catalog}
        >
          <Search aria-hidden="true" className="size-(--ds-search-icon-size)" />
          <span>Find a skill</span>
          <kbd aria-hidden="true" className="ml-auto hidden rounded-full bg-secondary px-2 py-0.5 font-mono text-[10px] leading-4 sm:block">⌘K</kbd>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="col-start-3"
          onClick={() => { void refresh(); void loadMcp() }}
          disabled={loading}
          aria-label="Rescan installed skills"
          title="Rescan installed skills"
        >
          <RefreshCw className={cn('text-muted-foreground', loading && 'motion-safe:animate-spin')} />
        </Button>
      </header>

      <Tabs defaultValue="communities" orientation={isDesktop ? 'vertical' : 'horizontal'} className="min-h-dvh">
        <aside className="workspace-sidebar">
          <WorkspaceBrand className="hidden h-(--ds-navbar-height) shrink-0 px-4 lg:flex" />
          <TabsList aria-label="Workspace views" className="flex min-w-0 flex-1 gap-1 overflow-x-auto lg:w-full lg:flex-none lg:flex-col lg:items-stretch">
            <TabsTab value="communities" className="workspace-tab"><Network aria-hidden="true" className="size-4 shrink-0" />Graph</TabsTab>
            <TabsTab value="filesystem" className="workspace-tab"><FolderTree aria-hidden="true" className="size-4 shrink-0" />Filesystem</TabsTab>
            <TabsTab value="mcp" className="workspace-tab"><Plug aria-hidden="true" className="size-4 shrink-0" />MCP</TabsTab>
          </TabsList>
          <div className="hidden px-1 lg:block">
            <h2 className="mb-2 flex items-center justify-between gap-2 px-3 text-xs font-bold">Skill sources <span className="text-[11px] font-medium text-muted-foreground tabular-nums">{skills.length.toLocaleString()}</span></h2>
            <div className="grid gap-1">
              {[['codex', '.codex'], ['claude', '.claude'], ['codex', '.agents']].map(([source, root]) => (
                <div key={root} className="flex items-center gap-2.5 px-3 py-1.5">
                  <SourceMark source={source} className="size-3.5 text-muted-foreground" />
                  <span className="font-mono text-[12px] text-muted-foreground">~/{root}</span>
                  <span className="ml-auto text-[11px] text-muted-foreground tabular-nums">{catalog ? counts[root].toLocaleString() : '—'}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-1 lg:mt-auto lg:ml-0 lg:w-full lg:flex-col lg:items-stretch">
            {(running || ['succeeded', 'failed'].includes(job.phase)) && (
              <Button type="button" variant="ghost" size="sm" onClick={openAgent} className="h-11 min-w-11 px-2 text-muted-foreground lg:justify-start lg:px-4">
                <Terminal />
                <span className="sr-only lg:not-sr-only">{running ? 'Curator running…' : job.phase === 'failed' ? 'Curator failed' : 'Curator finished'}</span>
              </Button>
            )}
            <Button type="button" variant="ghost" size="sm" className="h-11 min-w-11 px-2 text-muted-foreground lg:justify-start lg:px-4" onClick={() => setModal('settings')}>
              <Settings2 />
              <span className="sr-only lg:not-sr-only">Settings</span>
            </Button>
          </div>
        </aside>

        <main className="workspace-main" id="main-content">
          <div className="mx-auto max-w-(--ds-content-max-width)">
            {problem && <p role="alert" className="mb-4 flex items-center gap-2 rounded-lg border border-destructive/35 bg-destructive/10 p-3 text-sm text-destructive"><CircleAlert aria-hidden="true" className="size-4 shrink-0" />{problem}<Button size="sm" variant="outline" className="ml-auto" onClick={() => void refresh()}>Retry</Button></p>}
            <TabsPanel value="communities" keepMounted className="outline-none">
              {catalog ? <CommunityView groups={graphGroups} {...{ skills, graphError, graphRevision, mcp, toggleMcp }} onOpenSkill={openSkill} onSaveNode={saveGraphNode} onRun={openAgent} /> : pageState}
            </TabsPanel>
            <TabsPanel value="filesystem" keepMounted className="outline-none">
              {catalog ? <FilesystemView tree={filesystem} {...{ skills, warnings, mcp, toggleMcp }} onOpenSkill={openSkill} /> : pageState}
            </TabsPanel>
            <TabsPanel value="mcp" className="outline-none"><McpView {...mcp} onToggle={toggleMcp} /></TabsPanel>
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
