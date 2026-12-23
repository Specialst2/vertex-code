import { Collapsible } from '@base-ui/react/collapsible'
import {
  ArrowCounterClockwiseIcon,
  CaretDownIcon,
  DotsThreeIcon,
  FolderIcon,
  FolderOpenIcon,
  FolderPlusIcon,
  PlusIcon,
  PushPinIcon,
  PushPinSlashIcon,
  SlidersHorizontalIcon,
} from '@phosphor-icons/react'
import { useEffect, useMemo, useState, type KeyboardEvent } from 'react'
import { Choice, nameOf, shortcut, Tip } from './controls'
import { effortLabel } from './models'
import type { Project, Session, Workspace } from './workspace'

const previewSize = 6

function elapsed(updated: number, now: number) {
  const minutes = Math.floor((now / 1000 - updated) / 60)
  if (minutes < 1) return 'now'
  if (minutes < 60) return minutes + 'm'
  if (minutes < 1440) return Math.floor(minutes / 60) + 'h'
  if (minutes < 10080) return Math.floor(minutes / 1440) + 'd'
  return new Date(updated * 1000).toLocaleDateString([], { month: 'short', day: 'numeric' })
}

function ProjectMenu({ folder, w }: { folder: Project; w: Workspace }) {
  const { path, pinned, model, effort } = folder
  const current = w.model
  const same = current?.id === model && (w.effort ?? null) === effort
  const detail = (name: string, level?: string | null) =>
    level ? name + ' · ' + effortLabel(level) : name
  return (
    <Choice
      className="icon project-options"
      label={'Project options for ' + nameOf(path)}
      options={[
        {
          id: 'pin',
          label: pinned ? 'Unpin project' : 'Pin project',
          icon: pinned ? <PushPinSlashIcon /> : <PushPinIcon />,
        },
        ...(current && !same
          ? [
              {
                id: 'default',
                label: 'Use for new chats',
                icon: <SlidersHorizontalIcon />,
                hint: detail(current.name, w.effort),
                disabled: w.connection !== 'ready',
              },
            ]
          : []),
        ...(model
          ? [
              {
                id: 'clear',
                label: 'Clear project default',
                icon: <ArrowCounterClockwiseIcon />,
                hint: detail(w.models.find((m) => m.id === model)?.name ?? model, effort),
              },
            ]
          : []),
      ]}
      choose={(id) => {
        if (id === 'pin') void w.changeProject(path, { kind: 'pin', value: !pinned })
        else
          void w.changeProject(path, {
            kind: 'defaultModel',
            model: id === 'default' ? current.id : null,
            effort: id === 'default' ? (w.effort ?? null) : null,
          })
      }}
    >
      <DotsThreeIcon size={18} weight="bold" />
    </Choice>
  )
}

type GroupProps = {
  w: Workspace
  folder: Project
  chats: Session[]
  now: number
  newChat: () => void
}

function ProjectGroup({ w, folder, chats, now, newChat }: GroupProps) {
  const [all, setAll] = useState(false)
  const { path, collapsed } = folder
  const name = nameOf(path)
  const current = w.project === path
  const active = current && w.active ? chats.find((s) => s.id === w.active) : undefined
  const preview = chats.slice(0, previewSize)
  if (active && !preview.includes(active)) preview.push(active)
  const hidden = chats.length - preview.length
  const Folder = collapsed ? FolderIcon : FolderOpenIcon

  function row(s: Session) {
    const selected = s === active
    const date = new Date(s.updated * 1000)
    return (
      <button
        key={s.id}
        className="session rail-btn"
        title={s.title}
        aria-current={selected ? 'page' : undefined}
        disabled={w.busy || (w.connection !== 'ready' && !s.hasReviews)}
        onClick={() => void w.resume(s.id)}
      >
        <span className="truncate" dir="auto">
          {s.title}
        </span>
        {selected && w.turn ? (
          <span className="pulse" role="status" aria-label="Working" />
        ) : (
          <time dateTime={date.toISOString()} title={date.toLocaleString()}>
            {elapsed(s.updated, now)}
          </time>
        )}
      </button>
    )
  }

  return (
    <Collapsible.Root
      className="project-group"
      open={!collapsed}
      onOpenChange={(open) => void w.changeProject(path, { kind: 'collapse', value: !open })}
    >
      <div className="project-heading" data-current={current} data-draft={current && !w.active}>
        <Collapsible.Trigger className="rail-btn project-folder" title={path} aria-label={name}>
          <Folder size={17} weight={current ? 'duotone' : 'regular'} />
          <span className="folder-name">
            <span className="truncate" dir="auto">
              {name}
            </span>
            {folder.pinned && <PushPinIcon size={12} weight="fill" aria-label="Pinned" />}
          </span>
          {collapsed && chats.length > (active ? 1 : 0) && (
            <small>{chats.length - (active ? 1 : 0)}</small>
          )}
          <CaretDownIcon className="folder-caret" size={12} />
        </Collapsible.Trigger>
        <div className="project-actions">
          <ProjectMenu folder={folder} w={w} />
          <Tip label={'New chat in ' + name}>
            <button
              className="icon"
              aria-label={'New chat in ' + name}
              disabled={w.busy}
              onClick={() => (current ? newChat() : void w.chooseProject(path))}
            >
              <PlusIcon size={16} />
            </button>
          </Tip>
        </div>
      </div>
      {collapsed && active && row(active)}
      <Collapsible.Panel>
        {(all ? chats : preview).map(row)}
        {!chats.length && (
          <button
            className="rail-btn reveal-chats"
            disabled={w.busy}
            onClick={() => (current ? newChat() : void w.chooseProject(path))}
          >
            <PlusIcon size={14} /> New chat
          </button>
        )}
        {hidden > 0 && (
          <button className="rail-btn reveal-chats" aria-expanded={all} onClick={() => setAll(!all)}>
            <CaretDownIcon size={13} /> {all ? 'Show less' : 'Show ' + hidden + ' more'}
          </button>
        )}
      </Collapsible.Panel>
    </Collapsible.Root>
  )
}

function moveFocus(event: KeyboardEvent<HTMLElement>) {
  if (event.defaultPrevented || !['ArrowUp', 'ArrowDown'].includes(event.key)) return
  const rows = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('.rail-btn:enabled'))
  const index = rows.findIndex((row) => row === event.target)
  if (index < 0) return
  event.preventDefault()
  rows[index + (event.key === 'ArrowUp' ? -1 : 1)]?.focus()
}

export function Projects({ w, newChat }: { w: Workspace; newChat: () => void }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60000)
    return () => window.clearInterval(timer)
  }, [])
  const groups = useMemo(() => {
    const byPath = new Map(w.projects.map((p) => [p.path, [] as Session[]]))
    for (const s of w.sessions) byPath.get(s.project)?.push(s)
    return w.projects.map((folder) => ({ folder, chats: byPath.get(folder.path)! }))
  }, [w.projects, w.sessions])
  return (
    <>
      <div className="projects-label">
        <h2>Projects</h2>
        <Tip label="Open project" keys={shortcut('O')}>
          <button
            className="icon"
            aria-label="Open project"
            disabled={w.busy}
            onClick={() => void w.chooseProject()}
          >
            <FolderPlusIcon />
          </button>
        </Tip>
      </div>
      <nav aria-label="Project sessions" onKeyDown={moveFocus}>
        {groups.map(({ folder, chats }) => (
          <ProjectGroup
            key={folder.path}
            w={w}
            folder={folder}
            chats={chats}
            now={now}
            newChat={newChat}
          />
        ))}
      </nav>
    </>
  )
}
