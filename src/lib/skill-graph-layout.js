const margin = 36
const gap = 12

const columns = {
  library: { x: 36, width: 146, height: 50, label: 'Library' },
  community: { x: 220, width: 200, height: 48, label: 'Communities' },
  topic: { x: 484, width: 214, height: 48, label: 'Topics' },
  skill: { x: 770, width: 258, height: 46, label: 'Skills' },
}

function centeredStart(parent, count, height, limit = Infinity) {
  if (!parent || !count) return margin
  const center = parent.y + parent.height / 2
  const halfHeight = (count * height + (count - 1) * gap) / 2
  return Math.max(margin, center - Math.min(halfHeight, limit))
}

function connect(parent, children) {
  const start = parent.x + parent.width
  const parentY = parent.y + parent.height / 2
  const end = children[0].x
  const spine = start + (end - start) * 0.53
  const bend = Math.min(18, (end - spine) / 2)

  const branches = children.map(child => {
    const endY = child.y + child.height / 2
    const radius = Math.min(bend, Math.abs(endY - parentY))
    const joinY = endY - Math.sign(endY - parentY) * radius
    const path = `M ${spine} ${joinY} Q ${spine} ${endY} ${spine + radius} ${endY} H ${end}`
    return { child, joinY, path }
  })

  const firstY = Math.min(parentY, branches[0].joinY)
  const lastY = Math.max(parentY, branches.at(-1).joinY)
  return {
    parent,
    trunk: `M ${start} ${parentY} H ${spine} M ${spine} ${firstY} V ${lastY}`,
    branches,
  }
}

export function layoutSkillGraph(groups, group, topic, count) {
  const nodes = []
  const edges = []

  function node(kind, item, y, parent) {
    const placed = { ...columns[kind], kind, item, id: item.id, name: item.name, y, parentId: parent?.id }
    nodes.push(placed)
    return placed
  }

  function addChildren(kind, parent, items, start) {
    if (!parent || !items.length) return []
    const height = columns[kind].height
    const children = items.map((item, index) => node(kind, item, start + index * (height + gap), parent))
    edges.push(connect(parent, children))
    return children
  }

  const groupColumnHeight = groups.length * (columns.community.height + gap) - gap
  const rootY = margin + Math.max(0, (groupColumnHeight - columns.library.height) / 2)
  const root = node('library', { id: 'library', name: groups.some(item => item.id === 'mcp-servers') ? 'Library' : 'All skills', size: count }, rootY)
  const communityNodes = addChildren('community', root, groups, margin)
  const openedGroup = communityNodes.find(item => item.id === group?.id)
  const topics = group?.topics ?? []
  const topicNodes = addChildren('topic', openedGroup, topics, centeredStart(openedGroup, topics.length, columns.topic.height))
  const openedTopic = topicNodes.find(item => item.id === topic?.id)
  const skills = topic?.skills ?? []
  const leaves = addChildren('skill', openedTopic, skills, centeredStart(openedTopic, skills.length, columns.skill.height, 180))

  return {
    width: columns.skill.x + columns.skill.width + margin,
    height: nodes.reduce((height, item) => Math.max(height, item.y + item.height + margin), 390),
    columns,
    nodes,
    edges,
    nextGroupNode: topicNodes[0],
    nextTopicNode: leaves[0],
    openedGroup,
    openedTopic,
  }
}
