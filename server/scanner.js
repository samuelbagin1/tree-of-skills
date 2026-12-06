import { open, readFile, readdir, readlink, realpath, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'
import { parse } from 'yaml'

export const sources = ['codex', 'claude']
const skipped = new Set(['.git', 'node_modules', '.venv', '__pycache__', '.DS_Store'])
const nameOrder = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })
const maxDocumentBytes = 512 * 1024

export async function readDocument(file, limit = maxDocumentBytes) {
  const handle = await open(file, 'r')
  try {
    const buffer = Buffer.alloc(limit + 1)
    let total = 0
    while (total < buffer.length) {
      const { bytesRead } = await handle.read(buffer, total, buffer.length - total, total)
      if (!bytesRead) break
      total += bytesRead
    }
    return { markdown: buffer.subarray(0, Math.min(total, limit)).toString('utf8'), truncated: total > limit }
  } finally {
    await handle.close()
  }
}

function metadata(markdown, fallback) {
  const frontmatter = markdown.match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)
  try {
    const data = frontmatter && parse(frontmatter[1], { maxAliasCount: 0 })
    const name = typeof data?.name === 'string' ? data.name.trim() : ''
    const description = typeof data?.description === 'string' ? data.description.replace(/\s+/g, ' ').trim() : ''
    return { name: name || fallback, description }
  } catch {
    return { name: fallback, description: '' }
  }
}

async function installedSources(home) {
  const agents = path.join(home, '.agents')
  try {
    const lock = JSON.parse(await readFile(path.join(agents, '.skill-lock.json'), 'utf8'))
    const records = await Promise.all(Object.entries(lock.skills ?? {}).map(async ([name, entry]) => {
      const source = entry?.source
      if (path.basename(name) !== name || name === '.' || name === '..' || typeof source !== 'string' || !/^[\w.-]+\/[\w.-]+$/u.test(source)) return null
      const file = await realpath(path.join(agents, 'skills', name, 'SKILL.md')).catch(() => null)
      return file ? [file, source] : null
    }))
    return new Map(records.filter(Boolean))
  } catch {
    return new Map()
  }
}

export async function scanSkills(home = homedir()) {
  const skills = []
  const warnings = new Set()
  const allowedRoots = (await Promise.all(['.codex', '.claude', '.agents/skills'].map(async name => {
    return realpath(path.join(home, name)).catch(() => null)
  }))).filter(Boolean)
  const isAllowed = target => allowedRoots.some(root => target === root || target.startsWith(root + path.sep))

  async function walk(logical, displayPath, source, ancestors, retained = false, hint, mount) {
    const name = path.basename(logical)
    const id = `${source}:${displayPath}`
    let link
    let physical = logical
    let entry = hint
    const allowed = target => isAllowed(target) || Boolean(mount && (target === mount || target.startsWith(mount + path.sep)))
    try {
      if (!entry || entry.isSymbolicLink()) {
        if (entry?.isSymbolicLink()) link = await readlink(logical)
        physical = await realpath(logical)
        entry = await stat(physical)
        if (!allowed(physical)) {
          const marker = entry.isDirectory() && await stat(path.join(physical, 'SKILL.md')).catch(() => null)
          if (marker?.isFile() || (!hint && name === 'skills' && entry.isDirectory())) mount = physical
          else if (entry.isFile() && name === 'SKILL.md') mount = physical
          else return retained ? { id, name, kind: 'link', path: displayPath, link } : null
        }
      }
      if (entry.isFile()) {
        if (name !== 'SKILL.md') return retained ? { id, name, kind: 'file', path: displayPath, link } : null
        const target = await realpath(logical)
        if (!allowed(target)) return null
        const { markdown } = await readDocument(target, 16 * 1024)
        const fallback = path.basename(path.dirname(logical))
        skills.push({ id, source, path: displayPath, ...metadata(markdown, fallback), physical: target })
        return { id, name, kind: 'file', skillId: id, path: displayPath, link }
      }
      if (!entry.isDirectory()) return null
      const directory = await realpath(physical)
      if (!allowed(directory) || ancestors.has(directory)) {
        return retained ? { id, name, kind: 'link', path: displayPath, link } : null
      }
      const entries = (await readdir(logical, { withFileTypes: true })).filter(item => !skipped.has(item.name))
      const showFiles = retained || entries.some(item => item.name === 'SKILL.md')
      const ancestry = new Set([...ancestors, directory])
      const children = []
      for (const item of entries.sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || nameOrder.compare(a.name, b.name))) {
        const child = await walk(path.join(logical, item.name), `${displayPath}/${item.name}`, source, ancestry, showFiles, item, mount)
        if (child) children.push(child)
      }
      const skillId = children.find(child => child.name === 'SKILL.md')?.skillId
      if (!retained && !children.length) return null
      return { id, name, kind: 'directory', path: displayPath, link, skillId, children }
    } catch (error) {
      if (error.code !== 'ENOENT' || hint) warnings.add(`Could not read ${displayPath} (${error.code ?? 'unknown error'}).`)
      return link && retained ? { id, name, kind: 'link', path: displayPath, link } : null
    }
  }

  const tree = await Promise.all(sources.map(async source => {
    const root = `.${source}`
    const directory = path.join(home, root)
    const direct = await walk(path.join(directory, 'skills'), `${root}/skills`, source, new Set(), true)
    const cache = await walk(path.join(directory, 'plugins', 'cache'), `${root}/plugins/cache`, source, new Set())
    const children = [direct].filter(Boolean)
    if (cache) children.push({ id: `${source}:${root}/plugins`, name: 'plugins', kind: 'directory', path: `${root}/plugins`, children: [cache] })
    return { id: source, name: root, kind: 'directory', path: root, children }
  }))
  const shared = await walk(path.join(home, '.agents', 'skills'), '.agents/skills', 'codex', new Set(), true)
  if (shared) tree.push({ id: 'shared', name: '.agents', kind: 'directory', path: '.agents', children: [shared] })
  const origins = await installedSources(home)
  for (const skill of skills) {
    if (origins.has(skill.physical)) skill.repository = origins.get(skill.physical)
  }
  skills.sort((a, b) => nameOrder.compare(a.name, b.name) || nameOrder.compare(a.path, b.path))
  return { tree, skills, warnings: [...warnings], scannedAt: new Date().toISOString() }
}

export function publicSkill({ physical, ...skill }) {
  return skill
}
