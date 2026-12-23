import { invoke } from '@tauri-apps/api/core'
import { useState, useMemo } from 'react'
import {
  ArrowCounterClockwiseIcon,
  CaretRightIcon,
  CubeIcon,
  FileCodeIcon,
  PlayIcon,
  CaretDownIcon,
  ShieldCheckIcon,
  EyeIcon,
  PencilSimpleIcon,
} from '@phosphor-icons/react'
import { Modal, Choice } from '../controls'
import type { Workspace, Guidance } from '../workspace'

export type StudioMode = 'read' | 'ask' | 'workspace'
export const modes = { read: 'Read Only', ask: 'Ask Before Editing', workspace: 'Workspace Access' }
type ObjectEdit = {
  op: 'create' | 'update' | 'move'
  path: string
  className: string
  destination?: string
  properties: Record<string, unknown>
  source?: string
  restore?: string
  restored?: boolean
  fields?: string[]
  scriptChanged?: boolean
  outcome?: 'verified' | 'unknown' | 'skipped' | 'restoring' | 'restored'
  before: { properties?: Record<string, unknown>; source?: string }
}
export type Review = Partial<Guidance> & {
  id: string
  place: string
  placeId?: string
  kind: 'edit' | 'test' | 'scene'
  progress?: number
  scene?: { cameraPosition?: number[]; lookAt?: number[]; client: boolean }
  status:
    | 'pending'
    | 'working'
    | 'applied'
    | 'declined'
    | 'unverified'
    | 'tested'
    | 'partial'
    | 'interrupted'
    | 'expired'
  archived?: boolean
  created?: number
  summary: string
  changes: ObjectEdit[]
  error?: string
  test?: { paths: string[]; touch?: string; route?: string[]; waitSeconds?: number }
  report?: {
    before?: Sample
    after?: Sample
    later?: Sample
    contact?: { moved?: boolean }
    steps?: { part: string; sample: Sample }[]
    recentOutput: string
  }
}
type Reading = {
  exists: boolean
  text?: string
  value?: string
  transparency?: number
  canTouch?: boolean
}
type Sample = Record<string, Reading>

function reading(sample?: Reading) {
  if (!sample) return 'Unavailable'
  if (!sample.exists) return 'Missing'
  if (sample.transparency !== undefined)
    return `Transparency ${sample.transparency} · Touch ${sample.canTouch ? 'on' : 'off'}`
  return sample.value ?? sample.text ?? 'Present'
}

function TestResults({ review }: { review: Review }) {
  const { test, report } = review
  if (!test || !report) return null
  return (
    <>
      <p>
        Returned to Edit mode.{' '}
        {test.touch &&
          (report.contact?.moved ? 'Moved the test character to ' : 'Could not move the character to ')}
        {test.touch && <code>{test.touch}</code>}
      </p>
      {test.paths.map((path) => (
        <details className="object-edit" key={path} open>
          <summary>
            <CaretRightIcon size={12} className="caret" />
            <code>{path}</code>
          </summary>
          {[
            { part: 'Before', sample: report.before },
            ...(report.steps ?? []),
            { part: 'After', sample: report.after },
            { part: `+${test.waitSeconds ?? 4}s`, sample: report.later },
          ].map(({ part, sample }, i) => (
            <div className="property-change" key={i}>
              <span>{part}</span>
              <code>{reading(sample?.[path])}</code>
            </div>
          ))}
        </details>
      ))}
      <details className="object-edit" open>
        <summary>
          <CaretRightIcon size={12} className="caret" />
          Recent Studio output
        </summary>
        <pre className="test-log">{report.recentOutput || 'No output returned.'}</pre>
      </details>
    </>
  )
}
export function ModeMenu({
  mode,
  choose,
  disabled = false,
  canEdit,
}: {
  mode: StudioMode
  choose: (mode: StudioMode) => void
  disabled?: boolean
  canEdit: boolean
}) {
  const Icon = mode === 'read' ? EyeIcon : mode === 'ask' ? ShieldCheckIcon : PencilSimpleIcon
  return (
    <Choice
      className="plain mode-menu"
      label="Studio access"
      selected={mode}
      disabled={disabled}
      side="top"
      choose={(id) => choose(id as StudioMode)}
      options={[
        { id: 'read', label: modes.read, icon: <EyeIcon />, hint: 'Inspect only' },
        {
          id: 'ask',
          label: modes.ask,
          icon: <ShieldCheckIcon />,
          hint: 'Review every batch',
          disabled: !canEdit,
        },
        {
          id: 'workspace',
          label: modes.workspace,
          icon: <PencilSimpleIcon />,
          hint: 'Edit this place directly',
          disabled: !canEdit,
        },
      ]}
    >
      <Icon size={16} />
      {modes[mode]}
      <CaretDownIcon size={12} />
    </Choice>
  )
}

// Bound the LCS matrix. Large scripts fall back to a full replacement diff.
function lineDiff(before: string, after: string) {
  const a = before ? before.split('\n') : []
  const b = after ? after.split('\n') : []
  const rows: { kind: string; text: string }[] = []
  const stride = b.length + 1
  const cells = (a.length + 1) * stride
  const dp = new Uint32Array(cells <= 750000 ? cells : 0)
  if (dp.length)
    for (let i = a.length - 1; i >= 0; i--)
      for (let j = b.length - 1; j >= 0; j--) {
        const k = i * stride + j
        dp[k] = a[i] === b[j] ? dp[k + stride + 1] + 1 : Math.max(dp[k + 1], dp[k + stride])
      }
  let i = 0,
    j = 0
  while (i < a.length || j < b.length) {
    const k = i * stride + j
    if (dp.length && i < a.length && j < b.length && a[i] === b[j]) {
      rows.push({ kind: 'same', text: '  ' + a[i++] })
      j++
    } else if (i < a.length && (!dp.length || j === b.length || dp[k + stride] >= dp[k + 1]))
      rows.push({ kind: 'remove', text: '- ' + a[i++] })
    else rows.push({ kind: 'add', text: '+ ' + b[j++] })
  }
  return rows
}
function ScriptDiff({ before, after }: { before: string; after: string }) {
  const lines = useMemo(() => lineDiff(before, after), [before, after])
  return (
    <pre className="patch studio-patch" tabIndex={0} aria-label="Luau diff">
      <code>
        {lines.map((l, i) => (
          <span key={i} className={l.kind}>
            {l.text}
            {'\n'}
          </span>
        ))}
      </code>
    </pre>
  )
}
function Details({
  row,
  restore,
  expanded,
  reverse,
  observation,
}: {
  observation?: string
  row: ObjectEdit
  restore?: (row: ObjectEdit) => void
  expanded?: boolean
  reverse?: boolean
}) {
  const Icon = row.source !== undefined || row.scriptChanged ? FileCodeIcon : CubeIcon
  return (
    <details className="object-edit" open={expanded}>
      <summary>
        <CaretRightIcon size={12} className="caret" />
        <Icon size={16} />
        <span>
          {row.path}
          <small>
            {row.className}
            {observation ? ' · Now ' + observation : ''}
            {row.outcome
              ? ' · ' +
                {
                  verified: 'Verified',
                  unknown: 'Check in Studio',
                  skipped: 'Not attempted',
                  restoring: 'Restore unconfirmed',
                  restored: 'Restored',
                }[row.outcome]
              : ''}
            {row.op !== 'update'
              ? ' · No rollback'
              : row.restore && !row.restored && !reverse
                ? ' · Guarded restore'
                : ''}
          </small>
        </span>
        <small className={row.op === 'create' ? 'added' : ''}>
          {reverse
            ? 'Restore'
            : row.restored
              ? 'Restored'
              : { create: 'Create', update: 'Edit', move: 'Move' }[row.op]}
        </small>
      </summary>
      {row.destination && <p>Move to {row.destination}</p>}
      {row.fields && (
        <p>
          {[...row.fields, ...(row.scriptChanged ? ['Luau source'] : [])].join(', ') ||
            'Object details only'}
        </p>
      )}
      {Object.entries(row.properties).map(([name, value]) => (
        <div key={name} className="property-change">
          <span>{name}</span>
          <code>
            {row.before?.properties && (
              <>
                <del>{JSON.stringify(reverse ? value : row.before.properties[name])}</del> →{' '}
              </>
            )}
            {JSON.stringify(reverse ? row.before.properties?.[name] : value)}
          </code>
        </div>
      ))}
      {row.source !== undefined && (
        <ScriptDiff
          before={reverse ? row.source : (row.before?.source ?? '')}
          after={reverse ? (row.before?.source ?? '') : row.source}
        />
      )}
      {restore && row.restore && !row.restored && (
        <button className="plain restore" onClick={() => restore(row)}>
          <ArrowCounterClockwiseIcon />
          Restore previous values
        </button>
      )}
    </details>
  )
}
export function ReviewBody({
  review,
  restore,
  session,
}: {
  session?: string
  review: Review
  restore?: (row: ObjectEdit) => void
}) {
  const { test, scene } = review
  const [observations, observe] = useState<string[]>([])
  const [checking, check] = useState(false)
  const [error, fail] = useState('')
  async function compare() {
    check(true)
    fail('')
    observe([])
    try {
      observe(await invoke<string[]>('studio_reconcile', { id: session, operation: review.id }))
    } catch (e) {
      fail(String(e))
    } finally {
      check(false)
    }
  }
  return (
    <div className="review-body">
      <div className="review-target">
        <CubeIcon size={15} />
        {review.place}
        {review.placeId ? ' · ' + review.placeId : ''} ·{' '}
        {scene
          ? scene.client
            ? 'Play viewport'
            : 'Edit viewport'
          : review.kind === 'test'
            ? 'Playtest'
            : review.changes.length + ' object' + (review.changes.length === 1 ? '' : 's')}
      </div>
      <p>{review.summary}</p>
      {scene && (
        <p>
          Capture one{' '}
          {scene.cameraPosition
            ? 'temporary view from ' +
              scene.cameraPosition.join(', ') +
              ' toward ' +
              scene.lookAt?.join(', ')
            : 'current view'}{' '}
          and attach it to this Codex turn. Visible UI and place content may be retained in the session.
        </p>
      )}
      {review.progress != null && (
        <p>
          {review.progress} of {review.changes.length} verified
        </p>
      )}
      {session &&
        review.kind === 'edit' &&
        ['partial', 'interrupted', 'unverified'].includes(review.status) && (
          <>
            <button className="secondary" disabled={checking} onClick={() => void compare()}>
              {checking ? 'Checking…' : 'Check paths in current place'}
            </button>
            <p>
              Checks names and classes only. Verify the place, source and properties before continuing.
            </p>
            {error && <p role="alert">{error}</p>}
          </>
        )}
      {session && review.mode && review.mode !== 'general' && (
        <div className="game-context">
          {review.mode} · {review.skills?.join(' · ')}
          {review.index?.objects != null &&
            ' · ' + review.index.objects + ' objects (' + review.index.status + ')'}
        </div>
      )}
      {review.archived && (
        <p className="review-target">
          Saved summary · {review.created && new Date(review.created * 1000).toLocaleString()} · No live
          restore points
        </p>
      )}
      {review.status === 'expired' && (
        <p>Review ended before dispatch. No approved operation was sent.</p>
      )}
      {['partial', 'interrupted', 'unverified'].includes(review.status) && (
        <p role="alert">
          {review.kind === 'test'
            ? 'Check Studio and stop play if necessary.'
            : 'Inspect these paths in Studio before retrying. Changes may be incomplete. No automatic rollback.'}
        </p>
      )}
      {review.error && <p role="alert">{review.error}</p>}
      {review.report ? (
        <TestResults review={review} />
      ) : test ? (
        <>
          {review.status === 'pending' && (
            <p>
              Runs all place scripts, which can have external effects, and shares recent output with
              Codex. Approve only trusted code. Vertex will attempt to return to Edit mode.
            </p>
          )}
          {test.touch && (
            <p>
              Move the test character to <code>{test.touch}</code>.
            </p>
          )}
          {!!test.route?.length && (
            <p>
              Move the test character in order through <code>{test.route.join(' → ')}</code>.
            </p>
          )}
          {!!test.paths.length && (
            <details>
              <summary>Runtime checks · {test.waitSeconds ?? 4}s follow-up</summary>
              {test.paths.map((path, i) => (
                <code key={i} className="block">
                  {path}
                </code>
              ))}
            </details>
          )}
        </>
      ) : (
        review.kind === 'edit' && (
          <>
            {review.status === 'pending' && (
              <small>
                {review.changes.some((row) => row.source !== undefined)
                  ? 'Includes script changes. Expand a script to review the code. '
                  : 'Expand an object to review its changes. '}
                {review.changes.some((row) => row.op !== 'update') &&
                  'New objects and moves can’t be undone here. '}
                {review.changes.length > 1 && 'If a step fails, earlier edits may remain.'}
              </small>
            )}
            <div className="object-list">
              {review.changes.map((row, i) => (
                <Details
                  key={row.path}
                  observation={observations[i]}
                  row={row}
                  restore={restore}
                  expanded={review.changes.length === 1 && !!session}
                />
              ))}
            </div>
          </>
        )
      )}
    </div>
  )
}
const labels = {
  pending: 'Proposed',
  working: 'In progress',
  declined: 'Declined',
  applied: 'Applied',
  unverified: 'Check Studio',
  tested: 'Playtest finished',
  partial: 'Partially applied',
  expired: 'Review expired',
  interrupted: 'Interrupted · Check Studio',
}
export function History({ w }: { w: Workspace }) {
  const [selected, show] = useState('')
  const [rollback, set] = useState<ObjectEdit>()
  const review = w.studioHistory.find((r) => r.id === selected)
  const close = () => {
    show('')
    set(undefined)
  }
  const canRestore =
    review?.status === 'applied' &&
    w.studioMode !== 'read' &&
    w.shared &&
    !w.studioIssue &&
    !w.busy &&
    !w.preview
  return (
    <div className="studio-history">
      {!w.studioHistory.length && (
        <p className="studio-note">Live changes and playtests appear here for this session.</p>
      )}
      {w.studioHistory.map((r) => (
        <button key={r.id} className="history-entry" onClick={() => show(r.id)}>
          {r.kind === 'test' ? <PlayIcon /> : <CubeIcon />}
          <span>
            {r.summary}
            <small>
              {labels[r.status]}
              {r.kind === 'test'
                ? ''
                : ' · ' + r.changes.length + ' object' + (r.changes.length === 1 ? '' : 's')}
              {r.changes.some((c) => c.restored || c.outcome === 'restored') ? ' · Restored' : ''}
              {r.archived ? ' · ' + r.place : ''}
            </small>
          </span>
          <CaretRightIcon size={12} />
        </button>
      ))}
      {review && (
        <Modal title={rollback ? 'Restore previous values?' : labels[review.status]} close={close}>
          {rollback ? (
            <>
              <p className="review-target">{rollback.path}</p>
              <p>
                Restore the previous script or properties shown below. Vertex will refuse if the affected
                values or object changed.
              </p>
              <Details row={rollback} expanded reverse />
              <div className="request-actions">
                <button className="secondary" onClick={() => set(undefined)}>
                  Cancel
                </button>
                <button
                  className="primary"
                  disabled={!canRestore}
                  onClick={() => {
                    void w.restoreStudio(rollback.restore!)
                    close()
                  }}
                >
                  Restore
                </button>
              </div>
            </>
          ) : (
            <ReviewBody
              review={review}
              session={
                w.shared && !w.studioIssue && !w.busy && !w.preview ? (w.active ?? undefined) : undefined
              }
              restore={canRestore ? set : undefined}
            />
          )}
        </Modal>
      )}
    </div>
  )
}
