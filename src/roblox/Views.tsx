import { lazy, Suspense, useState } from 'react'
import {
  ArrowLeftIcon,
  CameraIcon,
  CaretDownIcon,
  CaretRightIcon,
  ChatTeardropIcon,
  CodeIcon,
  CubeIcon,
  BoundingBoxIcon,
  FileCodeIcon,
  FolderIcon,
  MagnifyingGlassIcon,
  MountainsIcon,
  StackIcon,
  SunIcon,
  UsersIcon,
  XIcon,
  type Icon,
} from '@phosphor-icons/react'
import type { Workspace } from '../workspace'
import { Copy, Tip } from '../controls'
import { type Instance, type Inspection, useQuery } from './studio'

const Syntax = lazy(() => import('../Syntax'))
type Props = { id: string; tools: string[]; w: Workspace }
const scripts = ['ModuleScript', 'LocalScript', 'Script']
const services = [
  'Workspace',
  'Players',
  'Lighting',
  'ReplicatedFirst',
  'ReplicatedStorage',
  'ServerScriptService',
  'ServerStorage',
  'StarterGui',
  'StarterPack',
  'StarterPlayer',
  'Teams',
  'SoundService',
  'TextChatService',
]
const icons: Record<string, Icon> = {
  Workspace: BoundingBoxIcon,
  Model: BoundingBoxIcon,
  Terrain: MountainsIcon,
  Folder: FolderIcon,
  Camera: CameraIcon,
  Players: UsersIcon,
  Lighting: SunIcon,
  ServerScriptService: CodeIcon,
  ServerStorage: StackIcon,
  ReplicatedStorage: StackIcon,
}
const rank = (key: string, order: string[]) => (order.includes(key) ? order.indexOf(key) : order.length)
function classIcon(type: string) {
  if (scripts.includes(type)) return FileCodeIcon
  return Object.hasOwn(icons, type) ? icons[type] : CubeIcon
}

function Note({ error, children }: { error?: string; children?: string }) {
  return (
    <p className="studio-note" role={error ? 'alert' : 'status'}>
      {error || children || 'Reading Studio…'}
    </p>
  )
}
function Ask({ w, path }: { w: Workspace; path: string }) {
  return (
    <Tip label="Add Studio path to prompt">
      <button
        className="icon"
        disabled={w.busy || w.preview}
        aria-label="Add Studio path to prompt"
        onClick={() => {
          w.setDraft(
            (previous) =>
              (previous ? previous + ' ' : '') + 'Studio instance ' + JSON.stringify(path) + ' ',
          )
          document.getElementById('prompt')?.focus()
        }}
      >
        <ChatTeardropIcon />
      </button>
    </Tip>
  )
}
type TreeProps = { id: string; level: number; selected?: Instance; select: (n: Instance) => void }
function Branch({ item, ...props }: TreeProps & { item: Instance }) {
  const [open, toggle] = useState(item.path === 'Workspace' && props.level === 0)
  const { level, selected, select } = props
  const Icon = classIcon(item.className)
  const hasChildren = item.children > 0
  return (
    <li>
      <div
        className="node"
        data-selected={selected?.path === item.path}
        style={{ paddingLeft: Math.min(level, 8) * 14 }}
      >
        {hasChildren ? (
          <button
            className="expand"
            aria-label={(open ? 'Collapse ' : 'Expand ') + item.name}
            aria-expanded={open}
            onClick={() => toggle(!open)}
          >
            {open ? <CaretDownIcon size={11} /> : <CaretRightIcon size={11} />}
          </button>
        ) : (
          <span className="expand" />
        )}
        <button
          className="node-name"
          title={item.path + ' · ' + item.className}
          aria-pressed={selected?.path === item.path}
          onClick={() => select(item)}
        >
          <Icon size={15} weight="duotone" />
          <span className="truncate">{item.name}</span>
        </button>
      </div>
      {open && hasChildren && <Tree {...props} level={level + 1} path={item.path} />}
    </li>
  )
}
function Tree({ path, ...props }: TreeProps & { path: string }) {
  const { data, error } = useQuery<Instance[]>(props.id, 'children', path)
  if (!data) return <Note error={error} />
  if (!data.length) return <Note>No instances found.</Note>
  const items = path
    ? data
    : [...data].sort(
        (a, b) => rank(a.name, services) - rank(b.name, services) || a.name.localeCompare(b.name),
      )
  const primary = path ? items : items.filter((item) => services.includes(item.name))
  const other = path ? [] : items.filter((item) => !services.includes(item.name))
  const render = (item: Instance, i: number) => <Branch key={i + item.path} item={item} {...props} />
  return (
    <ul aria-label={path || 'Studio services'}>
      {primary.map(render)}
      {!!other.length && (
        <li>
          <details className="other-services">
            <summary>
              <CaretRightIcon size={11} />
              Other services <small>{other.length}</small>
            </summary>
            <ul>{other.map(render)}</ul>
          </details>
        </li>
      )}
      {items.length >= 249 && <li className="studio-note">Showing the first results from Studio.</li>}
    </ul>
  )
}

function PropertyValue({ name, value }: { name: string; value: unknown }) {
  if (typeof value !== 'string') return JSON.stringify(value)
  if (name === 'Color') {
    const parts = value.split(',').map((part) => part.trim())
    if (parts.length === 3 && parts.every((n) => n !== '' && Number(n) >= 0 && Number(n) <= 1)) {
      const hex =
        '#' +
        parts
          .map((n) =>
            Math.round(Number(n) * 255)
              .toString(16)
              .padStart(2, '0'),
          )
          .join('')
          .toUpperCase()
      return (
        <span className="studio-color" title={value}>
          <i aria-hidden="true" style={{ backgroundColor: hex }} />
          {hex}
        </span>
      )
    }
  }
  if (name && value.startsWith('Enum.')) return <span title={value}>{value.split('.').pop()}</span>
  return value
}

function Properties({ id, path }: { id: string; path: string }) {
  const { data, error } = useQuery<Inspection[]>(id, 'inspect', path)
  if (!data) return <Note error={error} />
  const order = [
    'Size',
    'Position',
    'Anchored',
    'Material',
    'Color',
    'Transparency',
    'CanCollide',
    'Enabled',
  ]
  return (
    <div className="inspect-scroll">
      {data.map((entry, i) => (
        <div key={i}>
          {data.length > 1 && (
            <h4>
              Match {i + 1} · {entry.className}
            </h4>
          )}
          {[entry.properties, entry.attributes].map(
            (group, index) =>
              group &&
              Object.keys(group).length > 0 && (
                <div key={index}>
                  {index === 1 && <h4>Attributes</h4>}
                  <dl>
                    {Object.keys(group)
                      .sort((a, b) => rank(a, order) - rank(b, order) || a.localeCompare(b))
                      .map((key) => {
                        const value = group[key]
                        return (
                          <div key={key}>
                            <dt>{key}</dt>
                            <dd>
                              <PropertyValue name={index === 0 ? key : ''} value={value} />
                            </dd>
                          </div>
                        )
                      })}
                  </dl>
                </div>
              ),
          )}
        </div>
      ))}
    </div>
  )
}
export function Explorer({
  id,
  tools,
  w,
  item,
  select,
}: Props & { item?: Instance; select: (n?: Instance) => void }) {
  const [reading, read] = useState(false)
  if (reading && item) return <Reader item={item} id={id} w={w} back={() => read(false)} />
  return (
    <>
      <div className="tree">
        <Tree path="" level={0} id={id} selected={item} select={select} />
      </div>
      {item && (
        <section className="inspector" aria-label="Instance properties">
          <div className="inspect-head">
            <div title={item.path}>
              <h3 className="truncate">{item.name}</h3>
              <small>{item.className}</small>
            </div>
            {scripts.includes(item.className) && tools.includes('script_read') && (
              <button
                className="icon"
                aria-label="Read script"
                title="Read script"
                onClick={() => read(true)}
              >
                <FileCodeIcon />
              </button>
            )}
            {w.shared?.id === id && <Ask w={w} path={item.path} />}
            <Copy text={item.path} label="Copy Studio path" />
            <button className="icon" aria-label="Close properties" onClick={() => select(undefined)}>
              <XIcon />
            </button>
          </div>
          {tools.includes('inspect_instance') ? (
            <Properties id={id} path={item.path} key={item.path} />
          ) : (
            <Note>Studio doesn’t offer property inspection.</Note>
          )}
        </section>
      )}
    </>
  )
}
function Reader({ item, id, w, back }: { item: Instance; id: string; w: Workspace; back: () => void }) {
  const [from, page] = useState(1)
  const { data, error } = useQuery<string>(id, 'source', item.path, from)
  return (
    <>
      <div className="inspect-head">
        <button className="icon" aria-label="Back" onClick={back}>
          <ArrowLeftIcon />
        </button>
        <div title={item.path}>
          <h3 className="truncate">{item.name}</h3>
          <small>{item.className}</small>
        </div>
        {w.shared?.id === id && <Ask w={w} path={item.path} />}
        <Copy text={item.path} label="Copy Studio path" />
      </div>
      {data ? (
        <pre className="source" key={from}>
          <Suspense fallback={data}>
            <Syntax code={data} language="luau" />
          </Suspense>
        </pre>
      ) : (
        <Note error={error}>{data === '' ? 'No script text returned.' : undefined}</Note>
      )}
      <div className="reader-nav">
        <button className="plain" disabled={from === 1} onClick={() => page(from - 150)}>
          Previous
        </button>
        <small>From line {from}</small>
        <button
          className="plain"
          disabled={!data || data.trimEnd().split('\n').length < 150}
          onClick={() => page(from + 150)}
        >
          Next
        </button>
      </div>
    </>
  )
}
export function Scripts({ id, tools, w }: Props) {
  const { data, error } = useQuery<Instance[]>(id, 'scripts')
  const [term, filter] = useState('')
  const [item, select] = useState<Instance>()
  if (item) return <Reader id={id} item={item} w={w} back={() => select(undefined)} />
  if (!data) return <Note error={error} />
  const result = data.filter((row) => row.path.toLowerCase().includes(term.toLowerCase()))
  const supported = tools.includes('script_read')
  return (
    <>
      <label className="studio-filter">
        <MagnifyingGlassIcon />
        <input
          aria-label="Filter scripts"
          type="search"
          placeholder="Filter scripts by path"
          value={term}
          onChange={(e) => filter(e.target.value)}
        />
      </label>
      <div className="script-list">
        {!supported && <Note>Studio doesn’t offer script reading.</Note>}
        {!result.length && (
          <Note>{term ? 'No matching scripts.' : 'No scripts found in the first 10 levels.'}</Note>
        )}
        {result.map((row, i) => (
          <button
            key={i + row.path}
            className="place-row"
            disabled={!supported}
            title={row.path}
            onClick={() => select(row)}
          >
            <FileCodeIcon />
            <span className="truncate">
              {row.name}
              <small>{row.path}</small>
            </span>
          </button>
        ))}
        {data.length >= 200 && <Note>Showing the first 200 scripts.</Note>}
      </div>
    </>
  )
}
export function Output({ id }: { id: string }) {
  const { data, error } = useQuery<string>(id, 'output')
  const [issues, filter] = useState(false)
  if (!data) return <Note error={error}>{data === '' ? 'Studio output is empty.' : undefined}</Note>
  function level(line: string) {
    return /error|exception|failed|stack begin/i.test(line)
      ? 'error'
      : /warn/i.test(line)
        ? 'warning'
        : 'info'
  }
  const lines = data.split('\n').filter((line) => !issues || level(line) !== 'info')
  return (
    <>
      <label className="output-filter">
        <input type="checkbox" checked={issues} onChange={(e) => filter(e.target.checked)} />
        Error and warning keywords only
      </label>
      <div className="studio-log" tabIndex={0} aria-label="Recent Studio output">
        {lines.map((line, i) => (
          <pre key={i} data-level={level(line)}>
            {line}
          </pre>
        ))}
        {!lines.length && <Note>No matching messages.</Note>}
      </div>
    </>
  )
}
