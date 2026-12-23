import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { CaretDownIcon, CaretUpIcon, MagnifyingGlassIcon, XIcon } from '@phosphor-icons/react'

// Match the rendered words, including phrases split by Markdown or syntax highlighting.
// Keep the ranges separate from React's DOM so streaming can replace text normally.
function findMatches(view: HTMLElement, query: string) {
  const pattern = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu')
  const results: Range[] = []
  for (const message of view.querySelectorAll('.question > div, .reply, .turn-note')) {
    const walker = document.createTreeWalker(message, NodeFilter.SHOW_TEXT)
    const spans: { node: Node; offset: number }[] = []
    let text = ''
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.parentElement?.closest('button, .code-head')) continue
      spans.push({ node, offset: text.length })
      text += node.textContent
    }
    let i = 0
    for (const match of text.matchAll(pattern)) {
      const start = match.index
      const end = start + match[0].length
      while (spans[i + 1]?.offset <= start) i++
      const range = document.createRange()
      range.setStart(spans[i].node, start - spans[i].offset)
      while (spans[i + 1]?.offset < end) i++
      range.setEnd(spans[i].node, end - spans[i].offset)
      results.push(range)
    }
  }
  return results
}

function center(view: HTMLElement, match: Range) {
  const rect = match.getBoundingClientRect()
  view.scrollTop += rect.top - view.getBoundingClientRect().top - view.clientHeight / 2
  const code = match.startContainer.parentElement?.closest('pre, .table-wrap')
  if (code) code.scrollLeft += rect.left - code.getBoundingClientRect().left - code.clientWidth / 2
}

type Props = { view: RefObject<HTMLDivElement | null>; close: () => void }

export function ChatFind({ view, close }: Props) {
  const [query, setQuery] = useState('')
  const [matches, setMatches] = useState<Range[]>([])
  const [index, setIndex] = useState(0)
  const current = Math.min(index, matches.length - 1)
  const selected = useRef<Range | undefined>(undefined)

  useLayoutEffect(() => {
    const root = view.current!
    const resize = new ResizeObserver(() => {
      if (selected.current) center(root, selected.current)
    })
    resize.observe(root)
    return () => resize.disconnect()
  }, [view])

  useLayoutEffect(() => {
    const root = view.current!
    if (!query) {
      setMatches([])
      return
    }
    const refresh = () => setMatches(findMatches(root, query))
    refresh()
    // Lazy Markdown loading and incoming text can both change the rendered message.
    let timer: number | undefined
    const observer = new MutationObserver(() => {
      if (timer !== undefined) return
      timer = window.setTimeout(() => {
        timer = undefined
        refresh()
      }, 150)
    })
    observer.observe(root, { subtree: true, childList: true, characterData: true })
    return () => {
      observer.disconnect()
      clearTimeout(timer)
    }
  }, [query, view])

  useLayoutEffect(() => {
    const match = matches[current]
    const old = selected.current
    selected.current = match
    if (!match || !match.startContainer.parentElement) return
    const element = match.startContainer.parentElement
    if (CSS.highlights) CSS.highlights.set('chat-match', new Highlight(match))
    else element.classList.add('chat-match')
    if (old?.startContainer !== match.startContainer || old.startOffset !== match.startOffset)
      center(view.current!, match)
    return () => {
      CSS.highlights?.delete('chat-match')
      element.classList.remove('chat-match')
    }
  }, [matches, current, view])

  function move(step: number) {
    if (matches.length) setIndex((current + step + matches.length) % matches.length)
  }
  return (
    <div className="chat-find" role="search" aria-label="Conversation">
      <MagnifyingGlassIcon />
      <input
        aria-label="Find in conversation"
        placeholder="Find in conversation"
        spellCheck={false}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setIndex(0)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
            e.preventDefault()
            move(e.shiftKey ? -1 : 1)
          }
        }}
      />
      <small role="status">
        {query && (matches.length ? `${current + 1} of ${matches.length}` : 'No matches')}
      </small>
      <button
        className="icon"
        disabled={!matches.length}
        aria-label="Previous match"
        onClick={() => move(-1)}
      >
        <CaretUpIcon />
      </button>
      <button
        className="icon"
        disabled={!matches.length}
        aria-label="Next match"
        onClick={() => move(1)}
      >
        <CaretDownIcon />
      </button>
      <button className="icon" aria-label="Close find" onClick={close}>
        <XIcon />
      </button>
    </div>
  )
}
