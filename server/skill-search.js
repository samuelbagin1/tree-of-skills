import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { publicSkill } from './scanner.js'

const grep = promisify(execFile)
const batchSize = 64
export const grepResultLimit = 50

function searchPatterns(query) {
  const owner = query.match(/^(?:https?:\/\/)?github\.com\/([a-z0-9-]+)(?:\/[^\s]*)?$/iu)?.[1]
  const words = query.match(/^[\p{L}]+(?:[\s_-]+[\p{L}]+){1,3}$/u) ? query.split(/[\s_-]+/u) : []
  if (words.length > 1 && /^skills?$/iu.test(words.at(-1))) words.pop()
  const handle = owner ?? (words.length ? words.join('') : query)
  const variants = words.length ? [' ', '', '-', '_'].map(separator => words.join(separator)) : []
  if (handle.toLowerCase() === 'emilkowalski') variants.push('Emil Kowalski', 'emilkowal.ski')
  return [...new Set([query, owner, ...variants].filter(Boolean))]
}

function repositoryMatch(skill, patterns) {
  const plugin = skill.path.match(/^\.(?:codex|claude)\/plugins\/cache\/([^/]+)\/([^/]+)\//u)
  const repository = skill.repository ?? (plugin && `${plugin[1]}/${plugin[2]}`)
  if (!repository) return null
  const [owner] = repository.toLowerCase().split('/')
  return patterns.some(pattern => pattern === owner || pattern === repository.toLowerCase()) ? repository : null
}

function snippets(output) {
  const matches = new Map()
  let position = 0
  while (position < output.length) {
    const separator = output.indexOf('\0', position)
    if (separator < 0) break
    const newline = output.indexOf('\n', separator + 1)
    const end = newline < 0 ? output.length : newline
    const match = output.slice(separator + 1, end).match(/^(\d+):([\s\S]*)$/u)
    if (match) matches.set(output.slice(position, separator), { line: Number(match[1]), excerpt: match[2].trim() })
    position = end + 1
  }
  return matches
}

export async function searchSkillContents(skills, query, signal, offset = 0) {
  const results = []
  const patterns = searchPatterns(query)
  const folded = patterns.map(pattern => pattern.toLowerCase())
  let matched = 0
  for (let cursor = 0; cursor < skills.length; cursor += batchSize) {
    signal?.throwIfAborted()
    const batch = skills.slice(cursor, cursor + batchSize)
    const paths = [...new Set(batch.map(skill => skill.physical))]
    let output
    try {
      const { stdout } = await grep('grep', ['-sHniIFm', '1', '--null', ...patterns.flatMap(pattern => ['-e', pattern]), '--', ...paths], {
        signal, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024, timeout: 8000,
      })
      output = stdout
    } catch (error) {
      if (error.code !== 1 && (error.code !== 2 || error.stderr)) throw error
      output = error.stdout ?? ''
    }
    const matches = snippets(output)
    for (const skill of batch) {
      const match = matches.get(skill.physical)
      const repository = match ? null : repositoryMatch(skill, folded)
      if (!match && !repository) continue
      if (matched++ < offset) continue
      if (results.length === grepResultLimit) return { results, hasMore: true, nextOffset: offset + results.length }
      if (repository) {
        results.push({ ...publicSkill(skill), line: null, excerpt: `Installed from ${repository}` })
        continue
      }
      const line = match.excerpt.toLowerCase()
      const locations = folded.map(pattern => line.indexOf(pattern)).filter(index => index >= 0)
      const index = Math.max(0, locations.length ? Math.min(...locations) - 70 : 0)
      const end = index + 220
      const text = `${index ? '…' : ''}${match.excerpt.slice(index, end)}${end < match.excerpt.length ? '…' : ''}`
      results.push({ ...publicSkill(skill), line: match.line, excerpt: text })
    }
  }
  return { results, hasMore: false }
}
