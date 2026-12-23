import { useEffect, useLayoutEffect, useRef } from 'react'
import {
  ArrowUpIcon,
  CameraIcon,
  ImageIcon,
  CubeIcon,
  FileCodeIcon,
  TerminalIcon,
  PlusIcon,
  CaretDownIcon,
  CircleNotchIcon,
  FolderOpenIcon,
  GitDiffIcon,
  StackIcon,
  StopIcon,
  TestTubeIcon,
  WarningCircleIcon,
  XIcon,
  PlugsConnectedIcon,
} from '@phosphor-icons/react'
import { ModelChoices } from './ModelChoices'
import { Images } from './Visuals'
import type { Workspace } from './workspace'
import { Vertex } from './Identity'
import { Request } from './Activity'
import { Choice, shortcut, Tip } from './controls'

const starters = [
  {
    label: 'Explore codebase',
    icon: StackIcon,
    prompt:
      'Map out this project. Explain the main components, how they connect, and where to start reading.',
  },
  {
    label: 'Review changes',
    icon: GitDiffIcon,
    prompt:
      'Review the current local changes for bugs and regressions. Point to the relevant files and lines.',
  },
  {
    label: 'Run tests',
    icon: TestTubeIcon,
    prompt:
      'Find and run the relevant tests for this project. Summarize any failures and suggest next steps.',
  },
]

const authorStarters = [
  { label: 'Build feature', icon: CubeIcon, prompt: 'In the attached Studio place, build ' },
  {
    label: 'Review scripts',
    icon: FileCodeIcon,
    prompt: 'Inspect the main gameplay scripts in Studio. Identify problems before suggesting changes.',
  },
  {
    label: 'Playtest',
    icon: TerminalIcon,
    prompt:
      'Run a Studio playtest, check runtime output and propose fixes for any errors. Return to Edit mode.',
  },
]
const studioStarters = [
  {
    label: 'Explore place',
    icon: CubeIcon,
    prompt:
      'Inspect the attached Studio place in Edit mode. Summarize the top-level Workspace objects and how they fit together. Keep the search shallow.',
  },
  {
    label: 'Find scripts',
    icon: FileCodeIcon,
    prompt:
      'Use Studio to find the main scripts in this place. List their paths and roles without editing anything.',
  },
  {
    label: 'Check output',
    icon: TerminalIcon,
    prompt:
      'Check recent Studio output for errors and warnings. Summarize likely causes and suggest the next debugging step.',
  },
]

function Welcome({ w }: { w: Workspace }) {
  const missing = w.installed?.codex === false
  return (
    <div className="intro">
      <Vertex size={46} />
      {w.connection === 'connecting' ? (
        <p role="status">{w.loading || 'Connecting to Codex…'}</p>
      ) : w.connection === 'offline' ? (
        <>
          <h1>{missing ? 'Install Codex to get started' : 'Let’s reconnect Codex'}</h1>
          <p>
            {missing
              ? 'Install the Codex CLI using OpenAI’s guide. Then come back here and try again.'
              : 'Check your connection and try again.'}
          </p>
          <div className="flex gap-2">
            {missing && (
              <button className="primary" onClick={() => void w.guide(false)}>
                Open install guide
              </button>
            )}
            <button className="secondary" onClick={() => void w.connect()}>
              Try again
            </button>
            {w.shared && (
              <button className="plain" onClick={() => void w.connect(null)}>
                Disconnect Studio
              </button>
            )}
          </div>
          {w.error && (
            <details>
              <summary>Connection details</summary>
              {w.error}
            </details>
          )}
        </>
      ) : w.connection === 'signIn' ? (
        <>
          <h1>Connect Codex</h1>
          <p>Sign in with ChatGPT to start building Roblox games.</p>
          <button className="primary open-folder" disabled={w.loggingIn} onClick={() => void w.login()}>
            {w.loggingIn ? 'Continue in your browser…' : 'Sign in with ChatGPT'}
          </button>
        </>
      ) : !w.project ? (
        <>
          <h1>Build your first Roblox game</h1>
          <p>Open a game or a new Baseplate in Studio to get started.</p>
          <button
            className="primary open-folder"
            disabled={w.busy}
            onClick={() => w.setSetup('connect')}
          >
            <CubeIcon />
            Connect Roblox Studio
          </button>
          <button className="plain" disabled={w.busy} onClick={() => void w.chooseProject()}>
            <FolderOpenIcon />
            Open a local folder
          </button>
        </>
      ) : (
        <h1>What do you want to build?</h1>
      )}
    </div>
  )
}

function Notice({ w }: { w: Workspace }) {
  const offline = w.connection === 'offline'
  if (!w.error && !offline && !(w.active && w.connection === 'signIn')) return null
  return (
    <div className="notice" role="alert">
      {offline ? <PlugsConnectedIcon /> : <WarningCircleIcon />}
      <span>
        {w.error || (offline ? 'Codex is disconnected.' : 'Sign in to continue this session.')}
      </span>
      {offline && (
        <button className="secondary" onClick={() => void w.connect()}>
          Reconnect
        </button>
      )}
      {w.active && w.connection === 'signIn' && (
        <button className="secondary" disabled={w.loggingIn} onClick={() => void w.login()}>
          Sign in
        </button>
      )}
      {!offline && w.error && (
        <button className="icon" aria-label="Dismiss error" onClick={() => w.setError('')}>
          <XIcon />
        </button>
      )}
    </div>
  )
}

function Prompt({ w, landing }: { w: Workspace; landing: boolean }) {
  const input = useRef<HTMLTextAreaElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const recalled = useRef<number | null>(null)
  const noImages = !w.model?.vision || w.images.length >= 3
  const hint = !w.model?.vision
    ? 'Choose a vision model'
    : w.images.length >= 3
      ? 'Three images attached'
      : 'PNG or JPEG · up to 12 MiB · ' + shortcut('V') + ' to paste'
  const ready = w.connection === 'ready'
  const prompts = !w.shared ? starters : w.studioMode === 'read' ? studioStarters : authorStarters
  const menuSide = landing ? 'bottom' : 'top'
  function recall(direction: -1 | 1) {
    if (w.draft && recalled.current === null) return false
    const history = w.items.filter((item) => item.kind === 'user' && item.text)
    const at = w.draft ? recalled.current : history.length
    if (at === null || (w.draft && history[at]?.text !== w.draft)) return false
    const next = at + direction
    if (next < 0 || next > history.length) return false
    recalled.current = next === history.length ? null : next
    w.setDraft(history[next]?.text ?? '')
    return true
  }
  useEffect(() => {
    if (
      !w.busy &&
      ready &&
      !document.querySelector('[role=dialog], [role=menu], .chat-find:focus-within')
    )
      input.current?.focus()
  }, [w.active, w.busy, w.project, ready])
  useLayoutEffect(() => {
    const field = input.current!
    function fit() {
      field.style.height = 'auto'
      field.style.height = field.scrollHeight + 'px'
    }
    fit()
    let width = field.clientWidth
    const observer = new ResizeObserver(() => {
      if (width !== field.clientWidth) {
        width = field.clientWidth
        fit()
      }
    })
    observer.observe(field)
    return () => observer.disconnect()
  }, [w.draft])

  return (
    <>
      <div className="composer">
        <input
          hidden
          ref={picker}
          type="file"
          accept="image/png,image/jpeg"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file) void w.attach([file])
          }}
        />
        <Images images={w.images} remove={w.loading ? undefined : w.removeImage} />
        <textarea
          id="prompt"
          ref={input}
          aria-label="Prompt"
          placeholder={
            landing
              ? w.shared && w.studioMode === 'read'
                ? 'Ask about your game…'
                : 'Describe your game or an idea…'
              : 'Ask a follow-up…'
          }
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          rows={1}
          disabled={!!w.loading}
          value={w.draft}
          onPaste={(e) => {
            const files = Array.from(e.clipboardData.files)
            if (!files.length || e.clipboardData.getData('text/plain')) return
            e.preventDefault()
            void w.attach(files)
          }}
          onChange={(e) => {
            recalled.current = null
            w.setDraft(e.target.value)
          }}
          onPointerDown={() => (recalled.current = null)}
          onBlur={() => (recalled.current = null)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              if (!e.repeat) void w.send()
            } else if (
              !e.altKey &&
              !e.ctrlKey &&
              !e.metaKey &&
              !e.shiftKey &&
              (e.key === 'ArrowUp' || e.key === 'ArrowDown')
            ) {
              if (recall(e.key === 'ArrowUp' ? -1 : 1)) e.preventDefault()
            } else {
              recalled.current = null
            }
          }}
        />
        <div className="compose-actions">
          <div className="compose-context">
            <Choice
              className="icon prompt-starters"
              label="Add to prompt"
              side={menuSide}
              disabled={w.busy}
              options={[
                {
                  id: 'image',
                  label: 'Attach reference…',
                  icon: <ImageIcon />,
                  disabled: noImages,
                  hint,
                },
                ...(w.shared?.capture
                  ? [
                      {
                        id: 'capture',
                        label: 'Capture viewport',
                        icon: <CameraIcon />,
                        disabled: noImages || !!w.studioIssue,
                        hint: 'Preview before sending',
                      },
                    ]
                  : []),
                ...prompts.map(({ label, icon: Icon, prompt }) => ({
                  id: prompt,
                  label,
                  icon: <Icon />,
                })),
              ]}
              choose={(prompt) => {
                if (prompt === 'image') return picker.current?.click()
                if (prompt === 'capture') return void w.attach()
                w.setDraft((text) => (text.trim() ? text.trimEnd() + '\n' : '') + prompt)
                requestAnimationFrame(() => input.current?.focus())
              }}
            >
              <PlusIcon size={19} />
            </Choice>
            <button
              className="picker studio-link"
              aria-label={w.shared ? undefined : 'Connect Roblox Studio'}
              disabled={w.busy || !ready}
              onClick={() => w.setSetup('connect')}
              aria-haspopup="dialog"
            >
              {w.shared ? (
                <>
                  <span className="status-light" data-state={w.studioIssue ? 'offline' : w.connection} />
                  <span className="truncate">{w.shared.name}</span>
                  <span className="studio-permission">
                    {w.studioIssue ||
                      { ask: 'Review edits', read: 'Read only', workspace: 'Workspace access' }[
                        w.studioMode
                      ]}
                  </span>
                  <CaretDownIcon size={12} />
                </>
              ) : (
                <>
                  <CubeIcon size={16} />
                  <span>
                    <span className="connect-prefix">Connect Roblox </span>Studio
                  </span>
                </>
              )}
            </button>
            {w.writable && (
              <span className="write-hint" title="Local folder access is set in Settings">
                Local edits on
              </span>
            )}
          </div>
          <div className="compose-submit">
            <ModelChoices w={w} />
            {w.turn || w.opening ? (
              <Tip label={w.opening ? 'Cancel before sending' : 'Stop turn'} keys="Esc">
                <button
                  className="send stop"
                  disabled={w.stopping}
                  onClick={() => void w.stop()}
                  aria-label={w.opening ? 'Cancel before sending' : 'Stop turn'}
                >
                  <StopIcon size={15} weight="fill" />
                </button>
              </Tip>
            ) : (
              <Tip label="Send prompt" keys="↵">
                <button
                  className="send"
                  aria-label={w.loading || 'Send prompt'}
                  disabled={!ready || !w.draft.trim() || w.busy || !!w.studioIssue}
                  onClick={() => void w.send()}
                >
                  {w.loading ? (
                    <CircleNotchIcon className="spin" />
                  ) : (
                    <ArrowUpIcon size={19} weight="bold" />
                  )}
                </button>
              </Tip>
            )}
          </div>
        </div>
      </div>
      {landing && w.loading && (
        <span className="working" role="status">
          {w.loading}
        </span>
      )}
    </>
  )
}

export function Composer({ w, landing }: { w: Workspace; landing: boolean }) {
  return (
    <div className={landing ? 'stage' : 'dock'}>
      <div className="column">
        {landing && <Welcome w={w} />}
        {(!landing || w.connection !== 'offline') && <Notice w={w} />}
        {w.preview && w.active ? (
          <div className="notice history" role="status">
            <span>
              {w.journalOnly
                ? 'Saved changes are available in the Studio panel.'
                : 'Viewing saved history. Another Codex session is using this thread.'}
            </span>
            <button
              className="secondary"
              disabled={w.busy || w.connection !== 'ready'}
              onClick={() => void w.resume(w.active!)}
            >
              Retry resume
            </button>
          </div>
        ) : w.approvals.length ? (
          <Request key={w.approvals[0].key} w={w} request={w.approvals[0]} />
        ) : (
          w.project &&
          (!landing || w.connection === 'ready') && (
            <Prompt key={w.active ?? w.project} w={w} landing={landing} />
          )
        )}
      </div>
    </div>
  )
}
