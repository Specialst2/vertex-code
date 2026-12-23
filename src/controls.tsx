import { Dialog } from '@base-ui/react/dialog'
import { Menu } from '@base-ui/react/menu'
import { Tooltip } from '@base-ui/react/tooltip'
import { CheckIcon, CopyIcon, XIcon } from '@phosphor-icons/react'
import { useState, type ReactNode, type ReactElement } from 'react'

export const mac = /Mac/.test(navigator.platform)
export const shortcut = (key: string) => (mac ? '⌘' : 'Ctrl+') + key
export const nameOf = (path: string) => path.split(/[/\\]/).filter(Boolean).pop() || path
export const connectionLabels = {
  connecting: 'Connecting…',
  ready: 'Codex connected',
  signIn: 'Sign in required',
  offline: 'Disconnected',
}

export function Tip({
  label,
  children,
  keys,
}: {
  label: string
  children: ReactElement
  keys?: string
}) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger render={children} />
      <Tooltip.Portal>
        <Tooltip.Positioner className="tip-layer" sideOffset={6}>
          <Tooltip.Popup className="tip">
            {label}
            {keys && <kbd>{keys}</kbd>}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

type Option = { id: string; label: string; icon?: ReactNode; hint?: string; disabled?: boolean }
type ChoiceProps = {
  label: string
  children: ReactNode
  options: Option[]
  selected?: string
  choose: (id: string) => void
  className?: string
  align?: 'start' | 'end'
  side?: 'top' | 'bottom'
  disabled?: boolean
}
export function Choice({
  label,
  children,
  options,
  selected,
  choose,
  className,
  align = 'start',
  side = 'bottom',
  disabled,
}: ChoiceProps) {
  const current = options.find((option) => option.id === selected)
  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label={current ? label + ', ' + current.label : label}
        title={label}
        className={className}
        disabled={disabled}
      >
        {children}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner
          className="menu-layer"
          align={align}
          side={side}
          sideOffset={5}
          collisionPadding={12}
        >
          <Menu.Popup className="menu">
            <div className="menu-scroll">
              <Menu.Group>
                <Menu.GroupLabel className="menu-title">{label}</Menu.GroupLabel>
                {options.map((option) => (
                  <Menu.Item
                    key={option.id}
                    className="menu-row"
                    disabled={option.disabled}
                    onClick={() => choose(option.id)}
                  >
                    {option.icon}
                    <span className="min-w-0 flex-1 truncate">
                      {option.label}
                      {option.hint && (
                        <small className="block truncate" title={option.hint}>
                          {option.hint}
                        </small>
                      )}
                    </span>
                    {selected === option.id && (
                      <CheckIcon size={14} weight="bold" aria-label="Selected" />
                    )}
                  </Menu.Item>
                ))}
              </Menu.Group>
            </div>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}

export function Modal({
  title,
  children,
  close,
  search = false,
}: {
  title: string
  children: ReactNode
  close: () => void
  search?: boolean
}) {
  return (
    <Dialog.Root
      defaultOpen
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="veil" />
        <Dialog.Viewport className={search ? 'dialog-viewport quick' : 'dialog-viewport'}>
          <Dialog.Popup
            className="modal"
            initialFocus={() => document.querySelector<HTMLInputElement>('.modal input') ?? true}
          >
            <div className={search ? 'sr-only' : 'modal-head'}>
              <Dialog.Title>{title}</Dialog.Title>
              {!search && (
                <Dialog.Close aria-label="Close" className="icon">
                  <XIcon />
                </Dialog.Close>
              )}
            </div>
            {children}
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

export function Copy({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [result, setResult] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setResult('Copied')
    } catch {
      setResult('Copy failed')
    }
    setTimeout(() => setResult(''), 1700)
  }
  return (
    <Tip label={result || label}>
      <button className="icon copy" onClick={copy} aria-label={result || label}>
        {result === 'Copied' ? <CheckIcon /> : result ? <XIcon /> : <CopyIcon />}
        <span role="status" className="sr-only">
          {result}
        </span>
      </button>
    </Tip>
  )
}
