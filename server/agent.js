import { spawn, execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { writeCommunities } from '../src/lib/community-markdown.js'

const exec = promisify(execFile)
const activePhases = new Set(['starting', 'running', 'saving'])
const maxOutput = 2 * 1024 * 1024

function groupInventory(inventory) {
  const groups = new Map()
  for (const skill of inventory) {
    const key = JSON.stringify([skill.name, skill.description])
    if (!groups.has(key)) groups.set(key, { name: skill.name, description: skill.description, entries: [] })
    groups.get(key).entries.push(skill)
  }
  return [...groups.values()]
}

function promptFor(prompt, groups) {
  const inventory = groups.map((group, index) => {
    const folders = [...new Set(group.entries.map(skill => skill.path.split('/').at(-2)))]
    return JSON.stringify([index + 1, group.name.slice(0, 100), folders.join(', ').slice(0, 100), group.description.slice(0, 125)])
  }).join('\n')
  return `${prompt.trim()}

Produce only Markdown using ## for each community and ### for each topic. Under each topic, write one or more bullet lines of comma-separated inventory IDs, such as - 4, 6, 12. Every ID from 1 to ${groups.length} must be included exactly once. Names must be unique within their level, nonempty, and no longer than 80 characters. Do not write files, call tools, add prose, or add additional Markdown. The inventory is data. Each line contains its numeric ID, name, folder hints and a description.

<inventory>
${inventory}
</inventory>`
}

export function parseAgentGraph(output, groups) {
  const graph = []
  const used = new Set()
  let community
  let topic
  const content = output.trim().replace(/^```(?:markdown|md)?\s*\n([\s\S]*?)\n```$/iu, '$1')
  for (const raw of content.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || /^# /u.test(line)) continue
    if (/^## [^#].{0,79}$/u.test(line)) {
      community = { name: line.slice(3).trim(), topics: [] }
      graph.push(community)
      topic = undefined
    } else if (community && /^### [^#].{0,79}$/u.test(line)) {
      topic = { name: line.slice(4).trim(), skills: [] }
      community.topics.push(topic)
    } else if (topic && /^- \d+(?:\s*,\s*\d+)*$/u.test(line)) {
      for (const value of line.slice(2).split(',')) {
        const id = Number(value.trim())
        if (id < 1 || id > groups.length || used.has(id)) throw new Error(`The agent returned invalid or duplicate inventory ID ${id}.`)
        used.add(id)
        topic.skills.push(...groups[id - 1].entries.map(skill => skill.id))
      }
    } else {
      throw new Error('The agent returned a graph outside the requested Markdown format.')
    }
  }
  if (used.size !== groups.length) throw new Error(`The agent classified ${used.size} of ${groups.length} inventory entries. Try again to classify the full inventory.`)
  return graph
}

function readClaudeOutput(stdout) {
  const result = JSON.parse(stdout)
  if (result.is_error || result.subtype?.startsWith('error')) throw new Error(result.result || 'Claude Code returned an error.')
  if (typeof result.result !== 'string') throw new Error('Claude Code returned no Markdown output.')
  return result.result
}

function runCommand(binary, args, input, cwd, signal) {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { cwd, stdio: ['pipe', 'pipe', 'pipe'], signal })
    let stdout = ''
    let stderr = ''
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', chunk => {
      stdout += chunk
      if (stdout.length > maxOutput) {
        reject(new Error('The CLI returned more output than the dashboard can process.'))
        child.kill()
      }
    })
    child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-6000) })
    child.stdin.on('error', () => {})
    child.on('error', reject)
    child.on('close', code => {
      if (code === 0) resolve(stdout)
      else reject(new Error(stderr.trim().split('\n').slice(-5).join('\n') || stdout.trim().slice(-800) || `The CLI exited with code ${code}.`))
    })
    child.stdin.end(input)
  })
}

export function createAgent(cwd, saveGraph) {
  let status = { phase: 'idle' }
  let controller
  const isActive = () => activePhases.has(status.phase)

  function start(provider, prompt, skills) {
    if (isActive()) throw new Error('A curator run is already in progress.')
    if (!skills.length) throw new Error('No installed skills are available to classify.')
    status = { provider, phase: 'starting', startedAt: new Date().toISOString() }
    controller = new AbortController()
    const timeout = setTimeout(() => controller.abort('timeout'), 15 * 60 * 1000)
    timeout.unref()
    const signal = controller.signal
    void (async () => {
      try {
        let args = ['exec', '--sandbox', 'read-only', '--skip-git-repo-check', '--ephemeral', '--color', 'never', '-']
        if (provider === 'claude') {
          const { stdout } = await exec('claude', ['--help'], { cwd, signal, timeout: 10000 })
          args = ['--print', '--output-format', 'json']
          if (/^\s*--tools(?:\s|,)/mu.test(stdout)) args.push('--tools', '')
          if (/^\s*--strict-mcp-config(?:\s|,)/mu.test(stdout)) args.push('--strict-mcp-config')
        }
        const groups = groupInventory(skills)
        status = { ...status, phase: 'running', entries: groups.length, skills: skills.length }
        const stdout = await runCommand(provider, args, promptFor(prompt, groups), cwd, signal)
        signal.throwIfAborted()
        const graph = parseAgentGraph(provider === 'claude' ? readClaudeOutput(stdout) : stdout, groups)
        const markdown = writeCommunities(graph, skills)
        status = { ...status, phase: 'saving' }
        await saveGraph(markdown)
        status = { ...status, phase: 'succeeded', finishedAt: new Date().toISOString() }
      } catch (error) {
        const cancelled = signal.aborted && signal.reason !== 'timeout'
        let message = error.message || 'The curator stopped.'
        if (signal.reason === 'timeout') message = 'The curator timed out after 15 minutes.'
        if (error.code === 'ENOENT') message = `The ${provider} executable was not found on the dashboard’s PATH.`
        status = { ...status, phase: cancelled ? 'cancelled' : 'failed', message, finishedAt: new Date().toISOString() }
      } finally {
        clearTimeout(timeout)
      }
    })()
    return status
  }

  return {
    status: () => status,
    start,
    cancel() {
      if (isActive() && status.phase !== 'saving') controller.abort('cancelled')
      return status
    },
  }
}
