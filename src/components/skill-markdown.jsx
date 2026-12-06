import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

const components = {
  img: ({ alt }) => alt ? <span>{alt}</span> : null,
  a: ({ children }) => <span className="text-primary">{children}</span>,
  table: ({ children }) => <div role="region" aria-label="Markdown table" tabIndex={0} className="markdown-table-scroll"><table>{children}</table></div>,
}

export default function SkillMarkdown({ children }) {
  return <Markdown components={components} remarkPlugins={[remarkGfm]}>{children}</Markdown>
}
