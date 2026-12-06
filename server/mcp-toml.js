import { getStaticTOMLValue, parseTOML } from 'toml-eslint-parser'

export function readToml(text) {
  return getStaticTOMLValue(parseTOML(text))
}

const samePath = (left, right) => left.length === right.length && left.every((key, index) => key === right[index])
const dotted = keys => keys.map(key => /^[A-Za-z0-9_-]+$/u.test(key) ? key : JSON.stringify(key)).join('.')

export function setTomlEnabled(text, serverPath, enabled) {
  const root = parseTOML(text).body[0]
  const entries = []
  const tables = []
  const field = [...serverPath, 'enabled']
  const value = String(enabled)
  const newline = text.includes('\r\n') ? '\r\n' : '\n'

  function collect(body, prefix) {
    for (const node of body) {
      if (node.type === 'TOMLTable') {
        if (node.resolvedKey.some(key => typeof key !== 'string')) continue
        tables.push({ path: node.resolvedKey, node })
        collect(node.body, node.resolvedKey)
      } else {
        const path = [...prefix, ...node.key.keys.map(key => key.name ?? key.value)]
        entries.push({ path, node: node.value })
        if (node.value.type === 'TOMLInlineTable') collect(node.value.body, path)
      }
    }
  }
  collect(root.body, [])

  const existing = entries.find(entry => samePath(entry.path, field))
  if (existing) {
    const [start, end] = existing.node.range
    return text.slice(0, start) + value + text.slice(end)
  }

  const parent = [...entries.filter(entry => entry.node.type === 'TOMLInlineTable'), ...tables]
    .filter(entry => samePath(entry.path, serverPath.slice(0, entry.path.length)))
    .sort((a, b) => b.path.length - a.path.length)[0]
  const assignment = `${dotted(field.slice(parent?.path.length ?? 0))} = ${value}`
  if (parent?.node.type === 'TOMLInlineTable') {
    const end = parent.node.range[1] - 1
    const before = text.slice(0, end).trimEnd()
    return `${before}${parent.node.body.length ? ', ' : ' '}${assignment} ${text.slice(end)}`
  }
  if (parent) {
    const lineEnd = text.indexOf('\n', parent.node.key.range[1])
    if (lineEnd < 0) return `${text}${newline}${assignment}${newline}`
    return text.slice(0, lineEnd + 1) + assignment + newline + text.slice(lineEnd + 1)
  }
  return assignment + newline + text
}
