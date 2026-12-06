const providers = { codex: 'Codex', claude: 'Claude Code' }

export function withMcpBranch(groups, servers) {
  if (!servers.length) return groups
  const topics = Object.entries(providers).flatMap(([provider, name]) => {
    const skills = servers.filter(server => server.provider === provider).map(server => ({ ...server, kind: 'mcp' }))
    return skills.length ? [{ id: `mcp-provider-${provider}`, name, skills }] : []
  })
  return [...groups, { id: 'mcp-servers', name: 'MCP servers', size: servers.length, topics }]
}

export function withMcpFiles(tree, servers) {
  const roots = tree.map(node => ({ ...node, children: [...(node.children ?? [])] }))
  const files = new Map()
  for (const server of servers) {
    for (const label of new Set([server.config, server.definition])) {
      const base = label.split('/').at(-1)
      if (!['.claude.json', '.mcp.json', 'config.toml'].includes(base) && label !== server.config) continue
      if (!files.has(label)) files.set(label, { base, provider: server.provider, ids: [] })
      files.get(label).ids.push(server.id)
    }
  }
  for (const [label, { base, provider, ids }] of files) {
    const location = label.startsWith('~/') ? label.slice(2) : label
    const node = { id: `mcp-file:${label}`, name: base, path: location, displayPath: label, kind: 'file', source: provider, mcpIds: ids }
    const top = roots.find(root => root.path === location.split('/')[0])
    if (top && location.split('/').length === 2) top.children.push(node)
    else roots.push(node)
  }
  return roots
}
