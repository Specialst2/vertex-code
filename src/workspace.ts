import { reference, type Scene } from './Visuals'
import { Channel, invoke, isTauri } from '@tauri-apps/api/core'
import type { Review, StudioMode } from './roblox/Review'
import type { Place } from './roblox/studio'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  preferenceKey,
  readPreferences,
  resolveModel,
  supportedEffort,
  type Model,
  type Selection,
} from './models'

type Account = { signedIn: boolean; models: Model[] }
export type Session = Selection & {
  id: string
  project: string
  title: string
  updated: number
  hasReviews: boolean
}
export type Project = Selection & { path: string; pinned: boolean; collapsed: boolean }
type ProjectChange =
  { kind: 'pin' | 'collapse'; value: boolean } | ({ kind: 'defaultModel' } & Selection)
type Library = { projects: Project[]; sessions: Session[] }
export type Connection = 'connecting' | 'offline' | 'signIn' | 'ready'
export type Change = {
  path: string
  operation: 'add' | 'delete' | 'update'
  diff: string
  movedTo?: string
}
export type Item = {
  id: string
  kind: 'agent' | 'user' | 'tool' | 'error' | 'progress'
  turnId?: string
  turnStatus?: string
  steps?: { step: string; status: 'pending' | 'inProgress' | 'completed' | 'blocked' }[]
  operation?: string
  text: string
  detail?: string
  status?: string
  tool?: 'command' | 'files' | 'search' | 'extension' | 'studio'
  images?: string[]
  scene?: Scene
  files?: Change[]
  action?: string
  filename?: string
  cwd?: string
  durationMs?: number
  exitCode?: number
  truncated?: boolean
}
export type Approval = {
  kind: 'approval'
  key: string
  threadId: string
  turnId: string
  itemId: string
  label: string
  studio?: Review
  reason: string | null
  canAllow: boolean
  scope: 'once' | 'session' | 'turn'
  detail: Record<string, unknown>
}
export type DevelopmentMode = 'general' | 'build' | 'design' | 'debug' | 'playtest'
export type Guidance = {
  mode: DevelopmentMode
  skills: string[]
  index: { status: 'detached' | 'cached' | 'fresh' | 'unavailable'; objects?: number }
}
type Thread = { id: string; items: Item[]; turn: string | null; preview: boolean }
type ServerEvent =
  | { kind: 'disconnected'; error: string }
  | { kind: 'account' }
  | { kind: 'login'; success: boolean }
  | { kind: 'error'; threadId: string | null; error: string }
  | { kind: 'turn'; threadId: string; id: string; status: string; error: string | null }
  | { kind: 'item'; threadId: string; item: Item }
  | { kind: 'delta'; threadId: string; id: string; text: string; output: boolean }
  | { kind: 'studioChange'; threadId: string; review: Review }
  | Approval
  | { kind: 'resolved'; threadId: string; key: string }

function updateItems(items: Item[], event: Extract<ServerEvent, { kind: 'item' | 'delta' }>) {
  const id = event.kind === 'item' ? event.item.id : event.id
  const index = items.findIndex((item) => item.id === id)
  const previous = items[index]
  let entry: Item
  if (event.kind === 'item') {
    entry = event.item
    if (entry.kind === 'tool' && !entry.detail && previous?.detail) {
      entry = { ...entry, detail: previous.detail }
    }
    if (entry.tool === 'files' && !entry.files?.length && previous?.files) {
      entry = { ...entry, files: previous.files }
    }
  } else if (event.output) {
    entry = {
      ...(previous ?? { id, kind: 'tool', tool: 'command', text: 'Command' }),
      detail: ((previous?.detail ?? '') + event.text).slice(0, 32000),
    }
  } else {
    entry = { id, kind: 'agent', text: (previous?.text ?? '') + event.text }
  }
  const next = items.slice()
  next[index < 0 ? items.length : index] = entry
  return next
}

export function useWorkspace() {
  const [library, setLibrary] = useState<Library>({ projects: [], sessions: [] })
  const [connection, setConnection] = useState<Connection>('connecting')
  const [studioOpen, setStudioOpen] = useState(false)
  const [shared, setShared] = useState<Place | null>(null)
  const [studioMode, setStudioMode] = useState<StudioMode>('read')
  const [setup, setSetup] = useState<'connect' | 'send' | null>(null)
  const [installed, setInstalled] = useState<{ codex: boolean; studio: boolean }>()
  function detect() {
    if (isTauri())
      void invoke<{ codex: boolean; studio: boolean }>('dependencies')
        .then(setInstalled)
        .catch(() => setInstalled(undefined))
  }
  async function guide(studio: boolean) {
    try {
      await invoke('setup_guide', { studio })
    } catch (e) {
      setError(String(e))
    }
  }
  const [guidance, setGuidance] = useState<Guidance & { turnId: string }>()
  const [history, record] = useState<Record<string, Review[]>>({})
  const [studioRevision, changeStudio] = useState(0)
  const [studioIssue, setStudioIssue] = useState('')
  const [models, setModels] = useState<Model[]>([])
  const [preferences, setPreferences] = useState(readPreferences)
  const [draftModel, setDraftModel] = useState<Selection>()
  const pendingModel = useRef<Selection | undefined>(undefined)
  const [writable, setWritable] = useState(false)
  const [error, setError] = useState('')
  const [items, setItems] = useState<Item[]>([])
  const [approvals, setApprovals] = useState<Approval[]>([])
  const [images, setImages] = useState<string[]>([])
  const [draft, setDraft] = useState('')
  const [loading, setLoading] = useState('')
  const opening = useRef(false)
  const [stopping, setStopping] = useState(false)
  const drafts = useRef(new Map<string, string>())
  const [loggingIn, setLoggingIn] = useState(false)
  const [turn, setTurn] = useState<string | null>(null)
  const [active, setActive] = useState<string | null>(null)
  const [preview, setPreview] = useState<boolean | 'journal'>(false)
  const current = useRef<string | null>(null)
  const generation = useRef(0)
  const finished = useRef<string | null>(null)
  const projects = useMemo(
    () => [...library.projects].sort((a, b) => Number(b.pinned) - Number(a.pinned)),
    [library.projects],
  )
  // Pinning affects display order only. The most recently opened folder remains the sandbox root.
  const folder = library.projects[0]
  const project = folder?.path
  const session = library.sessions.find((s) => s.id === active)
  const { model, effort } = resolveModel(models, preferences, draftModel ?? session ?? folder)
  const studioHistory = active ? (history[active] ?? []) : []
  const runningStudio = studioHistory.find((r) => r.status === 'working')
  const busy = !!loading || !!turn || !!runningStudio

  async function saveSessionModel(id: string, choice: Selection) {
    try {
      await invoke('session_model', { project, id, ...choice })
      setLibrary((prev) => ({
        ...prev,
        sessions: prev.sessions.map((s) => (s.id === id ? { ...s, ...choice } : s)),
      }))
    } catch {
      setError('Vertex couldn’t save the model for this chat.')
    }
  }

  function rememberModel(selected: Model, level = preferences.efforts[selected.id]) {
    const effort = supportedEffort(selected, level)
    const choice = { model: selected.id, effort: effort ?? null }
    const efforts = { ...preferences.efforts }
    if (effort) efforts[selected.id] = effort
    const next = { id: selected.id, efforts }
    setPreferences(next)
    setDraftModel(choice)
    if (session) void saveSessionModel(session.id, choice)
    else pendingModel.current = choice
    try {
      localStorage.setItem(preferenceKey, JSON.stringify(next))
    } catch {
      setError('Your selection applies now, but Vertex couldn’t save it for next time.')
    }
  }

  async function changeProject(path: string, change: ProjectChange) {
    try {
      await invoke('change_project', { project: path, change })
      const patch =
        change.kind === 'defaultModel'
          ? { model: change.model, effort: change.effort }
          : change.kind === 'pin'
            ? { pinned: change.value }
            : { collapsed: change.value }
      setLibrary((prev) => ({
        ...prev,
        projects: prev.projects.map((p) => (p.path === path ? { ...p, ...patch } : p)),
      }))
    } catch (e) {
      setError(String(e))
    }
  }

  function changeDraft(next: string) {
    setDraftModel(undefined)
    pendingModel.current = undefined
    setImages([])
    const key = active ?? project
    if (key && draft) drafts.current.set(key, draft)
    else drafts.current.delete(key)
    setDraft(drafts.current.get(next) ?? '')
  }

  function clearSession(next = project) {
    if (busy) return
    setGuidance(undefined)
    changeDraft(next)
    current.current = null
    setActive(null)
    setPreview(false)
    setTurn(null)
    setItems([])
    setApprovals([])
    setError('')
  }

  function offline(reason: unknown) {
    expireStudioAccess()
    setStudioMode('read')
    setConnection('offline')
    setItems((list) =>
      list.map((item) =>
        item.turnId && (!item.turnStatus || item.turnStatus === 'inProgress')
          ? { ...item, turnStatus: 'disconnected' }
          : item,
      ),
    )
    detect()
    setTurn(null)
    setStopping(false)
    setLoggingIn(false)
    setApprovals([])
    setError(String(reason))
  }

  async function refresh(version: number) {
    try {
      const account = await invoke<Account>('account')
      if (generation.current !== version) return
      setConnection(account.signedIn ? 'ready' : 'signIn')
      setModels(account.models)
      if (account.signedIn) setLoggingIn(false)
      return account.signedIn ? account.models : undefined
    } catch (e) {
      if (generation.current === version) offline(e)
    }
  }

  function receive(event: ServerEvent, version: number) {
    if (version !== generation.current) return
    if (event.kind === 'disconnected') {
      generation.current++
      offline(event.error)
      return
    }
    if (event.kind === 'account' || event.kind === 'login') {
      if (event.kind === 'login') {
        setLoggingIn(false)
        if (!event.success) setError('ChatGPT sign-in did not complete. Try again in Settings.')
      }
      void refresh(version)
      return
    }
    if (event.threadId && event.threadId !== current.current) return
    switch (event.kind) {
      case 'studioChange':
        setLibrary((prev) => ({
          ...prev,
          sessions: prev.sessions.map((s) => (s.id === event.threadId ? { ...s, hasReviews: true } : s)),
        }))
        record((previous) => ({
          ...previous,
          [event.threadId]: [
            event.review,
            ...(previous[event.threadId] ?? []).filter((r) => r.id !== event.review.id),
          ].slice(0, 100),
        }))
        if (event.review.status !== 'working') changeStudio((n) => n + 1)
        break
      case 'error':
        setError(event.error)
        break
      case 'approval':
        setApprovals((list) => [...list, event])
        break
      case 'resolved':
        setApprovals((list) => list.filter((a) => a.key !== event.key))
        break
      case 'turn':
        if (event.status === 'inProgress') setTurn(event.id)
        else {
          finished.current = event.id
          setItems((list) =>
            list.map((item) =>
              item.turnId === event.id ? { ...item, turnStatus: event.status } : item,
            ),
          )
          setTurn(null)
          setStopping(false)
          setApprovals((list) => list.filter((a) => a.turnId !== event.id))
          if (event.error) setError(event.error)
          if (event.status === 'interrupted')
            setItems((list) => [...list, { kind: 'error', id: event.id, text: 'Turn stopped.' }])
        }
        break
      case 'delta':
      case 'item':
        setItems((list) => updateItems(list, event))
        break
    }
  }

  function expireStudioAccess() {
    record((previous) =>
      Object.fromEntries(
        Object.entries(previous).map(([id, rows]) => [
          id,
          rows.map((r) => ({
            ...r,
            status: r.status === 'working' ? 'unverified' : r.status,
            changes: r.changes.map((c) => ({ ...c, restore: undefined })),
          })),
        ]),
      ),
    )
  }

  async function connect(place = shared, mode: StudioMode = 'read') {
    if (!isTauri()) return offline('Open the desktop app with npm run dev to connect to Codex.')
    const version = ++generation.current
    if (place?.id !== shared?.id) setImages([])
    setShared(place)
    setStudioMode(place ? mode : 'read')
    expireStudioAccess()
    if (!place) setStudioIssue('')
    // A replacement process has to reattach before it can send a turn.
    current.current = null
    if (!library.sessions.some((s) => s.id === active)) setActive(null)
    setConnection('connecting')
    setLoggingIn(false)
    setError('')
    const channel = new Channel<ServerEvent>()
    channel.onmessage = (event) => receive(event, version)
    try {
      await invoke('connect', { events: channel, studio: place })
      return await refresh(version)
    } catch (e) {
      if (generation.current === version) offline(e)
    }
  }

  useEffect(() => {
    if (isTauri())
      void invoke<Library>('library')
        .then(setLibrary)
        .catch((e) => setError(String(e)))
    detect()
    void connect()
    return () => {
      generation.current++
    }
  }, [])

  async function login() {
    setError('')
    setLoggingIn(true)
    try {
      await invoke('login')
    } catch (e) {
      setLoggingIn(false)
      setError(String(e))
    }
  }

  // Every route into another folder must clear the old session and its permissions
  // before opening a chat. Merely expanding a folder never switches the workspace.
  async function selectFolder(recent: string | null) {
    const next = await invoke<Library | null>('choose_project', { recent })
    if (!next) return
    setLibrary(next)
    clearSession(next.projects[0].path)
    setWritable(false)
    if (shared) return connect(null)
    return connection === 'ready' ? models : undefined
  }

  async function chooseProject(recent: string | null = null) {
    if (busy || !isTauri()) return
    setLoading('Opening project…')
    try {
      await selectFolder(recent)
    } catch (e) {
      setError(String(e))
    } finally {
      setLoading('')
    }
  }

  async function linkPlace(place: Place, mode: StudioMode, separate: boolean) {
    if (busy || connection !== 'ready') return
    setLoading('Connecting to Studio…')
    try {
      if (separate) {
        const result = await invoke<Library>('studio_project')
        setLibrary(result)
        clearSession(result.projects[0].path)
        setWritable(false)
      } else if (active) {
        // Dynamic Studio tools are registered when a thread is created.
        clearSession()
        setDraft(draft)
      }
      setSetup(null)
      await connect(place, mode)
    } catch (e) {
      setError(String(e))
      setSetup(null)
    } finally {
      setLoading('')
    }
  }

  async function openSession(session: string | null, path: string, selected: Model | undefined) {
    const thread = await invoke<Thread>('open_session', {
      project: path,
      session,
      model: selected?.id ?? null,
    })
    if (!session && !opening.current) return null
    current.current = thread.preview ? null : thread.id
    setPreview(thread.preview)
    setActive(thread.id)
    setItems(thread.items)
    setTurn(thread.turn)
    return thread
  }

  async function resume(id: string) {
    const target = library.sessions.find((s) => s.id === id)
    if (busy || !target) return
    setError('')
    setLoading('Resuming session…')
    const switching = target.project !== project
    const switchDraft = () => {
      setGuidance(undefined)
      if (active !== id) changeDraft(id)
    }
    try {
      const catalog = switching
        ? await selectFolder(target.project)
        : connection === 'ready'
          ? models
          : undefined
      // The local journal remains accessible if the CLI is offline or busy.
      const reviews = await invoke<Review[]>('studio_history', { project: target.project, id })
      if (reviews.length) {
        record((previous) => {
          const live = previous[id] ?? []
          return {
            ...previous,
            [id]: reviews.map(
              (saved) =>
                live.find(
                  (entry) =>
                    entry.id === saved.id &&
                    !entry.archived &&
                    entry.status !== 'working' &&
                    entry.status !== 'unverified',
                ) ?? saved,
            ),
          }
        })
        current.current = null
        switchDraft()
        setActive(id)
        if (active !== id) setItems([])
        setPreview('journal')
        if (!catalog) setStudioOpen(true)
      }
      if (catalog) {
        const choice = id === active ? model : resolveModel(catalog, preferences, target).model
        await openSession(id, target.project, choice)
        if (!reviews.length) switchDraft()
      }
    } catch (e) {
      if (target.hasReviews) setStudioOpen(true)
      setError(String(e))
    } finally {
      setLoading('')
    }
  }

  async function attach(files?: File[]) {
    if (busy) return setError('Wait for the current task to finish before attaching images.')
    if (!model?.vision) return setError('Choose a model with image support to attach images.')
    if (images.length + (files?.length ?? 1) > 3)
      return setError('Attach up to three images per prompt.')
    const version = generation.current
    setLoading(files ? 'Reading images…' : 'Capturing viewport…')
    setError('')
    try {
      const added: string[] = []
      if (files) {
        for (const file of files) added.push(await reference(file))
      } else added.push(await invoke<string>('studio_capture'))
      if (version === generation.current) setImages((list) => [...list, ...added])
    } catch (e) {
      setError(String(e))
    } finally {
      setLoading('')
    }
  }

  async function send(confirmed = false) {
    if (images.length && !model?.vision)
      return setError('Choose a model with image support or remove the attachments.')
    const prompt = draft.trim()
    if (shared && studioIssue) {
      setSetup('connect')
      return
    }
    if (busy || preview || connection !== 'ready' || !prompt || !project) return
    // This is only an invitation to connect. It never grants access or resends a prompt.
    const gameRequest =
      /\b(roblox|game|obby|racing|studio|tycoon|simulator|gameplay|luau|playtest)\b/i.test(prompt)
    const wantsEdit =
      /^(?:please\s+)?(?:(?:can|could|would) you\s+)?(?:please\s+)?(?:build|make|add|create|change|move|design|improve|fix|implement|update|remove|put|give (?:my|the))\b/i.test(
        prompt,
      ) &&
      !/\b(no edits?|read[ -]only|without (?:editing|changes)|don['’]t (?:edit|change))\b/i.test(prompt)
    if (
      !confirmed &&
      ((!shared && gameRequest && wantsEdit) || (shared && studioMode === 'read' && wantsEdit))
    ) {
      setSetup('send')
      return
    }
    setGuidance(undefined)
    setLoading(active ? 'Sending prompt…' : 'Starting a new chat…')
    setError('')
    try {
      if (!current.current) {
        opening.current = !active
        const delayed = window.setTimeout(() => {
          if (opening.current)
            setLoading('Codex is still opening the chat. Your prompt hasn’t been sent yet.')
        }, 8000)
        const session = await openSession(active, project, model).finally(() => {
          window.clearTimeout(delayed)
          opening.current = false
        })
        if (!session || session.turn || session.preview) return
        setLoading(shared ? 'Checking Studio access…' : 'Sending prompt…')
      }
      const version = generation.current
      const result = await invoke<{ turn: string; recorded: boolean; guidance: Guidance }>(
        'send_prompt',
        {
          id: current.current,
          prompt: { text: prompt, images },
          model: model?.id ?? null,
          effort: effort ?? null,
          writable,
          modes: {
            studio: shared ? studioMode : 'read',
            vision: !!model?.vision,
          },
        },
      )
      if (version === generation.current) setGuidance({ ...result.guidance, turnId: result.turn })
      // An entire short turn can finish before the IPC acknowledgement arrives.
      if (version === generation.current && finished.current !== result.turn) setTurn(result.turn)
      setImages([])
      drafts.current.delete(active ?? project)
      setDraft('')
      if (!result.recorded) setError('Prompt sent, but the session index could not be saved.')
      setLibrary(await invoke<Library>('library'))
      // The first message creates the SQLite row. A newer picker choice belongs to the next turn.
      const pending = pendingModel.current
      if (
        result.recorded &&
        current.current &&
        pending &&
        (pending.model !== model?.id || pending.effort !== (effort ?? null))
      ) {
        await saveSessionModel(current.current, pending)
      }
      pendingModel.current = undefined
    } catch (e) {
      setError(String(e))
    } finally {
      setLoading('')
    }
  }

  async function decide(key: string, allow: boolean) {
    try {
      await invoke('decide', { key, allow })
      setApprovals((list) => list.filter((a) => a.key !== key))
    } catch (e) {
      setError(String(e))
    }
  }

  async function stop() {
    if (opening.current) {
      opening.current = false
      setLoading('Canceling…')
      try {
        await invoke('cancel_opening')
      } catch (e) {
        setError(String(e))
      }
      return
    }
    if (!turn || stopping) return
    setStopping(true)
    try {
      await invoke('interrupt', { id: active, turn })
    } catch (e) {
      setStopping(false)
      setError(String(e))
    }
  }

  async function restoreStudio(key: string) {
    if (busy || !active || !shared || studioMode === 'read' || studioIssue) return
    setLoading('Restoring Studio values…')
    try {
      await invoke('studio_restore', { id: active, key, studioMode })
      record((previous) => ({
        ...previous,
        [active]: previous[active].map((r) => ({
          ...r,
          changes: r.changes.map((c) => (c.restore === key ? { ...c, restored: true } : c)),
        })),
      }))
    } catch (e) {
      record((previous) => ({
        ...previous,
        [active]: previous[active].map((r) => ({
          ...r,
          changes: r.changes.map((c) => (c.restore === key ? { ...c, restore: undefined } : c)),
        })),
      }))
      setError('Restore unverified. Inspect Studio before making further changes. ' + String(e))
    } finally {
      changeStudio((n) => n + 1)
      setLoading('')
    }
  }
  async function rename(id: string, title: string) {
    setLibrary(await invoke<Library>('rename_session', { project, id, title }))
  }

  return {
    projects,
    sessions: library.sessions,
    project,
    active,
    preview: !!preview,
    journalOnly: preview === 'journal',
    shared,
    studioMode,
    setup,
    setSetup,
    installed,
    detect,
    guide,
    linkPlace,
    guidance,
    setStudioMode,
    studioRevision,
    studioHistory,
    restoreStudio,
    runningStudio,
    studioIssue,
    setStudioIssue,
    studioOpen,
    setStudioOpen,
    connection,
    models,
    model,
    effort,
    writable,
    setWritable,
    chooseModel: (id: string) => {
      const selected = models.find((m) => m.id === id)
      if (selected) rememberModel(selected)
    },
    setReasoning: (level: string) => {
      if (model) rememberModel(model, level)
    },
    items,
    draft,
    setDraft,
    images,
    attach,
    removeImage: (i: number) => setImages((list) => list.filter((_, index) => index !== i)),
    busy,
    loading,
    opening: !!loading && opening.current,
    stopping,
    rename,
    turn,
    error,
    setError,
    approvals,
    loggingIn,
    clearSession,
    chooseProject,
    changeProject,
    resume,
    send,
    stop,
    decide,
    login,
    connect,
  }
}
export type Workspace = ReturnType<typeof useWorkspace>
