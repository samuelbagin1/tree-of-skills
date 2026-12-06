import { LoaderCircle, Plug } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'

export const mcpProviderNames = { codex: 'Codex', claude: 'Claude Code' }

export function McpSwitch({ server, onToggle, busy }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="min-w-20 shrink-0 justify-end gap-2 px-2.5"
      role="switch"
      aria-label={`${server.name} · ${mcpProviderNames[server.provider]}`}
      aria-checked={server.enabled}
      disabled={Boolean(busy)}
      onClick={() => onToggle(server)}
    >
      <span className="text-xs">{server.enabled ? 'On' : 'Off'}</span>
      <span aria-hidden="true" className={cn('relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors', server.enabled ? 'border-primary bg-primary' : 'border-border bg-muted')}>
        <span className={cn('size-3 rounded-full bg-foreground transition-transform motion-reduce:transition-none', server.enabled ? 'translate-x-5' : 'translate-x-1')} />
        {busy === server.id && <LoaderCircle className="absolute inset-0 m-auto size-3 animate-spin" />}
      </span>
    </Button>
  )
}

export function McpServerList({ servers, onToggle, busy }) {
  return (
    <ul className="divide-y divide-border/60" aria-label="MCP servers">
      {servers.map(server => (
        <li key={server.id} className="flex min-w-0 items-center justify-between gap-2 py-2.5">
          <div className="flex min-w-0 items-start gap-2.5">
            <Plug className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-sm font-bold wrap-anywhere">{server.name}</p>
              <p className="mt-0.5 text-xs wrap-anywhere text-muted-foreground">{mcpProviderNames[server.provider]} · {server.plugin ?? server.scope} · {server.transport}</p>
            </div>
          </div>
          <McpSwitch {...{ server, onToggle, busy }} />
        </li>
      ))}
    </ul>
  )
}

export function McpPreview({ server, onToggle, busy, error }) {
  return (
    <div className="space-y-4">
      <div className="flex min-w-0 items-start justify-between gap-2">
        <h2 className="flex min-w-0 items-start gap-2 font-title text-lg font-bold wrap-anywhere"><Plug className="mt-1 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />{server.name}</h2>
        <McpSwitch {...{ server, onToggle, busy }} />
      </div>
      <p className="text-sm wrap-anywhere text-muted-foreground">{mcpProviderNames[server.provider]} · {server.plugin ?? server.scope} · {server.transport}</p>
      <p className="font-mono text-xs leading-5 wrap-anywhere text-muted-foreground">{server.config}</p>
      {server.provider === 'claude' && <p className="text-sm text-muted-foreground">The switch applies to this project.</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  )
}

export function McpView({ servers, warnings, onToggle, busy, loading, error }) {
  return (
    <div className="space-y-5 lg:space-y-6">
      <header>
        <h1 className="font-title text-[22px] leading-[1.12] font-bold tracking-[-0.03em] sm:text-[28px] xl:text-[36px]">MCP</h1>
        <p className="mt-3 text-sm text-muted-foreground">Enable or disable configured servers. Start a new CLI session to use the updated settings.</p>
      </header>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {warnings.map(message => <p key={message} className="text-sm text-warning">{message}</p>)}
      {loading && !servers.length && <p role="status" className="text-sm text-muted-foreground">Reading MCP configurations…</p>}
      {!loading && !servers.length && !error && <p className="text-sm text-muted-foreground">No MCP servers are configured for Codex or Claude Code.</p>}
      {Object.entries(mcpProviderNames).map(([provider, name]) => {
        const rows = servers.filter(server => server.provider === provider)
        if (!rows.length) return null
        return <Card key={provider} className="gap-2 border-0 px-7 py-6 sm:px-10">
          <h2 className="font-title text-lg font-bold">{name}</h2>
          {provider === 'claude' && <p className="text-xs text-muted-foreground">Switches apply to this project.</p>}
          <McpServerList servers={rows} {...{ onToggle, busy }} />
        </Card>
      })}
    </div>
  )
}
