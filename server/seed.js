import { writeFile } from 'node:fs/promises'
import { scanSkills } from './scanner.js'
import { writeCommunities } from '../src/lib/community-markdown.js'

const rules = [
  ['Frontend', [
    ['Design & Layout', /frontend.design|web.design|design.taste|web.artifact|ui.styl|typograph|impeccable|design.system|landing.page|redesign|visual.design|ux.psychology|ui.ux|skeuomorphic|no.ai.design.slop|minimalist.ui/],
    ['Motion & Interaction', /gsap|scroll|anima|cursor|parallax|particles|hover|webgl|shader|motion|lenis/],
    ['Libraries & Frameworks', /tailwind|shadcn|svelte|vite|turbopack|react|next[.-]?(js|.upgrade|.cache|.forge)|vue|remix|frontend.lib/],
    ['3D & Web Experiences', /3d[.-]|three[.-]?js|threeui|cobejs|vantajs|globe|water.material/],
  ]],
  ['Engineering', [
    ['Development Workflows', /debug|git(hub)?|branch|code.review|coderabbit|refactor|implement|test.driven|superpowers|verification|playwright|webapp.testing|performance|cli.design|iterate|coding/],
    ['AI & Agents', /agent|mcp|codex|claude|llm|ai.sdk|anthropic|openai|chat.sdk|plugin|skill[.-](creator|installer|development)|prompt/],
    ['Infrastructure & APIs', /api|auth|server|deploy|vercel|cache|cloud|docker|database|ai.gateway|marketplace|env.vars|functions|sandbox|firewall|webhook|workflow/],
  ]],
  ['Search & Discovery', [
    ['Technical SEO', /seo.*(technical|hreflang|schema|sitemap|performance|unlighthouse|drift|programmatic)/],
    ['Local & Market Research', /seo.*(local|maps|competitor|backlinks|dataforseo|ahrefs|bing|google|seranking|profound|firecrawl)|firecrawl/],
    ['Content & Visibility', /seo|citation.scan|website.seo/],
  ]],
  ['Visual & Media', [
    ['Video & Audio', /video|tiktok|tts|elevenlabs|audio|short.release|reel|genjutsu|film|browser.record|slack.gif/],
    ['Image & Illustration', /image|illustrat|canvas.design|algorithmic.art|digital.twin|avatar|screenshots|photograph|camera.lenses/],
    ['Brand & Creative', /brand|logo|banner|theme.factory|creative/],
  ]],
  ['Game Development', [
    ['Gameplay & Systems', /game|arpg|enemy|combat|fog.of.war|vesperfall|encounter|skill.vfx/],
    ['Characters & Assets', /character|rigged|cloth.material|high.poly|model.procedural|game.asset/],
  ]],
  ['Writing & Documents', [
    ['Documents & Presentations', /docx|pdf|pptx|slides|presentation|documents|coauthor|write.page|page.comments|paper.summary|template.creator/],
    ['Writing & Communication', /writ|humanizer|comms|social|quote.post|full.output/],
  ]],
  ['Data & Research', [
    ['Spreadsheets & Analysis', /spreadsheet|xlsx|excel|stock.analy|jupyter|visualize/],
    ['Research & Reference', /research|search|scrape/],
  ]],
  ['Workspace', [
    ['Pages & Sites', /pages|sites|maintain.space|organize.space|schedule/],
    ['Utilities', /./],
  ]],
]

function classify(skill) {
  const name = skill.name.toLowerCase()
  const folder = skill.path.split('/').at(-2).toLowerCase()
  const key = `${name} ${folder}`
  const pick = (group, topic) => [rules[group][0], rules[group][1][topic][0]]
  if (name === 'animate') return pick(3, 0)
  if (name === 'jury') return pick(1, 0)
  if (/^blender-(by-parts|to-web)$/.test(name)) return pick(0, 3)
  if (name === 'oil-motion') return pick(0, 1)
  if (name === 'awwwards') return pick(0, 0)
  if (name.startsWith('seo') || folder.startsWith('seo') || /firecrawl|website.seo/.test(key)) {
    const group = rules[2]
    return [group[0], group[1].find(([, match]) => match.test(key))?.[0] ?? group[1][2][0]]
  }
  if (/logo|brand|illustrat|imagegen|image.to.code|unsplash|video|elevenlabs|tiktok/.test(name) && !/game|seo/.test(name)) {
    return pick(3, /video|elevenlabs|tiktok/.test(name) ? 0 : /logo|brand/.test(name) ? 2 : 1)
  }
  if (/game|combat|vesperfall|enemy|arpg|fog.of.war/.test(key)) return pick(4, /asset|rigged|character/.test(key) ? 1 : 0)
  if (/^3d-|^build.threejs.scroll.worlds|^threejs|^cobejs/.test(name) && !/game/.test(key)) return pick(0, 3)
  if (/gsap|scroll|animation|cursor|parallax|particle|hover|shader|lenis/.test(name)) return pick(0, 1)
  if (rules[0][1][2][1].test(key)) return pick(0, 2)
  if (/write.page|page.comments|pages|sites.remix|organize.space|maintain.space/.test(key)) return pick(7, 0)
  for (const [group, topics] of rules) {
    const match = topics.find(([, pattern]) => pattern.test(key))
    if (match) return [group, match[0]]
  }
  return pick(7, 1)
}

const inventory = (await scanSkills()).skills
const graph = rules.map(([name, topics]) => ({ name, topics: topics.map(([title]) => ({ name: title, skills: [] })) }))
for (const skill of inventory) {
  const [group, topic] = classify(skill)
  graph.find(item => item.name === group).topics.find(item => item.name === topic).skills.push(skill.id)
}
const populated = graph.map(group => ({ ...group, topics: group.topics.filter(topic => topic.skills.length) })).filter(group => group.topics.length)
await writeFile(new URL('../data/communities.md', import.meta.url), writeCommunities(populated, inventory), {
  flag: process.argv.includes('--replace') ? 'w' : 'wx',
})
console.log(`Created the Markdown graph with ${inventory.length} skill paths across ${populated.length} communities.`)
