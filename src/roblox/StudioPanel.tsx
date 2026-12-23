import { useEffect, useRef, useState } from 'react'
import {
  ArrowClockwiseIcon,
  CaretDownIcon,
  CubeIcon,
  LinkSimpleIcon,
  LinkSimpleBreakIcon,
  PlayIcon,
  StopIcon,
  XIcon,
  PlugsIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react'
import { Choice, Modal, Tip } from '../controls'
import type { Workspace } from '../workspace'
import { closeStudio, discover, playStudio, samePlace, type Place, type Instance } from './studio'
import { History, ModeMenu, modes, type StudioMode } from './Review'
import { Explorer, Output, Scripts } from './Views'

type View = 'Explorer' | 'Scripts' | 'Output' | 'Changes'
const tabs: View[] = ['Explorer', 'Scripts', 'Output', 'Changes']
const features = {
  Explorer: 'search_game_tree',
  Scripts: 'search_game_tree',
  Output: 'get_console_output',
}

export function StudioPanel({ w }: { w: Workspace }) {
  const [places, setPlaces] = useState<Place[]>([])
  const [selected, select] = useState<Place | null>(w.shared)
  const [item, selectItem] = useState<Instance>()
  const [tools, setTools] = useState<string[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [version, reload] = useState(0)
  const [view, show] = useState<View>('Explorer')
  const [choice, choose] = useState<StudioMode>('read')
  const canEdit = tools.includes('execute_luau')
  const [confirm, setConfirm] = useState<'play' | 'stop' | 'share' | 'mode' | null>(null)
  const [transition, setTransition] = useState('')
  const [notice, setNotice] = useState('')
  const place = selected && places.find((p) => samePlace(p, selected))
  const attached = !!w.shared
  const pending = useRef(false)
  const alive = useRef(false)
  const busy = w.busy || w.loggingIn || w.connection === 'connecting' || !!transition
  const playing = place?.mode === 'Play'
  const canPlay = tools.includes('start_stop_play') && (playing || place?.mode === 'Edit')

  async function refresh(force = false) {
    if (pending.current) return
    pending.current = true
    if (force) {
      setLoading(true)
      setNotice('')
    }
    try {
      let snapshot = await discover(force)
      for (let i = 0; force && alive.current && !snapshot.places.length && i < 4; i++) {
        await new Promise((r) => setTimeout(r, 850))
        if (!alive.current) return
        snapshot = await discover()
      }
      if (!alive.current) return
      setError('')
      setTools(snapshot.tools)
      setPlaces(snapshot.places)
      if (force) reload((n) => n + 1)
    } catch (e) {
      if (alive.current) {
        setError(String(e))
        setPlaces([])
        setTools([])
      }
    } finally {
      pending.current = false
      if (alive.current) setLoading(false)
    }
  }

  useEffect(() => {
    alive.current = true
    void refresh(true)
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh()
    }, 5000)
    return () => {
      alive.current = false
      clearInterval(timer)
      void closeStudio().catch(() => {})
    }
  }, [])
  useEffect(() => {
    setConfirm(null)
    selectItem(undefined)
    setNotice('')
  }, [place?.id])
  useEffect(() => {
    if (!w.shared || loading) return
    const issue = !place ? 'Place offline' : places.length !== 1 ? 'Multiple places open' : ''
    w.setStudioIssue(issue)
  }, [w.shared, place, places.length, loading])

  useEffect(() => {
    if (w.studioRevision) void refresh(true)
  }, [w.studioRevision])
  async function play(target: Place, start: boolean) {
    setConfirm(null)
    setTransition(start ? 'Starting…' : 'Stopping…')
    setNotice('')
    try {
      await playStudio(target, start)
      // Only a change reported by Studio counts as a successful transition.
      for (let i = 0; i < 12; i++) {
        await new Promise((r) => setTimeout(r, 650))
        if (!alive.current) return
        const snapshot = await discover()
        const current = snapshot.places.find((p) => samePlace(p, target))
        setPlaces(snapshot.places)
        if (!current) return
        if (current.mode === (start ? 'Play' : 'Edit')) {
          reload((n) => n + 1)
          return
        }
      }
      setNotice('Studio has not confirmed the change. Check the place before retrying.')
    } catch (e) {
      setNotice(String(e))
    } finally {
      setTransition('')
    }
  }
  function detach() {
    void w.connect(null)
  }
  const close = () => w.setStudioOpen(false)
  const controlsDisabled = busy || !!loading
  return (
    <section className="studio" aria-label="Roblox Studio workspace" hidden={!w.studioOpen}>
      <div className="studio-head" data-tauri-drag-region>
        <CubeIcon size={18} weight="duotone" />
        <h2>Roblox Studio</h2>
        <Tip label="Refresh Studio">
          <button
            aria-label="Refresh Studio"
            className="icon"
            disabled={loading || !!transition}
            onClick={() => void refresh(true)}
          >
            <ArrowClockwiseIcon className={loading ? 'spin' : ''} />
          </button>
        </Tip>
        <button className="icon" aria-label="Hide Roblox Studio" onClick={close} disabled={!!transition}>
          <XIcon />
        </button>
      </div>
      {!place ? (
        <div className="studio-start">
          {places.length && !attached ? (
            <>
              <h3>Choose a place</h3>
              {places.map((p) => (
                <button
                  className="place-row"
                  key={p.id}
                  onClick={() => {
                    selectItem(undefined)
                    select(p)
                  }}
                >
                  <CubeIcon size={20} />
                  <span className="truncate">
                    {p.name}
                    <small>
                      {placeInfo(p)} · {p.mode || 'Studio'}
                    </small>
                  </span>
                </button>
              ))}
            </>
          ) : (
            <>
              <PlugsIcon size={28} weight="duotone" />
              <h3>
                {loading
                  ? 'Looking for Studio…'
                  : attached
                    ? 'Place disconnected'
                    : 'No place connected'}
              </h3>
              {!loading && (
                <>
                  <p>
                    {error ||
                      (attached
                        ? 'Detach the previous place to continue locally or share another place.'
                        : 'Open a place in Roblox Studio. In Assistant settings, open MCP Servers and enable Studio as an MCP server.')}
                  </p>
                  <button className="secondary" onClick={() => void refresh(true)}>
                    Check again
                  </button>
                </>
              )}
            </>
          )}
          {!!w.studioHistory.length && (
            <details className="offline-history" open>
              <summary>Session changes</summary>
              <History w={w} />
            </details>
          )}
        </div>
      ) : (
        <>
          <div className="studio-place">
            <Choice
              label="Studio place"
              className="place-button"
              selected={place.id}
              disabled={attached || busy}
              options={places.map((p) => ({ id: p.id, label: p.name, hint: placeInfo(p) }))}
              choose={(id) => {
                if (id === place.id) return
                selectItem(undefined)
                select(places.find((p) => p.id === id) ?? null)
              }}
            >
              <span className="status-light" data-state="ready" />
              <span className="truncate">{place.name}</span>
              {!attached && <CaretDownIcon size={12} />}
            </Choice>
            {canPlay && (
              <button
                className="secondary run-studio"
                disabled={controlsDisabled}
                onClick={() => setConfirm(playing ? 'stop' : 'play')}
              >
                {playing ? <StopIcon weight="fill" /> : <PlayIcon weight="fill" />}
                {w.runningStudio?.test ? 'Testing…' : transition || (playing ? 'Stop' : 'Play')}
              </button>
            )}
            <small>
              {placeInfo(place)}
              {w.runningStudio?.test
                ? ' · Playtest in progress'
                : place.mode && ' · ' + place.mode + ' mode'}
            </small>
          </div>
          {notice && (
            <div role="alert" className="studio-alert">
              <WarningCircleIcon />
              {notice}
            </div>
          )}
          {attached && places.length > 1 && (
            <p className="studio-alert">Close other places or detach Studio to continue.</p>
          )}
          {playing && view !== 'Output' && (
            <p className="studio-scope">Showing the Edit data model during play.</p>
          )}
          <div className="studio-tabs" role="group" aria-label="Studio views">
            {tabs.map((t) => (
              <button key={t} aria-pressed={view === t} onClick={() => show(t)}>
                {t}
                {t === 'Changes' && !!w.studioHistory.length && (
                  <span className="change-dot" aria-label="Session changes" />
                )}
              </button>
            ))}
          </div>
          <div className="studio-body" key={place.id + ':' + version}>
            {view === 'Changes' ? (
              <History w={w} />
            ) : !w.studioOpen ? null : !tools.includes(features[view]) ? (
              <p className="studio-note">This Studio version doesn’t offer {features[view]}.</p>
            ) : view === 'Explorer' ? (
              <Explorer id={place.id} tools={tools} w={w} item={item} select={selectItem} />
            ) : view === 'Scripts' ? (
              <Scripts id={place.id} tools={tools} w={w} />
            ) : (
              <Output id={place.id} />
            )}
          </div>
        </>
      )}
      {(place || attached) && (
        <div className="studio-bottom">
          {attached ? (
            <>
              {w.studioIssue || w.connection !== 'ready' ? (
                <span>
                  {w.studioIssue || (w.connection === 'connecting' ? 'Connecting…' : 'Codex offline')}
                </span>
              ) : (
                <ModeMenu
                  mode={w.studioMode}
                  canEdit={canEdit}
                  disabled={busy}
                  choose={(m) => {
                    if (m === w.studioMode) return
                    if (m === 'read' || (w.studioMode === 'workspace' && m === 'ask')) w.setStudioMode(m)
                    else {
                      choose(m)
                      setConfirm('mode')
                    }
                  }}
                />
              )}
              <button className="plain" disabled={busy} onClick={detach}>
                <LinkSimpleBreakIcon />
                Detach
              </button>
            </>
          ) : places.length > 1 ? (
            <small>Keep only this place open to share with Codex.</small>
          ) : !w.project ? (
            <button className="secondary" disabled={busy} onClick={() => void w.chooseProject()}>
              Open a local project
            </button>
          ) : (
            <button
              className="secondary"
              disabled={busy || w.connection !== 'ready' || !tools.includes('get_studio_state')}
              onClick={() => {
                choose('read')
                setConfirm('share')
              }}
            >
              <LinkSimpleIcon />
              Share with Codex
            </button>
          )}
        </div>
      )}
      {confirm && place && (
        <Modal
          title={
            confirm === 'mode'
              ? 'Change Studio access?'
              : confirm === 'share'
                ? 'Share with Codex?'
                : confirm === 'play'
                  ? 'Start playtest?'
                  : 'Stop playtest?'
          }
          close={() => setConfirm(null)}
        >
          <p className="studio-confirm">
            <strong>{place.name}</strong> · {placeInfo(place)}
          </p>
          {confirm === 'share' || confirm === 'mode' ? (
            <>
              <div className="mode-row">
                Studio access
                <ModeMenu mode={choice} choose={choose} canEdit={canEdit} />
              </div>
              <p>
                {choice === 'read'
                  ? 'Codex can inspect the place, scripts and output.'
                  : choice === 'ask'
                    ? 'Review each live edit before Codex applies it.'
                    : 'Allow Codex to edit objects and scripts in this place without individual prompts. Some edits cannot be undone.'}{' '}
                Playtests and requests to send viewport images each require confirmation.
              </p>
              <p className="share-foot">
                Codex can read object paths, scripts and output. Game data can enter chat history. Access
                covers this project’s sessions until you detach, switch projects or quit. Local
                permissions stay separate.
              </p>
              {w.active && (
                <p className="share-foot">
                  Start a new session for authoring if this thread predates Studio sharing.
                </p>
              )}
            </>
          ) : (
            <p>
              {confirm === 'play'
                ? 'Studio will run all place scripts. Only playtest trusted code.'
                : 'Studio will return to Edit mode and discard runtime changes.'}
            </p>
          )}
          <div className="mt-5 flex justify-end gap-2">
            <button className="secondary" onClick={() => setConfirm(null)}>
              Cancel
            </button>
            <button
              className="primary"
              disabled={
                controlsDisabled ||
                ((confirm === 'share' || confirm === 'mode') &&
                  (places.length !== 1 || (!canEdit && choice !== 'read')))
              }
              onClick={() => {
                if (confirm === 'share') {
                  setConfirm(null)
                  void w.connect({ ...place, capture: tools.includes('screen_capture') }, choice)
                } else if (confirm === 'mode') {
                  setConfirm(null)
                  w.setStudioMode(choice)
                } else void play(place, confirm === 'play')
              }}
            >
              {confirm === 'mode'
                ? 'Use ' + modes[choice]
                : confirm === 'share'
                  ? choice === 'read'
                    ? 'Share read-only'
                    : choice === 'ask'
                      ? 'Share with review'
                      : 'Allow workspace access'
                  : confirm === 'play'
                    ? 'Start playtest'
                    : 'Stop playtest'}
            </button>
          </div>
        </Modal>
      )}
    </section>
  )
}

function placeInfo(place: Place) {
  const ids = [place.gameId && 'Game ' + place.gameId, place.placeId && 'Place ' + place.placeId].filter(
    Boolean,
  )
  return ids.join(' · ') || (place.persisted === false ? 'Local place' : 'Connected')
}
