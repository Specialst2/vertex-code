import { Popover } from '@base-ui/react/popover'
import { CaretDownIcon, CheckIcon, MagnifyingGlassIcon } from '@phosphor-icons/react'
import { useRef, useState, type KeyboardEvent } from 'react'
import { effortLabel } from './models'
import type { Workspace } from './workspace'

function ModelMenu({ w, close }: { w: Workspace; close: () => void }) {
  const [query, setQuery] = useState('')
  const search = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const levels = useRef<HTMLDivElement>(null)
  const selected = w.model
  const normalize = (s: string) => s.toLowerCase().replace(/[\s._-]/g, '')
  const matches = w.models.filter((m) =>
    [m.name, m.id].some((value) => normalize(value).includes(normalize(query))),
  )
  const showLevels = w.effort && matches.includes(selected)

  function navigate(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing) return
    const { key, target } = event
    const inSearch = target === search.current
    const inLevels = levels.current?.contains(target as Node)
    const container = inLevels ? levels.current : list.current
    const rows = Array.from(container?.querySelectorAll('button') ?? [])
    const index = rows.findIndex((row) => row === target)
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      event.preventDefault()
      if (inSearch) (key === 'ArrowDown' ? rows[0] : rows.at(-1))?.focus()
      else if (!inLevels && index === 0 && key === 'ArrowUp') search.current?.focus()
      else rows[(index + (key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length]?.focus()
    } else if (inSearch && key === 'Enter') {
      event.preventDefault()
      rows[0]?.click()
    } else if (
      key === 'ArrowRight' &&
      !inSearch &&
      !inLevels &&
      rows[index]?.getAttribute('aria-pressed') === 'true'
    ) {
      levels.current?.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus()
    } else if (key === 'ArrowLeft' && inLevels) {
      const current = list.current?.querySelector<HTMLButtonElement>('[aria-pressed=true]')
      ;(current ?? search.current)?.focus()
    }
  }

  return (
    <div className="model-browser" onKeyDown={navigate}>
      <div className="model-search">
        <MagnifyingGlassIcon size={16} />
        <input
          ref={search}
          type="text"
          placeholder="Search models"
          aria-label="Search models"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
        <Popover.Close aria-label="Close model picker">
          <kbd>Esc</kbd>
        </Popover.Close>
      </div>
      <div className="model-columns">
        <div ref={list} className="model-list" role="group" aria-label="Models">
          {matches.map((m) => (
            <button
              className="menu-row"
              key={m.id}
              title={m.name}
              aria-pressed={m.id === selected.id}
              onClick={() => {
                if (m.id !== selected.id) w.chooseModel(m.id)
                if (!m.efforts.length) close()
              }}
            >
              <span className="truncate">{m.name}</span>
              {m.id === selected.id && <CheckIcon size={14} weight="bold" />}
            </button>
          ))}
          {!matches.length && <p role="status">No matching models</p>}
        </div>
        {showLevels && (
          <div ref={levels} className="model-levels" role="group" aria-label="Reasoning effort">
            <div className="menu-title">Reasoning</div>
            {selected.efforts.map((level) => (
              <button
                className="menu-row"
                key={level}
                aria-pressed={level === w.effort}
                onClick={() => {
                  if (level !== w.effort) w.setReasoning(level)
                  close()
                }}
              >
                {effortLabel(level)}
                {level === w.effort && <CheckIcon size={14} weight="bold" />}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export function ModelChoices({ w, settings = false }: { w: Workspace; settings?: boolean }) {
  const [open, setOpen] = useState(false)
  if (!w.model) return null
  const level = w.effort && effortLabel(w.effort)
  const label = w.busy ? 'Model and reasoning for next message' : 'Model and reasoning'
  const picker = (
    <Popover.Root open={open && w.connection === 'ready'} onOpenChange={setOpen} modal="trap-focus">
      <Popover.Trigger
        aria-label={[label, w.model.name, level].filter(Boolean).join(', ')}
        title={label}
        className={settings ? 'value-btn model-trigger' : 'picker model-trigger'}
        disabled={w.connection !== 'ready'}
      >
        <span className="truncate">{w.model.name}</span>
        {level && <span className="model-effort">{level}</span>}
        <CaretDownIcon size={12} />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          className="menu-layer"
          side="top"
          align="end"
          sideOffset={6}
          collisionPadding={12}
        >
          <Popover.Popup
            className="menu model-popup"
            aria-label={label}
            finalFocus={settings ? true : () => document.getElementById('prompt') ?? true}
          >
            <ModelMenu w={w} close={() => setOpen(false)} />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
  return settings ? (
    <div className="pref">
      <h3>Model</h3>
      {picker}
    </div>
  ) : (
    picker
  )
}
