import { lazy, memo, Suspense } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { CodeIcon, LinkSimpleIcon } from '@phosphor-icons/react'
import { Copy } from './controls'

const Syntax = lazy(() => import('./Syntax'))
const plugins = [remarkGfm]
const components: Components = {
  pre({ node, children }) {
    const element = node?.children[0]
    if (element?.type !== 'element' || element.tagName !== 'code') return <pre>{children}</pre>
    const names = element.properties.className
    const language = String(Array.isArray(names) ? (names[0] ?? '') : '')
      .replace(/^language-/, '')
      .toLowerCase()
    const code = element.children
      .map((n) => (n.type === 'text' ? n.value : ''))
      .join('')
      .replace(/\n$/, '')
    return (
      <div className="code-block">
        <div className="code-head">
          <CodeIcon size={16} />
          {language || 'Code'}
          <Copy text={code} label="Copy code" />
        </div>
        <pre tabIndex={0}>
          <code>
            <Suspense fallback={code}>
              <Syntax code={code} language={language} />
            </Suspense>
          </code>
        </pre>
      </div>
    )
  },
  table({ children }) {
    return (
      <div className="table-wrap">
        <table>{children}</table>
      </div>
    )
  },
  // Never navigate the privileged webview or fetch external images from a transcript.
  img({ alt }) {
    return <span>{alt || 'Image'}</span>
  },
  a({ href, children }) {
    if (!href) return <>{children}</>
    return (
      <span className="link" title={href}>
        {children}
        <LinkSimpleIcon size={13} />
        <Copy text={href} label="Copy link" />
      </span>
    )
  },
}
export default memo(function Markdown({ text }: { text: string }) {
  return (
    <div className="markdown">
      <ReactMarkdown skipHtml remarkPlugins={plugins} components={components}>
        {text}
      </ReactMarkdown>
    </div>
  )
})
