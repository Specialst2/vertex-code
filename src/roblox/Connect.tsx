import { useEffect, useState } from 'react'
import { ArrowUpRightIcon, CircleNotchIcon, CubeIcon, ShieldCheckIcon } from '@phosphor-icons/react'
import { Modal, nameOf } from '../controls'
import type { Workspace } from '../workspace'
import { closeStudio, discover, samePlace } from './studio'

type Inventory = Awaited<ReturnType<typeof discover>>

// Discovery only lists places and supported operations. Content access starts on confirmation.
export function Connect({ w }: { w: Workspace }) {
  const [found, setFound] = useState<Inventory>()
  const [error, fail] = useState('')
  const [retry, refresh] = useState(0)
  const [separate, separateProject] = useState(!w.project)
  const close = () => {
    if (!w.shared && !w.studioOpen) void closeStudio().catch(() => {})
    w.setSetup(null)
  }
  useEffect(() => {
    let stopped = false
    let timer: number
    async function scan(first: boolean) {
      try {
        const result = await discover(first)
        if (stopped) return
        setFound(result)
        fail('')
      } catch (e) {
        if (stopped) return
        setFound(undefined)
        fail(String(e))
      }
      timer = window.setTimeout(() => void scan(false), 3500)
    }
    w.detect()
    void scan(true)
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [retry])

  const place = found?.places.length === 1 ? found.places[0] : null
  const changed = w.shared && place && !samePlace(w.shared, place)
  const ready = w.connection === 'ready' && !w.busy
  const canEdit = found?.tools.includes('execute_luau') && place?.mode === 'Edit'
  const send = w.setup === 'send'
  function link(mode: 'read' | 'ask') {
    if (!place || changed || !ready) return
    if (w.shared) {
      w.setStudioMode(mode)
      close()
    } else {
      void w.linkPlace({ ...place, capture: found?.tools.includes('screen_capture') }, mode, separate)
    }
  }
  return (
    <Modal title={w.shared ? 'Roblox Studio' : 'Connect Roblox Studio'} close={close}>
      <div className="connect">
        {send && (
          <p>
            {w.shared
              ? 'Studio is read only. To make changes, choose '
              : 'To build in Studio, connect your game and choose '}
            <strong>Review edits</strong>. Your prompt will be ready to send.
          </p>
        )}
        {!found && !error ? (
          <p role="status">
            <CircleNotchIcon className="spin" /> Looking for an open game…
          </p>
        ) : !place || changed || !found?.tools.includes('get_studio_state') ? (
          <>
            {changed ? (
              <p>
                Another game is open. Reopen <strong>{w.shared?.name}</strong> or disconnect before
                switching games.
              </p>
            ) : found && found.places.length > 1 ? (
              <p>
                Keep just the game you want to work on open in Studio. Close the other places to
                continue.
              </p>
            ) : (
              <>
                {w.installed?.studio === false || place ? (
                  <p>Install or update Roblox Studio, then open it and sign in.</p>
                ) : null}
                <ol>
                  <li>Open your game in Roblox Studio, or create a new Baseplate.</li>
                  <li>
                    In <strong>Assistant</strong>, open <strong>… → Settings → MCP Servers</strong>.
                  </li>
                  <li>
                    Turn on <strong>Enable Studio as MCP server</strong>. Your game will appear here.
                  </li>
                </ol>
                <button className="plain" onClick={() => void w.guide(true)}>
                  Roblox setup guide <ArrowUpRightIcon />
                </button>
              </>
            )}
            {error && (
              <details>
                <summary>Connection details</summary>
                {error}
              </details>
            )}
            <button
              className="secondary"
              onClick={() => {
                setFound(undefined)
                fail('')
                refresh((n) => n + 1)
              }}
            >
              Check again
            </button>
          </>
        ) : (
          <div key={place.id}>
            <div className="found-place">
              <CubeIcon size={21} weight="duotone" />
              <strong>{place.name}</strong>
              <span>
                {place.placeId
                  ? 'Place ' + place.placeId
                  : place.persisted
                    ? 'Cloud place'
                    : 'Local place'}
              </span>
            </div>
            <p>
              Codex can read this game’s objects, scripts and output. Requested data may remain in chat
              history.
            </p>
            {canEdit ? (
              <p>
                <strong>Review edits</strong> lets you approve each change before it goes live in Studio.
                Playtests and screenshots need separate approval.
              </p>
            ) : (
              <p>
                {place.mode === 'Play'
                  ? 'Stop play in Studio to enable editing.'
                  : 'Editing is unavailable. You can still explore the game.'}
              </p>
            )}
            <p className="scope">
              Access applies to chats in this project until you disconnect, switch projects or quit.
              Local file permissions stay separate.
            </p>
            {!w.shared && w.project && (
              <div className="chat-location">
                <span className="truncate">
                  New chat in {separate ? 'Studio projects' : nameOf(w.project)}
                </span>
                {nameOf(w.project) !== 'Studio projects' && (
                  <button className="plain" disabled={w.busy} onClick={() => separateProject(!separate)}>
                    {separate ? 'Use current folder' : 'Keep separate'}
                  </button>
                )}
              </div>
            )}
            {!w.shared && ((separate && w.draft) || w.images.length > 0) ? (
              <p className="scope">Switching clears attachments. Drafts stay with their project.</p>
            ) : null}
            <div className="connect-actions">
              {(!w.shared || w.studioMode !== 'read') && (
                <button className="secondary" disabled={!ready} onClick={() => link('read')}>
                  {w.shared ? 'Switch to read only' : 'Connect read only'}
                </button>
              )}
              {canEdit && (!w.shared || w.studioMode !== 'ask') && (
                <button className="primary" disabled={!ready} onClick={() => link('ask')}>
                  <ShieldCheckIcon />
                  {w.shared ? 'Review edits' : 'Connect & review edits'}
                </button>
              )}
            </div>
          </div>
        )}
        {w.shared && (
          <button
            className="plain"
            disabled={w.busy}
            onClick={() => {
              close()
              void w.connect(null)
            }}
          >
            Disconnect from Studio
          </button>
        )}
        {send && (
          <button
            className="plain"
            disabled={!ready}
            onClick={() => {
              close()
              void w.send(true)
            }}
          >
            {w.shared ? 'Send with read-only access' : 'Send without Studio'}
          </button>
        )}
      </div>
    </Modal>
  )
}
