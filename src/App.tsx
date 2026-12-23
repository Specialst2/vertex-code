import { useEffect, useRef, useState } from 'react'
import { isTauri } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { Tooltip } from '@base-ui/react/tooltip'
import { IconContext } from '@phosphor-icons/react'
import { Composer } from './Composer'
import { Connect } from './roblox/Connect'
import { StudioPanel } from './roblox/StudioPanel'
import { Conversation } from './Conversation'
import {
  Header,
  QuickOpen,
  Rename,
  Settings,
  Shortcuts,
  Sidebar,
  type Action,
  type Theme,
} from './Navigation'
import { mac } from './controls'
import { useWorkspace } from './workspace'

const icons = { size: 17 }
const clamp = (n: number) => Math.min(322, Math.max(205, n))
const maxRailWidth = () => Math.min(322, Math.floor(window.innerWidth * 0.33))
type Panel = 'settings' | 'search' | 'rename' | 'keys' | null

function Splitter({ size, resize }: { size: number; resize: (n: number) => void }) {
  const [limit, setLimit] = useState(maxRailWidth)
  useEffect(() => {
    const sync = () => setLimit(maxRailWidth())
    window.addEventListener('resize', sync)
    return () => window.removeEventListener('resize', sync)
  }, [])
  const width = Math.min(size, limit)
  return (
    <div
      role="separator"
      aria-label="Resize sidebar"
      aria-orientation="vertical"
      tabIndex={0}
      className="split"
      aria-valuenow={width}
      aria-valuemin={205}
      aria-valuemax={limit}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        document.body.classList.add('resizing')
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId))
          resize(clamp(Math.min(limit, Math.round(e.clientX))))
      }}
      onLostPointerCapture={() => document.body.classList.remove('resizing')}
      onDoubleClick={() => resize(246)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault()
          resize(clamp(Math.min(limit, width + (e.key === 'ArrowLeft' ? -8 : 8))))
        }
      }}
    />
  )
}

export function App() {
  const w = useWorkspace()
  const [panel, setPanel] = useState<Panel>(null)
  const [finding, setFinding] = useState(false)
  useEffect(() => setFinding(false), [w.active, w.approvals.length])
  const [theme, setTheme] = useState<Theme>(
    () => (localStorage.getItem('appearance') as Theme) || 'dark',
  )
  const [sidebar, setSidebar] = useState(() => localStorage.getItem('sidebar') !== 'hidden')
  const [size, resize] = useState(() => clamp(Number(localStorage.getItem('rail-width')) || 246))
  const [compact, setCompact] = useState(() => window.innerWidth < 1090)
  useEffect(() => {
    const update = () => setCompact(window.innerWidth < 1090)
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])
  const showSidebar = !!w.project && sidebar && !(w.studioOpen && compact)
  const active = w.sessions.find((s) => s.id === w.active)
  const landing = !w.active && !w.items.length && !w.turn
  const close = () => setPanel(null)
  function focus() {
    requestAnimationFrame(() => document.getElementById('prompt')?.focus())
  }
  function closeFind() {
    setFinding(false)
    focus()
  }
  function act(action: Action) {
    switch (action) {
      case 'find':
        if (w.items.length && !w.approvals.length) {
          setFinding(true)
          requestAnimationFrame(() =>
            document.querySelector<HTMLInputElement>('.chat-find input')?.select(),
          )
        }
        break
      case 'studio':
        w.setStudioOpen((prev) => !prev)
        break
      case 'open':
        if (!w.busy) void w.chooseProject()
        break
      case 'new':
        if (!w.busy) {
          w.clearSession()
          focus()
        }
        break
      case 'focus':
        focus()
        break
      case 'sidebar':
        if (w.studioOpen && compact) {
          w.setStudioOpen(false)
          setSidebar(true)
        } else setSidebar((prev) => !prev)
        break
      case 'theme':
        setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark')
        break
      case 'rename':
        if (active) setPanel('rename')
        break
      default:
        setPanel(action)
    }
  }
  useEffect(() => {
    const preference = window.matchMedia('(prefers-color-scheme: dark)')
    const sync = () => {
      document.documentElement.dataset.theme =
        theme === 'system' ? (preference.matches ? 'dark' : 'light') : theme
    }
    sync()
    localStorage.setItem('appearance', theme)
    if (isTauri())
      void getCurrentWindow()
        .setTheme(theme === 'system' ? null : theme)
        .catch((e) => w.setError(String(e)))
    preference.addEventListener('change', sync)
    return () => preference.removeEventListener('change', sync)
  }, [theme])
  useEffect(() => {
    localStorage.setItem('rail-width', String(size))
  }, [size])
  useEffect(() => {
    localStorage.setItem('sidebar', sidebar ? 'shown' : 'hidden')
  }, [sidebar])
  const actionRef = useRef<(key: Action) => void>(() => {})
  actionRef.current = (key) => {
    if (document.querySelector('[role=dialog]') && !panel) return
    if (panel) {
      if (key === 'search' && panel === 'search') close()
      return
    }
    act(key)
  }
  useEffect(() => {
    if (mac && isTauri()) {
      const listener = listen<Action>('workspace-action', (e) => actionRef.current(e.payload))
      return () => {
        void listener.then((remove) => remove())
      }
    }
  }, [])
  useEffect(() => {
    const keydown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || e.repeat || document.querySelector('[role=menu]'))
        return
      if (document.querySelector('[role=dialog]')) return
      if (e.key === 'Escape' && finding && !panel) {
        e.preventDefault()
        closeFind()
        return
      }
      if (e.key === 'Escape' && w.studioOpen && !panel && !w.turn) {
        w.setStudioOpen(false)
        focus()
        return
      }
      if (e.key === 'Escape' && (w.turn || w.opening) && !panel && !w.approvals.length) {
        e.preventDefault()
        void w.stop()
        return
      }
      if (!(mac ? e.metaKey : e.ctrlKey) || e.altKey) return
      const keys: Record<string, Action> = {
        '/': 'keys',
        n: 'new',
        o: 'open',
        k: 'search',
        f: 'find',
        b: 'sidebar',
        j: 'studio',
        l: 'focus',
        ',': 'settings',
      }
      const key = e.key.toLowerCase()
      const action = e.shiftKey ? (key === 'l' ? 'theme' : null) : keys[key]
      if (!action) return
      // macOS consumes the native menu accelerators before sending keydown.
      e.preventDefault()
      actionRef.current(action)
    }
    document.addEventListener('keydown', keydown)
    return () => document.removeEventListener('keydown', keydown)
  })
  return (
    <IconContext.Provider value={icons}>
      <Tooltip.Provider delay={450}>
        <div className="app">
          {showSidebar && (
            <div className="rail-shell">
              <Sidebar w={w} size={size} act={act} />
              <Splitter size={size} resize={resize} />
            </div>
          )}
          <main>
            <Header w={w} sidebar={showSidebar} act={act} />
            {!landing && <Conversation w={w} finding={finding} closeFind={closeFind} />}
            <Composer w={w} landing={landing} />
          </main>
          {w.studioOpen && (
            <button
              aria-label="Dismiss Studio panel"
              className="studio-backdrop"
              onClick={() => w.setStudioOpen(false)}
            />
          )}
          {(w.studioOpen || w.shared) && (
            <StudioPanel key={w.project + ':' + (w.shared?.id ?? '')} w={w} />
          )}
        </div>
        {w.setup && <Connect w={w} />}
        {panel === 'settings' && <Settings w={w} close={close} theme={theme} setTheme={setTheme} />}
        {panel === 'keys' && <Shortcuts close={close} />}
        {panel === 'search' && <QuickOpen w={w} close={close} act={act} />}
        {panel === 'rename' && active && <Rename w={w} close={close} session={active} />}
      </Tooltip.Provider>
    </IconContext.Provider>
  )
}
