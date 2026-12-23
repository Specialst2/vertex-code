import { common, createLowlight } from 'lowlight'
import { memo, type ReactNode } from 'react'

const grammar = createLowlight(common)
grammar.registerAlias({
  lua: ['luau'],
  typescript: ['tsx'],
  javascript: ['jsx'],
  bash: ['zsh', 'console'],
})
type Tokens = ReturnType<typeof grammar.highlight>['children']
function render(tokens: Tokens): ReactNode {
  return tokens.map((token, i) => {
    if (token.type === 'text') return token.value
    if (token.type !== 'element') return null
    const names = token.properties.className
    return (
      <span key={i} className={Array.isArray(names) ? names.join(' ') : undefined}>
        {render(token.children)}
      </span>
    )
  })
}
export default memo(function Syntax({ code, language }: { code: string; language: string }) {
  if (code.length > 40000 || !grammar.registered(language)) return code
  try {
    return render(grammar.highlight(language, code).children)
  } catch {
    return code
  }
})
