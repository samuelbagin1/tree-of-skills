import { createHash, randomUUID } from 'node:crypto'
import { readFile, readdir, realpath, rename, stat, unlink, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'
import jsonc from 'jsonc-parser'
import { readToml, setTomlEnabled } from './mcp-toml.js'

const object = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {}
const entries = value => Object.entries(object(value))
const own = (value, key) => Object.hasOwn(object(value), key) ? value[key] : undefined
const list = value => Array.isArray(value) ? value : []
const missing = error => ['ENOENT', 'ENOTDIR'].includes(error.code)
const revision = text => createHash('sha256').update(text).digest('hex')
const locale = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })

function problem(status, message) {
  return Object.assign(new Error(message), { status })
}

async function openConfig(file, parse) {
  try {
    const target = await realpath(file)
    const info = await stat(target)
    if (!info.isFile()) throw new Error('Not a regular file.')
    const text = await readFile(target, 'utf8')
    const data = parse(text)
    if (object(data) !== data) throw new Error('Configuration must be an object.')
    return { file, target, info, text, data }
  } catch (error) {
    if (missing(error)) return null
    throw error
  }
}

async function replaceConfig(config, updated) {
  if (!config.info) {
    await writeFile(config.file, updated, { mode: 0o600, flag: 'wx' }).catch(error => {
      if (error.code === 'EEXIST') throw problem(409, 'The configuration changed on disk. Reload the server list and try again.')
      throw error
    })
    return
  }
  const temp = path.join(path.dirname(config.target), `.tree-of-skills-${randomUUID()}.tmp`)
  try {
    await writeFile(temp, updated, { mode: config.info.mode & 0o777, flag: 'wx' })
    const currentTarget = await realpath(config.file)
    const current = await stat(currentTarget)
    if (currentTarget !== config.target || current.ino !== config.info.ino || current.dev !== config.info.dev || await readFile(currentTarget, 'utf8') !== config.text) {
      throw problem(409, 'The configuration changed on disk. Reload the server list and try again.')
    }
    await rename(temp, config.target)
  } finally {
    await unlink(temp).catch(() => {})
  }
}

async function pluginServers(directory, provider) {
  const manifest = await openConfig(path.join(directory, `.${provider}-plugin`, 'plugin.json'), JSON.parse)
  const declared = manifest?.data.mcpServers
  if (declared && typeof declared === 'object' && !Array.isArray(declared)) return declared
  const root = await realpath(directory)
  const requested = path.resolve(root, typeof declared === 'string' ? declared : '.mcp.json')
  if (!requested.startsWith(root + path.sep)) return {}
  const target = await realpath(requested).catch(error => { if (!missing(error)) throw error })
  if (!target?.startsWith(root + path.sep)) return {}
  const config = await openConfig(target, JSON.parse)
  return config?.data.mcpServers ?? config?.data
}

async function latestCodexPlugin(cache, id) {
  const [name, marketplace, extra] = id.split('@')
  const safe = value => /^[\w.-]+$/u.test(value ?? '') && value !== '.' && value !== '..'
  if (!safe(name) || !safe(marketplace) || extra !== undefined) return null
  const root = path.join(cache, marketplace, name)
  const versions = await readdir(root, { withFileTypes: true }).catch(error => { if (missing(error)) return []; throw error })
  const current = versions.filter(entry => entry.isDirectory() || entry.isSymbolicLink())
    .sort((a, b) => locale.compare(b.name, a.name))[0]
  return current ? path.join(root, current.name) : null
}

function serverTransport(server) {
  if (['stdio', 'http', 'sse'].includes(server.type)) return server.type
  if (typeof server.command === 'string') return 'stdio'
  if (typeof server.url === 'string') return 'http'
  return 'configured'
}

function settingsPatch(text, project, name, enabled) {
  const settings = JSON.parse(text)
  const current = own(settings.projects, project)
  const disabled = own(current, 'disabledMcpServers')
  if (disabled !== undefined && !Array.isArray(disabled)) throw problem(422, 'The Claude Code project preference has an invalid format.')
  const next = enabled ? list(disabled).filter(server => server !== name) : [...list(disabled), name]
  const newline = text.includes('\r\n') ? '\r\n' : '\n'
  const sample = text.match(/\n([ \t]+)"/u)?.[1] ?? '  '
  const edits = jsonc.modify(text, ['projects', project, 'disabledMcpServers'], next, {
    formattingOptions: { insertSpaces: !sample.includes('\t'), tabSize: sample.length, eol: newline },
  })
  return jsonc.applyEdits(text, edits)
}

export function createMcpManager({ project, home = homedir(), codexHome, claudeHome, claudeConfig }) {
  const workspace = path.resolve(project)
  const codex = path.resolve(codexHome ?? process.env.CODEX_HOME ?? path.join(home, '.codex'))
  const claude = path.resolve(claudeHome ?? process.env.CLAUDE_CONFIG_DIR ?? path.join(home, '.claude'))
  const profiles = path.resolve(claudeConfig ?? (process.env.CLAUDE_CONFIG_DIR ? path.join(claude, '.claude.json') : path.join(home, '.claude.json')))
  const projectClaudeFile = path.join(workspace, '.mcp.json')
  const projectCodexFile = path.join(workspace, '.codex', 'config.toml')
  const codexFile = path.join(codex, 'config.toml')
  let writes = Promise.resolve()

  const displayPath = file => file.startsWith(home + path.sep) ? `~/${path.relative(home, file)}` : file

  async function inventory() {
    const records = new Map()
    const warnings = new Set()
    async function read(file, parse = JSON.parse) {
      try { return await openConfig(file, parse) }
      catch { warnings.add(`Could not read ${displayPath(file)}.`); return null }
    }
    const [codexUser, codexProject, claudeProfile, claudeProject, claudeSettings, claudePlugins] = await Promise.all([
      read(codexFile, readToml), codexFile === projectCodexFile ? null : read(projectCodexFile, readToml),
      read(profiles), read(projectClaudeFile), read(path.join(claude, 'settings.json')), read(path.join(claude, 'plugins', 'installed_plugins.json')),
    ])

    function add({ provider, scope, name, server, config, definition = config?.file, plugin, enabled, settingPath, prefKey = name }) {
      if (!name || !server || typeof server !== 'object' || Array.isArray(server) || !config) return
      const id = `mcp:${[provider, scope, plugin ?? '', name].map(encodeURIComponent).join(':')}`
      records.set(id, {
        config, settingPath, prefKey,
        display: { id, provider, scope, name, plugin, transport: serverTransport(server), config: displayPath(config.file), definition: displayPath(definition), enabled,
          revision: revision(config.text) },
      })
    }

    for (const [scope, config] of [['user', codexUser], ['project', codexProject]]) {
      for (const [name, server] of entries(config?.data.mcp_servers)) {
        add({ provider: 'codex', scope, name, server, config, settingPath: ['mcp_servers', name], enabled: server?.enabled !== false })
      }
    }
    await Promise.all(entries(codexUser?.data.plugins).map(async ([plugin, settings]) => {
      if (settings?.enabled === false) return
      try {
        const directory = await latestCodexPlugin(path.join(codex, 'plugins', 'cache'), plugin)
        if (!directory) return
        for (const [name, server] of entries(await pluginServers(directory, 'codex'))) {
          const enabled = own(settings?.mcp_servers, name)?.enabled ?? server?.enabled ?? true
          add({ provider: 'codex', scope: 'plugin', name, server, config: codexUser, plugin,
            settingPath: ['plugins', plugin, 'mcp_servers', name], enabled: enabled !== false })
        }
      } catch { warnings.add(`Could not read MCP definitions for Codex plugin ${plugin}.`) }
    }))

    const local = own(claudeProfile?.data.projects, workspace)
    const claudePreferences = claudeProfile ?? (!warnings.has(`Could not read ${displayPath(profiles)}.`) ? { file: profiles, text: '{}\n' } : null)
    const disabled = new Set(list(local?.disabledMcpServers))
    const claudeScopes = new Map()
    for (const [scope, config, definitions] of [
      ['user', claudeProfile, claudeProfile?.data.mcpServers], ['project', claudeProject, claudeProject?.data.mcpServers], ['local', claudeProfile, local?.mcpServers],
    ]) {
      for (const [name, server] of entries(definitions)) claudeScopes.set(name, { scope, server, definition: config.file })
    }
    for (const [name, row] of claudeScopes) {
      add({ ...row, name, provider: 'claude', config: claudePreferences, enabled: !disabled.has(name) })
    }
    await Promise.all(entries(claudePlugins?.data.plugins).map(async ([plugin, installs]) => {
      if (own(claudeSettings?.data.enabledPlugins, plugin) !== true) return
      const candidates = list(installs)
      const install = candidates.find(item => item?.projectPath === workspace) ?? candidates.find(item => item?.scope === 'user')
      if (!path.isAbsolute(install?.installPath ?? '')) return
      try {
        for (const [name, server] of entries(await pluginServers(install.installPath, 'claude'))) {
          const prefKey = `plugin:${plugin.split('@')[0]}:${name}`
          add({ provider: 'claude', scope: 'plugin', name, server, config: claudePreferences, definition: install.installPath, plugin, prefKey, enabled: !disabled.has(prefKey) })
        }
      } catch { warnings.add(`Could not read MCP definitions for Claude Code plugin ${plugin}.`) }
    }))
    return { records, warnings: [...warnings].sort() }
  }

  return {
    async list() {
      const { records, warnings } = await inventory()
      const servers = [...records.values()].map(item => item.display)
        .sort((a, b) => locale.compare(a.provider, b.provider) || locale.compare(a.name, b.name) || locale.compare(a.scope, b.scope))
      return { servers, warnings }
    },
    setEnabled(id, enabled, expected) {
      const operation = writes.then(async () => {
        const { records } = await inventory()
        const row = records.get(id)
        if (!row) throw problem(404, 'This MCP server is no longer in the local configuration.')
        if (row.display.revision !== expected) throw problem(409, 'The configuration changed on disk. Reload the server list and try again.')
        if (row.display.enabled !== enabled) {
          const updated = row.display.provider === 'codex'
            ? setTomlEnabled(row.config.text, row.settingPath, enabled)
            : settingsPatch(row.config.text, workspace, row.prefKey, enabled)
          try { (row.display.provider === 'codex' ? readToml : JSON.parse)(updated) }
          catch { throw problem(422, 'The update could not be written as valid configuration.') }
          await replaceConfig(row.config, updated).catch(error => {
            if (error.status) throw error
            throw problem(500, `Could not write ${row.display.config}. Check its permissions and try again.`)
          })
        }
        return this.list()
      })
      writes = operation.catch(() => {})
      return operation
    },
  }
}
