const headingName = /^[^#\r\n][^\r\n]{0,79}$/u

export function parseCommunities(markdown) {
  const communities = []
  const assigned = new Set()
  let community
  let topic
  let descriptionNode
  for (const [index, raw] of markdown.split(/\r?\n/).entries()) {
    const line = raw.trim()
    if (!line || /^# /u.test(line) || /^<!--.*-->$/u.test(line)) continue
    const heading = line.match(/^(#{2,3}) (.+)$/u)
    if (heading && headingName.test(heading[2])) {
      const name = heading[2].trim()
      if (heading[1].length === 2) {
        if (communities.some(item => item.name === name)) throw new Error(`Duplicate community on line ${index + 1}.`)
        community = { name, topics: [], description: '' }
        communities.push(community)
        topic = undefined
        descriptionNode = community
      } else {
        if (!community) throw new Error(`A topic needs a community on line ${index + 1}.`)
        if (community.topics.some(item => item.name === name)) throw new Error(`Duplicate topic on line ${index + 1}.`)
        topic = { name, skills: [], description: '' }
        community.topics.push(topic)
        descriptionNode = topic
      }
      continue
    }
    if (descriptionNode && /^>(?: |$)/u.test(line)) {
      const description = line.slice(2)
      descriptionNode.description += `${descriptionNode.description ? '\n' : ''}${description}`
      continue
    }
    const skill = line.match(/^- \[.*\]\(skill:([^()\s]+)\)$/u)
    if (!skill || !topic) throw new Error(`Invalid Markdown graph entry on line ${index + 1}.`)
    let id
    try {
      id = decodeURIComponent(skill[1])
    } catch {
      throw new Error(`Invalid skill path on line ${index + 1}.`)
    }
    if (!/^(codex:\.(?:codex|agents)|claude:\.claude)\//u.test(id) || !id.endsWith('/SKILL.md') || assigned.has(id)) {
      throw new Error(`Invalid or duplicate skill path on line ${index + 1}.`)
    }
    assigned.add(id)
    topic.skills.push(id)
    descriptionNode = undefined
  }
  if (communities.some(group => !group.topics.length || group.topics.some(item => !item.skills.length))) {
    throw new Error('Each community needs a topic and each topic needs a skill.')
  }
  return communities
}

export function writeCommunities(communities, inventory) {
  const names = new Map(inventory.map(skill => [skill.id, skill.name]))
  const lines = ['# Skill communities', '', '<!-- Communities use level-two headings and topics use level-three headings. -->']
  for (const { name, topics, description } of communities) {
    lines.push('', `## ${name}`)
    if (description) lines.push('', ...quoteDescription(description))
    for (const topic of topics) {
      lines.push('', `### ${topic.name}`)
      if (topic.description) lines.push('', ...quoteDescription(topic.description), '')
      for (const id of topic.skills) {
        const label = (names.get(id) ?? id).replace(/[\r\n]/gu, ' ').replace(/[\\\[\]]/gu, '\\$&')
        const uri = encodeURIComponent(id).replace(/[()]/gu, char => char === '(' ? '%28' : '%29')
        lines.push(`- [${label}](skill:${uri})`)
      }
    }
  }
  const markdown = `${lines.join('\n')}\n`
  parseCommunities(markdown)
  return markdown
}

function quoteDescription(description) {
  return description.split(/\r?\n/u).map(line => line ? `> ${line}` : '>')
}

export function updateCommunityNode(markdown, id, name, description) {
  const groups = parseCommunities(markdown)
  const key = id.match(/^community-(\d+)(?:-topic-(\d+))?$/u)
  const group = key && groups[Number(key[1])]
  const target = key?.[2] === undefined ? group : group?.topics[Number(key[2])]
  if (!target) throw new Error('This community or topic is no longer available.')
  if (!headingName.test(name)) throw new Error('Enter a single-line name of up to 80 characters that starts without a #.')

  const newline = markdown.includes('\r\n') ? '\r\n' : '\n'
  const lines = markdown.split(/\r?\n/u)
  let groupIndex = -1
  let topicIndex = -1
  const heading = lines.findIndex(raw => {
    if (/^## /u.test(raw.trim())) {
      groupIndex++
      topicIndex = -1
    } else if (/^### /u.test(raw.trim())) {
      topicIndex++
    } else return false
    return groupIndex === Number(key[1]) && topicIndex === (key[2] === undefined ? -1 : Number(key[2]))
  })
  const metadataEnd = lines.findIndex((line, index) => index > heading && /^(?:#{2,3} |- \[)/u.test(line.trim()))
  const end = metadataEnd === -1 ? lines.length : metadataEnd
  const metadata = lines.slice(heading + 1, end)
    .filter(line => !/^>(?: |$)/u.test(line.trim()))
    .filter((line, index, entries) => line.trim() || index === 0 || entries[index - 1].trim())
  lines.splice(heading, end - heading, `${key[2] === undefined ? '##' : '###'} ${name}`, ...(description ? ['', ...quoteDescription(description)] : []), ...metadata)
  const result = lines.join(newline)
  parseCommunities(result)
  return result
}

export function resolveCommunities(communities, inventory) {
  const skills = new Map(inventory.map(skill => [skill.id, skill]))
  const assigned = new Set()
  const groups = communities.map((group, groupIndex) => ({
    name: group.name,
    description: group.description,
    id: `community-${groupIndex}`,
    topics: group.topics.map((topic, topicIndex) => ({
      name: topic.name,
      description: topic.description,
      id: `community-${groupIndex}-topic-${topicIndex}`,
      skills: topic.skills.flatMap(id => {
        const skill = skills.get(id)
        if (!skill) return []
        assigned.add(id)
        return [skill]
      }),
    })).filter(topic => topic.skills.length),
  })).filter(group => group.topics.length)
  const unassigned = inventory.filter(skill => !assigned.has(skill.id))
  if (unassigned.length) {
    groups.push({ id: 'unassigned', name: 'Unassigned', topics: [{ id: 'unassigned-skills', name: 'Awaiting classification', skills: unassigned }] })
  }
  return groups.map(group => ({ ...group, size: group.topics.reduce((total, topic) => total + topic.skills.length, 0) }))
}
