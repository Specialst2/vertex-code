import { lazy, memo, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowDownIcon } from '@phosphor-icons/react'
import { Images } from './Visuals'
import { groupActivity, Progress } from './Progress'
import { ChatFind } from './ChatFind'
import { Vertex } from './Identity'
import { Copy } from './controls'
import type { Item, Workspace } from './workspace'

const Markdown = lazy(() => import('./Markdown'))

const Message = memo(function Message({ item }: { item: Item }) {
  if (item.kind === 'error') return <div className="turn-note">{item.text}</div>
  if (!item.text) return null
  if (item.kind === 'user')
    return (
      <div className="question">
        <Copy text={item.text} label="Copy prompt" />
        <div>{item.text}</div>
      </div>
    )
  return (
    <div className="reply">
      <Suspense fallback={<div className="whitespace-pre-wrap">{item.text}</div>}>
        <Markdown text={item.text} />
      </Suspense>
      <Copy text={item.text} label="Copy response" />
    </div>
  )
})

type Props = { w: Workspace; finding: boolean; closeFind: () => void }
export function Conversation({ w, finding, closeFind }: Props) {
  const view = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  const groups = groupActivity(w.items)
  const [away, setAway] = useState(false)
  function bottom() {
    if (view.current) view.current.scrollTop = view.current.scrollHeight
    follow.current = true
    setAway(false)
  }
  useLayoutEffect(bottom, [w.active])
  useLayoutEffect(() => {
    const last = w.items.at(-1)
    if (!finding && (follow.current || last?.kind === 'user')) bottom()
  }, [w.items, w.busy, w.approvals.length, finding])
  useEffect(() => {
    if (finding) return
    const observer = new ResizeObserver(() => {
      if (follow.current) bottom()
    })
    observer.observe(content.current!)
    observer.observe(view.current!)
    return () => observer.disconnect()
  }, [finding])
  let previousImage: string | undefined
  const activity = w.approvals.length
    ? 'Waiting for approval'
    : w.runningStudio
      ? w.runningStudio.test
        ? 'Playtesting in Studio…'
        : 'Studio · ' +
          (w.runningStudio.progress ?? 0) +
          ' of ' +
          w.runningStudio.changes.length +
          ' verified'
      : w.stopping
        ? 'Stopping…'
        : w.turn
          ? 'Working…'
          : w.loading
  return (
    <div className="reading">
      {finding && <ChatFind view={view} close={closeFind} />}
      <div
        ref={view}
        className="scroll"
        tabIndex={0}
        aria-label="Conversation"
        role="region"
        onScroll={(e) => {
          const element = e.currentTarget
          follow.current = element.scrollHeight - element.scrollTop - element.clientHeight < 50
          setAway(!follow.current)
        }}
      >
        <div ref={content} className="column messages">
          {w.items.map((item, i) => {
            const activityItem = item.kind === 'tool' || item.kind === 'progress'
            const group = activityItem ? groups.get(item.turnId ?? item.id) : undefined
            if (group && group[0] !== item && !item.images?.length) return null
            const comparison = previousImage
            if (item.images?.length) previousImage = item.images.at(-1)
            const previous = w.items[i - 1]
            const start =
              item.kind !== 'user' && item.kind !== 'error' && (!previous || previous.kind === 'user')
            return (
              <div key={item.id} className={'entry ' + item.kind}>
                {start && (
                  <div className="speaker">
                    <Vertex size={18} />
                    Vertex Code
                  </div>
                )}
                {!activityItem && <Message item={item} />}
                {group && group[0] === item && (
                  <Progress
                    group={group}
                    project={w.project}
                    guide={item.turnId === w.guidance?.turnId ? w.guidance : undefined}
                    approval={w.approvals.find((a) => a.turnId === item.turnId)?.itemId}
                  />
                )}
                <Images images={item.images} previous={comparison} />
              </div>
            )
          })}
          <div role="status" className="working">
            {activity && (
              <>
                <span className="meter" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
                {activity}
              </>
            )}
          </div>
        </div>
      </div>
      {away && (
        <button className="to-bottom secondary" aria-label="Jump to latest message" onClick={bottom}>
          <ArrowDownIcon />
        </button>
      )}
    </div>
  )
}
