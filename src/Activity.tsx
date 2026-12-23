import { memo, useEffect, useRef, useState } from 'react'
import {
  CaretRightIcon,
  CheckCircleIcon,
  FileCodeIcon,
  FileTextIcon,
  GlobeIcon,
  PlugsIcon,
  ShieldWarningIcon,
  TerminalIcon,
  XCircleIcon,
  StopIcon,
  FolderOpenIcon,
  MagnifyingGlassIcon,
  CubeIcon,
} from '@phosphor-icons/react'
import { ReviewBody } from './roblox/Review'
import { Copy, nameOf } from './controls'
import type { Approval, Change, Item, Workspace } from './workspace'

function linesOf(file: Change) {
  const lines = file.diff.replace(/\n$/, '').split('\n')
  if (!file.diff) return []
  if (file.operation === 'update' || lines.some((line) => line.startsWith('@@ '))) return lines
  // App Server sends plain file contents for additions and deletions.
  return lines.map((line) => (file.operation === 'add' ? '+' : '-') + line)
}

function Diff({ file, project, expanded }: { file: Change; project: string; expanded: boolean }) {
  const lines = linesOf(file)
  const firstHunk = lines.findIndex((s) => s.startsWith('@@ '))
  function kind(line: string, i: number) {
    if (i < firstHunk || line.startsWith('@@ ')) return 'hunk'
    return line.startsWith('+') ? 'add' : line.startsWith('-') ? 'remove' : 'same'
  }
  const added = lines.filter((s, i) => kind(s, i) === 'add').length
  const removed = lines.filter((s, i) => kind(s, i) === 'remove').length
  function path(name: string) {
    return name.startsWith(project + '/') || name.startsWith(project + '\\')
      ? name.slice(project.length + 1)
      : name
  }
  return (
    <details className="diff" open={expanded}>
      <summary>
        <CaretRightIcon className="caret" />
        <FileCodeIcon size={16} />
        <span className={expanded ? 'file-path' : 'truncate'} title={file.path}>
          {path(file.path)}
          {file.movedTo && ' → ' + path(file.movedTo)}
        </span>
        <small>{{ add: 'New file', delete: 'Deleted', update: 'Modified' }[file.operation]}</small>
        {added > 0 && <span className="added">+{added}</span>}
        {removed > 0 && <span className="removed">−{removed}</span>}
      </summary>
      {lines.length ? (
        <pre className="patch" tabIndex={0}>
          <code>
            {lines.map((line, i) => (
              <span key={i} className={kind(line, i)}>
                {line || ' '}
                {'\n'}
              </span>
            ))}
          </code>
        </pre>
      ) : (
        <p>Patch unavailable</p>
      )}
    </details>
  )
}

function Changes({
  files,
  project,
  expanded = false,
}: {
  files: Change[]
  project: string
  expanded?: boolean
}) {
  return (
    <div className="changes">
      {files.map((file, i) => (
        <Diff key={file.path + i} file={file} project={project} expanded={expanded} />
      ))}
    </div>
  )
}

function describe(item: Item) {
  const raw = item.text.replace(/^.*?\b(?:zsh|bash|sh) -[a-z]*c ['"]([\s\S]*)['"]$/, '$1')
  const running = item.status === 'inProgress' && (!item.turnStatus || item.turnStatus === 'inProgress')
  if (item.tool === 'studio')
    return { icon: CubeIcon, label: 'Studio', subject: item.text.replaceAll('_', ' ') }
  if (item.tool === 'search')
    return { icon: GlobeIcon, label: running ? 'Searching' : 'Searched', subject: item.text }
  if (item.tool === 'extension')
    return { icon: PlugsIcon, label: running ? 'Calling' : 'Called', subject: item.text }
  if (item.action === 'read' && item.filename)
    return { icon: FileTextIcon, label: running ? 'Reading' : 'Read', subject: nameOf(item.filename) }
  if (item.action === 'listFiles')
    return { icon: FolderOpenIcon, label: running ? 'Listing files' : 'Listed files', subject: raw }
  if (item.action === 'search')
    return { icon: MagnifyingGlassIcon, label: running ? 'Searching' : 'Searched', subject: raw }
  return {
    icon: TerminalIcon,
    label: running ? 'Running' : item.status === 'declined' ? 'Declined' : 'Ran',
    subject: raw,
  }
}

const states: Record<string, string> = {
  inProgress: 'Running',
  failed: 'Failed',
  declined: 'Declined',
  completed: 'Completed',
}
export const Activity = memo(function Activity({ item, project }: { item: Item; project: string }) {
  const { icon: Icon, label, subject } = describe(item)
  const failed = item.status === 'failed' || item.status === 'declined'
  const unfinished =
    item.status === 'inProgress' && !!item.turnStatus && item.turnStatus !== 'inProgress'
  const running = item.status === 'inProgress' && !unfinished
  const status = unfinished
    ? 'Unconfirmed'
    : item.tool === 'studio' && item.status === 'failed'
      ? 'Not completed'
      : states[item.status ?? ''] || item.status || 'Tool'
  const duration = item.durationMs
  if (item.tool === 'files') {
    const files = item.files ?? []
    const action = unfinished
      ? 'Unconfirmed local changes'
      : running
        ? 'Proposed changes'
        : failed
          ? states[item.status!] + ' local changes'
          : 'Applied local changes'
    return (
      <div className="file-activity">
        <div className="change-title">
          {running ? (
            <span className="pulse" />
          ) : failed || unfinished ? (
            <XCircleIcon />
          ) : (
            <CheckCircleIcon />
          )}
          {action}
          {files.length ? ' · ' + files.length + ' ' + (files.length === 1 ? 'file' : 'files') : ''}
        </div>
        <Changes files={files} project={project} />
      </div>
    )
  }
  return (
    <details className="tool">
      <summary>
        {running ? <span className="pulse" /> : <Icon size={16} />}
        <span>{label}</span>
        <span className="subject truncate">{subject}</span>
        {failed && label !== status && <span className="removed">{status}</span>}
        <CaretRightIcon className="caret" />
      </summary>
      <div className="execution">
        <div className="code-head">
          <span>{status}</span>
          {item.exitCode != null && <span>Exit {item.exitCode}</span>}
          {duration != null && (
            <span>{duration >= 1000 ? (duration / 1000).toFixed(1) + 's' : duration + ' ms'}</span>
          )}
          <Copy text={item.text} label={item.tool === 'command' ? 'Copy command' : 'Copy tool name'} />
        </div>
        {item.cwd && (
          <div className="cwd" title={item.cwd}>
            {item.cwd}
          </div>
        )}
        <pre tabIndex={0}>
          <code>{item.text}</code>
          {item.detail && '\n\n' + item.detail}
          {item.truncated && '\n… Output truncated'}
        </pre>
      </div>
    </details>
  )
})

const detailLabels: Record<string, string> = {
  cwd: 'Working directory',
  network: 'Network destination',
  root: 'Writable folder',
  command: 'Command',
  permissions: 'Permissions',
}
export function Request({ w, request }: { w: Workspace; request: Approval }) {
  const [pending, setPending] = useState(false)
  const section = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!document.querySelector('[role=dialog]')) section.current?.focus()
  }, [])
  const tool = w.items.find((entry) => entry.id === request.itemId)
  const files = tool?.files ?? []
  async function choose(allow: boolean) {
    setPending(true)
    await w.decide(request.key, allow)
    setPending(false)
  }
  const missing = !request.studio && !files.length && !Object.keys(request.detail).length
  return (
    <section ref={section} className="request" tabIndex={-1} aria-labelledby="approval-title">
      <h3 id="approval-title">
        <ShieldWarningIcon size={20} weight="duotone" />
        {request.studio
          ? request.studio.scene
            ? 'Share Studio viewport?'
            : request.studio.test
              ? 'Allow a Studio playtest?'
              : 'Review Studio changes'
          : request.label}
      </h3>
      <div className="request-detail">
        {request.studio && <ReviewBody review={request.studio} />}
        {request.reason && <p>{request.reason}</p>}
        {Object.entries(request.detail).map(([key, value]) => (
          <div key={key}>
            <small>{detailLabels[key] ?? key}</small>
            <pre>{typeof value === 'string' ? value : JSON.stringify(value, null, 2)}</pre>
          </div>
        ))}
        {files.length > 0 && <Changes project={w.project} files={files} expanded />}
        {missing && <p>Codex did not provide a preview. Decline to keep the current permissions.</p>}
      </div>
      <div className="request-actions">
        <button className="plain" disabled={w.stopping || pending} onClick={() => void w.stop()}>
          <StopIcon />
          Stop turn
        </button>
        <button
          className="secondary"
          disabled={pending || w.stopping}
          onClick={() => void choose(false)}
        >
          Decline
        </button>
        <button
          className="primary"
          disabled={pending || w.stopping || missing || !request.canAllow}
          onClick={() => void choose(true)}
        >
          {request.studio
            ? request.studio.scene
              ? 'Capture and share'
              : request.studio.test
                ? 'Run playtest'
                : 'Apply changes'
            : { once: 'Allow once', turn: 'Allow for turn', session: 'Allow for session' }[
                request.scope
              ]}
        </button>
      </div>
    </section>
  )
}
