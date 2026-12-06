import { readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { randomUUID, createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { parseCommunities, updateCommunityNode } from '../src/lib/community-markdown.js'
import { createAgent } from './agent.js'
import { publicSkill, readDocument, scanSkills } from './scanner.js'
import { searchSkillContents } from './skill-search.js'
import { createMcpManager } from './mcp.js'

const project = fileURLToPath(new URL('../', import.meta.url))
const promptPath = fileURLToPath(new URL('../data/agent.md', import.meta.url))
const defaultPromptPath = fileURLToPath(new URL('../data/agent.default.md', import.meta.url))
const graphPath = fileURLToPath(new URL('../data/communities.md', import.meta.url))
const maxBody = 128 * 1024

function send(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-origin',
  })
  res.end(JSON.stringify(data))
}

function errorWithStatus(status, message) {
  return Object.assign(new Error(message), { status })
}

async function readJson(req) {
  if (!/^application\/json(?:;|$)/iu.test(req.headers['content-type'] ?? '')) {
    throw errorWithStatus(415, 'Send an application/json body.')
  }
  let length = 0
  const chunks = []
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    length += chunk.length
    if (length > maxBody) {
      req.resume()
      throw errorWithStatus(413, 'The request is too large.')
    }
    chunks.push(chunk)
  }
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error()
    return parsed
  } catch {
    throw errorWithStatus(400, 'The request body must be a JSON object.')
  }
}

function isLocalRequest(req) {
  const host = req.headers.host ?? ''
  if (!/^(?:127\.0\.0\.1|localhost)(?::\d+)?$/u.test(host)) return false
  const origin = req.headers.origin
  if (origin && origin !== `http://${host}`) return false
  const fetchSite = req.headers['sec-fetch-site']
  return !fetchSite || fetchSite === 'same-origin' || fetchSite === 'none'
}

async function atomicWrite(file, text) {
  const temporary = `${file}.${randomUUID()}.tmp`
  try {
    await writeFile(temporary, text, { flag: 'wx' })
    await rename(temporary, file)
  } finally {
    await unlink(temporary).catch(() => {})
  }
}

async function promptState() {
  const markdown = await readFile(promptPath, 'utf8').catch(error => {
    if (error.code === 'ENOENT') return readFile(defaultPromptPath, 'utf8')
    throw error
  })
  return { markdown, revision: revisionFor(markdown) }
}

function revisionFor(markdown) {
  return createHash('sha256').update(markdown).digest('hex')
}

async function readGraph() {
  try {
    return await readFile(graphPath, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return '# Skill communities\n'
    throw error
  }
}

export function createApi({ signal, mcp = createMcpManager({ project }) } = {}) {
  let inventory
  let scan
  let graphAtStart
  let promptWrite = Promise.resolve()
  let graphWrite = Promise.resolve()

  function saveGraph(revision, update) {
    const save = graphWrite.then(async () => {
      const current = await readGraph()
      if (revisionFor(current) !== revision) throw errorWithStatus(409, 'The graph changed on disk. Reload the graph and try again.')
      const markdown = update(current)
      if (markdown !== current) await atomicWrite(graphPath, markdown)
      return { markdown, graphRevision: revisionFor(markdown) }
    })
    graphWrite = save.catch(() => {})
    return save
  }

  const agent = createAgent(project, markdown => {
    return saveGraph(revisionFor(graphAtStart), () => markdown)
  })
  signal?.addEventListener('abort', () => agent.cancel(), { once: true })

  function catalog(refresh = false) {
    if (inventory && !refresh && !scan) return Promise.resolve(inventory)
    if (!scan) {
      scan = scanSkills().then(result => {
        inventory = result
        return result
      }).finally(() => { scan = undefined })
    }
    return scan
  }

  return async function localApi(req, res, next) {
    if (!/^\/api(?:\/|\?|$)/u.test(req.url ?? '')) return next()
    if (!isLocalRequest(req)) return send(res, 403, { error: 'The skill dashboard only accepts same-origin local requests.' })
    const url = new URL(req.url, 'http://localhost')
    const route = `${req.method} ${url.pathname}`
    try {
      if (route === 'GET /api/catalog') {
        const result = await catalog(url.searchParams.get('refresh') === '1')
        const markdown = await readGraph()
        let graphError
        try {
          parseCommunities(markdown)
        } catch (error) {
          graphError = error.message
        }
        return send(res, 200, { ...result, skills: result.skills.map(publicSkill), markdown, graphRevision: revisionFor(markdown), graphError })
      }
      if (route === 'GET /api/skill') {
        const skill = (await catalog()).skills.find(item => item.id === url.searchParams.get('id'))
        if (!skill) throw errorWithStatus(404, 'This skill is missing from the current inventory.')
        return send(res, 200, { ...publicSkill(skill), ...await readDocument(skill.physical) })
      }
      if (route === 'GET /api/mcp') return send(res, 200, await mcp.list())
      if (route === 'PUT /api/mcp') {
        const { id, enabled, revision } = await readJson(req)
        if (typeof id !== 'string' || typeof enabled !== 'boolean' || typeof revision !== 'string') {
          throw errorWithStatus(400, 'Choose a configured MCP server and its new state.')
        }
        return send(res, 200, await mcp.setEnabled(id, enabled, revision))
      }
      if (route === 'GET /api/search') {
        const query = url.searchParams.get('q')?.trim() ?? ''
        const offset = Number(url.searchParams.get('offset') ?? 0)
        if (!query || query.length > 160 || /[\r\n\0]/u.test(query) || !Number.isSafeInteger(offset) || offset < 0) {
          throw errorWithStatus(400, 'Enter a single-line search of up to 160 characters.')
        }
        const controller = new AbortController()
        const abort = () => controller.abort()
        res.once('close', abort)
        try {
          const result = await searchSkillContents((await catalog()).skills, query, controller.signal, offset)
          if (!res.destroyed) return send(res, 200, result)
          return
        } catch {
          if (controller.signal.aborted) return
          throw errorWithStatus(500, 'Grep could not search the installed skill files.')
        } finally {
          res.removeListener('close', abort)
        }
      }
      if (route === 'PUT /api/graph-node') {
        const { id, name, description, revision } = await readJson(req)
        if ([id, name, description, revision].some(value => typeof value !== 'string') || description.length > 2000) {
          throw errorWithStatus(400, 'Enter a valid name and a description of up to 2,000 characters.')
        }
        const updated = await saveGraph(revision, markdown => {
          try {
            return updateCommunityNode(markdown, id, name.trim(), description.trim().replace(/\r\n?/gu, '\n'))
          } catch (error) {
            throw errorWithStatus(400, error.message)
          }
        })
        return send(res, 200, updated)
      }
      if (route === 'GET /api/prompt') return send(res, 200, await promptState())
      if (route === 'PUT /api/prompt') {
        const { markdown, revision } = await readJson(req)
        if (typeof markdown !== 'string' || !markdown.trim() || Buffer.byteLength(markdown) > 24 * 1024) {
          throw errorWithStatus(400, 'Enter a Markdown prompt between 1 byte and 24 KB.')
        }
        const save = promptWrite.then(async () => {
          if ((await promptState()).revision !== revision) throw errorWithStatus(409, 'The prompt changed on disk. Reload it before saving your edits.')
          await atomicWrite(promptPath, markdown.endsWith('\n') ? markdown : `${markdown}\n`)
          return promptState()
        })
        promptWrite = save.catch(() => {})
        return send(res, 200, await save)
      }
      if (route === 'GET /api/agent') return send(res, 200, agent.status())
      if (route === 'POST /api/agent') {
        const { provider } = await readJson(req)
        if (provider !== 'codex' && provider !== 'claude') throw errorWithStatus(400, 'Choose Codex or Claude Code.')
        const [result, { markdown }, currentGraph] = await Promise.all([catalog(), promptState(), readGraph()])
        if (['starting', 'running', 'saving'].includes(agent.status().phase)) throw errorWithStatus(409, 'A curator run is already in progress.')
        if (!result.skills.length) throw errorWithStatus(422, 'No installed skills are available to classify.')
        graphAtStart = currentGraph
        return send(res, 202, agent.start(provider, markdown, result.skills))
      }
      if (route === 'POST /api/agent/cancel') {
        await readJson(req)
        return send(res, 200, agent.cancel())
      }
      return send(res, 404, { error: 'This endpoint does not exist.' })
    } catch (error) {
      return send(res, error.status ?? (error.code === 'ENOENT' ? 404 : 500), { error: error.message || 'The local request failed.' })
    }
  }
}
