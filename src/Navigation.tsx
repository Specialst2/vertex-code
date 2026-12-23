import { useEffect, useRef, useState } from 'react'
import {
  ArrowElbowDownLeftIcon,
  CaretUpDownIcon,
  ChatTeardropIcon,
  CheckIcon,
  CircleHalfIcon,
  FolderOpenIcon,
  FolderPlusIcon,
  GearSixIcon,
  KeyboardIcon,
  MagnifyingGlassIcon,
  MoonIcon,
  NotePencilIcon,
  SunIcon,
  PencilSimpleIcon,
  SidebarSimpleIcon,
  CommandIcon,
  ArrowClockwiseIcon,
  DesktopIcon,
  FolderIcon,
  CubeIcon,
} from '@phosphor-icons/react'
import { Choice, connectionLabels, mac, Modal, nameOf, shortcut, Tip } from './controls'
import { Projects } from './Projects'
import { ModelChoices } from './ModelChoices'
import { SidebarGlyph, Vertex } from './Identity'
import type { Session, Workspace } from './workspace'

export type Action =
  | 'new'
  | 'open'
  | 'search'
  | 'find'
  | 'sidebar'
  | 'focus'
  | 'settings'
  | 'keys'
  | 'rename'
  | 'theme'
  | 'studio'
export type Theme = 'light' | 'dark' | 'system'
type Controls = { w: Workspace; act: (action: Action) => void }
type Appearance = { theme: Theme; setTheme: (theme: Theme) => void }

function ProjectPicker({ w, start }: { w: Workspace; start?: () => void }) {
  const options = w.projects.map(({ path }) => ({
    id: path,
    label: nameOf(path),
    hint: path,
    icon: <FolderIcon />,
  }))
  return (
    <Choice
      label={start ? 'New chat in' : 'Switch project'}
      selected={w.project}
      className={start ? 'rail-btn' : 'project-trigger'}
      disabled={w.busy}
      options={[...options, { id: 'open', label: 'Open another project…', icon: <FolderPlusIcon /> }]}
      choose={(id) => {
        if (id === w.project) start?.()
        else void w.chooseProject(id === 'open' ? null : id)
      }}
    >
      {start ? (
        <>
          <NotePencilIcon />
          New chat<kbd>{shortcut('N')}</kbd>
        </>
      ) : (
        <>
          <Vertex size={19} />
          <span className="truncate">{nameOf(w.project)}</span>
          <CaretUpDownIcon size={14} />
        </>
      )}
    </Choice>
  )
}

export function Sidebar({ w, act, size }: { size: number } & Controls) {
  return (
    <aside style={{ width: size }} aria-label="Workspace">
      <div className="rail-top" data-tauri-drag-region>
        {!mac && <Vertex />}
        <Tip label="Hide sidebar" keys={shortcut('B')}>
          <button className="icon" aria-label="Hide sidebar" onClick={() => act('sidebar')}>
            <SidebarGlyph />
          </button>
        </Tip>
      </div>
      <div className="px-3">
        {w.projects.length > 1 ? (
          <ProjectPicker w={w} start={() => act('new')} />
        ) : (
          <button className="rail-btn" disabled={w.busy} onClick={() => act('new')}>
            <NotePencilIcon />
            New chat<kbd>{shortcut('N')}</kbd>
          </button>
        )}
        <button className="rail-btn" onClick={() => act('search')}>
          <MagnifyingGlassIcon />
          Search chats<kbd>{shortcut('K')}</kbd>
        </button>
      </div>
      <Projects w={w} newChat={() => act('new')} />
      <div className="rail-bottom">
        <button className="rail-btn" onClick={() => act('settings')}>
          <GearSixIcon />
          Settings
        </button>
        <Tip label="Keyboard shortcuts" keys={shortcut('/')}>
          <button className="icon" aria-label="Keyboard shortcuts" onClick={() => act('keys')}>
            <KeyboardIcon size={18} />
          </button>
        </Tip>
      </div>
    </aside>
  )
}

export const themeOptions = [
  { id: 'dark', label: 'Dark', icon: <MoonIcon /> },
  { id: 'light', label: 'Light', icon: <SunIcon /> },
  { id: 'system', label: 'System', icon: <DesktopIcon /> },
] as const
function ThemeMenu({ theme, setTheme }: Appearance) {
  const current = themeOptions.find((o) => o.id === theme)!
  return (
    <Choice
      label="Appearance"
      align="end"
      className="value-btn"
      options={[...themeOptions]}
      selected={theme}
      choose={(v) => setTheme(v as Theme)}
    >
      {current.icon}
      {current.label}
      <CaretUpDownIcon size={14} />
    </Choice>
  )
}
export function Header({ w, act, sidebar }: Controls & { sidebar: boolean }) {
  const session = w.sessions.find((s) => s.id === w.active)
  return (
    <header data-tauri-drag-region className={!sidebar && mac ? 'reserve-lights' : ''}>
      {!sidebar && w.project && (
        <>
          <Tip label="Show sidebar" keys={shortcut('B')}>
            <button className="icon" aria-label="Show sidebar" onClick={() => act('sidebar')}>
              <SidebarGlyph />
            </button>
          </Tip>
          <Tip label="New chat" keys={shortcut('N')}>
            <button className="icon" aria-label="New chat" disabled={w.busy} onClick={() => act('new')}>
              <NotePencilIcon />
            </button>
          </Tip>
        </>
      )}
      <div className="crumb" data-tauri-drag-region>
        {!w.project || (sidebar && w.projects.length === 1) ? (
          <span className="wordmark">
            <Vertex size={20} />
            Vertex Code
          </span>
        ) : (
          <ProjectPicker w={w} />
        )}
        {session && <span className="slash">/</span>}
        {session ? (
          <button className="session-title" title="Rename session" onClick={() => act('rename')}>
            <span className="truncate">{session.title}</span>
            <PencilSimpleIcon size={13} />
          </button>
        ) : null}
      </div>
      <div className="toolbar">
        {!sidebar && (
          <Tip label="Settings" keys={shortcut(',')}>
            <button className="icon" aria-label="Settings" onClick={() => act('settings')}>
              <GearSixIcon />
            </button>
          </Tip>
        )}
        {w.project && (
          <Tip label="Studio tools" keys={shortcut('J')}>
            <button
              className="studio-toggle"
              aria-label="Studio tools"
              aria-expanded={w.studioOpen}
              onClick={() => act('studio')}
            >
              <CubeIcon weight={w.studioOpen ? 'duotone' : 'regular'} />
              <span>Studio tools</span>
            </button>
          </Tip>
        )}
      </div>
    </header>
  )
}

export function Settings({
  w,
  theme,
  setTheme,
  close,
}: { w: Workspace; close: () => void } & Appearance) {
  return (
    <Modal title="Settings" close={close}>
      <div className="pref">
        <div>
          <h3>Appearance</h3>
        </div>
        <ThemeMenu theme={theme} setTheme={setTheme} />
      </div>
      <div className="pref">
        <div>
          <h3>Codex</h3>
          <p>
            <span className="status-light" data-state={w.connection} />
            {w.connection === 'ready' ? 'Connected with ChatGPT' : connectionLabels[w.connection]}
          </p>
        </div>
        <button
          className="secondary"
          disabled={w.busy || w.connection === 'connecting'}
          onClick={() => void w.connect()}
        >
          <ArrowClockwiseIcon />
          Reconnect
        </button>
      </div>
      {w.connection === 'signIn' && (
        <button className="primary mb-3" disabled={w.loggingIn} onClick={() => void w.login()}>
          {w.loggingIn ? 'Continue in browser…' : 'Sign in with ChatGPT'}
        </button>
      )}
      {w.error && w.connection !== 'ready' && <p role="alert">{w.error}</p>}
      <ModelChoices w={w} settings />
      <div className="pref access-pref">
        <div>
          <h3>Local files</h3>
          <p>Resets to read only when you change projects or restart.</p>
        </div>
        <Access w={w} />
      </div>
      <div className="about">
        <Vertex size={22} />
        <span>Vertex Code 0.7.0</span>
        <span className="ml-auto">Spec Builds</span>
      </div>
    </Modal>
  )
}

function Access({ w }: { w: Workspace }) {
  return (
    <Choice
      label="Local files"
      className="value-btn"
      align="end"
      disabled={w.busy}
      selected={w.writable ? 'write' : 'read'}
      choose={(id) => w.setWritable(id === 'write')}
      options={[
        { id: 'read', label: 'Read only', hint: 'Ask before granting write access.' },
        { id: 'write', label: 'Workspace write', hint: 'Allow edits in this project.' },
      ]}
    >
      <span>{w.writable ? 'Workspace write' : 'Read only'}</span>
      <CaretUpDownIcon size={14} />
    </Choice>
  )
}

export function Rename({ session, w, close }: { session: Session; w: Workspace; close: () => void }) {
  const [title, setTitle] = useState(session.title)
  const [error, setError] = useState('')
  return (
    <Modal title="Rename session" close={close}>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          try {
            await w.rename(session.id, title)
            close()
          } catch (e) {
            setError(String(e))
          }
        }}
      >
        <input
          aria-label="Session title"
          value={title}
          onFocus={(e) => e.target.select()}
          maxLength={120}
          onChange={(e) => setTitle(e.target.value)}
        />
        {error && <p role="alert">{error}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className="secondary" onClick={close}>
            Cancel
          </button>
          <button className="primary" disabled={!title.trim()}>
            <CheckIcon />
            Save
          </button>
        </div>
      </form>
    </Modal>
  )
}

const commands = [
  ['new', 'New chat', 'N', NotePencilIcon],
  ['open', 'Open project', 'O', FolderOpenIcon],
  ['search', 'Search chats', 'K', MagnifyingGlassIcon],
  ['find', 'Find in conversation', 'F', MagnifyingGlassIcon],
  ['focus', 'Focus prompt', 'L', CommandIcon],
  ['sidebar', 'Toggle sidebar', 'B', SidebarSimpleIcon],
  ['studio', 'Toggle Roblox Studio', 'J', CubeIcon],
  ['theme', 'Switch theme', '⇧L', CircleHalfIcon],
  ['settings', 'Settings', ',', GearSixIcon],
  ['keys', 'Keyboard shortcuts', '/', KeyboardIcon],
] as const
export function Shortcuts({ close }: { close: () => void }) {
  return (
    <Modal title="Keyboard shortcuts" close={close}>
      {[
        ...commands.map(([, title, key]) => [title, shortcut(!mac && key === '⇧L' ? 'Shift+L' : key)]),
        ['Send prompt', 'Enter'],
        ['Insert line break', 'Shift + Enter'],
        ['Recall prompt text from an empty draft', '↑ / ↓'],
        ['Paste an image into a draft', shortcut('V')],
        ['Stop turn', 'Esc'],
      ].map(([label, key]) => (
        <div key={label} className="key-row">
          {label}
          <kbd>{key}</kbd>
        </div>
      ))}
    </Modal>
  )
}

export function QuickOpen({ w, act, close }: Controls & { close: () => void }) {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  const rows = [
    ...w.sessions.map((s) => ({
      title: s.title,
      kind: nameOf(s.project),
      icon: ChatTeardropIcon,
      run: () => void w.resume(s.id),
      disabled: w.busy || (w.connection !== 'ready' && !s.hasReviews),
    })),
    ...commands
      .filter(([a]) => a !== 'search')
      .map(([action, title, key, icon]) => ({
        title,
        kind: shortcut(!mac && key === '⇧L' ? 'Shift+L' : key),
        icon,
        run: () => act(action),
        disabled:
          (w.busy && ['new', 'open'].includes(action)) ||
          (action === 'find' && (!w.items.length || !!w.approvals.length)),
      })),
    ...w.projects
      .filter((p) => p.path !== w.project)
      .map(({ path }) => ({
        title: nameOf(path),
        kind: 'Project',
        icon: FolderIcon,
        run: () => void w.chooseProject(path),
        disabled: w.busy,
      })),
  ].filter((row) => !row.disabled && row.title.toLowerCase().includes(query.trim().toLowerCase()))
  function run(i: number) {
    const row = rows[i]
    if (row) {
      close()
      row.run()
    }
  }
  useEffect(() => {
    list.current?.children[index]?.scrollIntoView({ block: 'nearest' })
  }, [index])
  return (
    <Modal title="Search chats" close={close} search>
      <div className="quick-input">
        <MagnifyingGlassIcon size={20} />
        <input
          role="combobox"
          aria-label="Search sessions and commands"
          aria-expanded
          aria-controls="results"
          aria-autocomplete="list"
          aria-activedescendant={rows[index] ? 'command-' + index : undefined}
          placeholder="Search sessions and commands…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setIndex(0)
          }}
          onKeyDown={(e) => {
            if (!rows.length || e.nativeEvent.isComposing) return
            if (e.key === 'Enter') {
              e.preventDefault()
              run(index)
            }
            if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
              e.preventDefault()
              setIndex((index + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length)
            }
          }}
        />
        <button onClick={close} aria-label="Close quick open">
          <kbd>Esc</kbd>
        </button>
      </div>
      <div role="listbox" id="results" aria-label="Results" ref={list} className="results">
        {rows.map(({ title, kind, icon: Icon }, i) => (
          <button
            key={i}
            type="button"
            tabIndex={-1}
            role="option"
            aria-selected={index === i}
            id={'command-' + i}
            onPointerMove={() => setIndex(i)}
            onClick={() => run(i)}
          >
            <Icon />
            <span className="truncate">{title}</span>
            <small>{kind}</small>
            {index === i && <ArrowElbowDownLeftIcon size={14} />}
          </button>
        ))}
        {!rows.length && <p>No matching sessions or commands</p>}
      </div>
    </Modal>
  )
}
