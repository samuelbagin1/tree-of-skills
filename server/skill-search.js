import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { publicSkill } from './scanner.js'

const grep = promisify(execFile)
const batchSize = 64
export const grepResultLimit = 50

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

export async function searchSkillContents(skills, query, signal) {
  const results = []
  const folded = query.toLowerCase()
  for (let cursor = 0; cursor < skills.length; cursor += batchSize) {
    signal?.throwIfAborted()
    const batch = skills.slice(cursor, cursor + batchSize)
    const paths = [...new Set(batch.map(skill => skill.physical))]
    let output
    try {
      const { stdout } = await grep('grep', ['-sHniIFm', '1', '--null', '-e', query, '--', ...paths], {
        signal, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024, timeout: 8000,
      })
      output = stdout
    } catch (error) {
      if (error.code === 1) continue
      if (error.code !== 2 || error.stderr) throw error
      output = error.stdout ?? ''
    }
    const matches = snippets(output)
    for (const skill of batch) {
      const match = matches.get(skill.physical)
      if (!match) continue
      if (results.length === grepResultLimit) return { results, hasMore: true }
      const index = Math.max(0, match.excerpt.toLowerCase().indexOf(folded) - 70)
      const end = index + 220
      const text = `${index ? '…' : ''}${match.excerpt.slice(index, end)}${end < match.excerpt.length ? '…' : ''}`
      results.push({ ...publicSkill(skill), line: match.line, excerpt: text })
    }
  }
  return { results, hasMore: false }
}
