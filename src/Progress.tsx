import { Fragment } from 'react'
import {
  CaretRightIcon,
  CheckCircleIcon,
  CircleIcon,
  CircleNotchIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react'
import { Activity } from './Activity'
import { Measurements } from './Visuals'
import type { Guidance, Item } from './workspace'

type Step = { step: string; status: string }
const operations: Record<string, string> = {
  get_studio_state: 'Check Studio',
  search_game_tree: 'Explore the game',
  inspect_instance: 'Inspect game objects',
  script_search: 'Find game scripts',
  script_grep: 'Search scripts',
  script_read: 'Read game scripts',
  get_console_output: 'Check Studio output',
  vertex_studio_edit: 'Edit the game',
  vertex_studio_playtest: 'Run a playtest',
  vertex_studio_scene: 'Inspect the scene',
}

function label(item: Item) {
  switch (item.tool) {
    case 'studio':
      if (item.images?.length) return 'Get a Studio preview'
      if (
        item.operation?.startsWith('vertex_') &&
        item.text &&
        item.text !== 'Studio operation' &&
        item.text.length <= 95
      )
        return item.text
      return operations[item.operation ?? ''] ?? 'Inspect the game'
    case 'search':
      return 'Search the web'
    case 'command':
      return item.action === 'read'
        ? 'Read project files'
        : item.action === 'listFiles' || item.action === 'search'
          ? 'Explore the project'
          : 'Run a local command'
    case 'files':
      return 'Edit local files'
    default:
      return 'Use a connected tool'
  }
}

const issue = (s: string) =>
  ['failed', 'blocked', 'declined', 'interrupted', 'disconnected', 'unconfirmed'].includes(s)
const notes: Record<string, string> = {
  failed: 'Failed',
  blocked: 'Blocked',
  declined: 'Declined',
  interrupted: 'Stopped',
  disconnected: 'Connection lost',
  unconfirmed: 'Unconfirmed',
}

// When no plan is available, report only operations observed in this turn.
// Combine repeated work, keeping unsuccessful attempts separate from any retries.
function observed(tools: Item[]): Step[] {
  const rows = new Map<string, Step>()
  for (const tool of tools) {
    const step = label(tool)
    const status = tool.status || 'recorded'
    const key = issue(status) ? step + ' ' + status : step
    if (rows.get(key)?.status === 'inProgress') continue
    rows.set(key, { step, status })
  }
  return [...rows.values()]
}

export function groupActivity(items: Item[]) {
  const groups = new Map<string, Item[]>()
  for (const item of items) {
    if (item.kind !== 'progress' && item.kind !== 'tool') continue
    const key = item.turnId ?? item.id
    const group = groups.get(key)
    if (group) group.push(item)
    else groups.set(key, [item])
  }
  return groups
}

export function Progress({
  group,
  project,
  guide,
  approval,
}: {
  group: Item[]
  project: string
  approval?: string
  guide?: Guidance
}) {
  const plan = group.filter((item) => item.kind === 'progress').at(-1)?.steps
  const tools = group.filter((item) => item.kind === 'tool')
  const ended = group.find((item) => item.turnStatus && item.turnStatus !== 'inProgress')?.turnStatus
  const actual = observed(tools)
  const planned = !!plan?.length
  const rows = planned ? [...plan, ...actual.filter((row) => issue(row.status))] : actual
  const count = plan?.filter((step) => step.status === 'completed').length
  if (!rows.length) return null
  return (
    <section className="progress-list" aria-label="Task progress">
      <ol aria-live="polite" aria-relevant="additions text">
        {rows.map(({ step, status }, i) => {
          const state =
            ended && status === 'inProgress'
              ? ended === 'completed' || ended === 'failed'
                ? 'unconfirmed'
                : ended
              : status
          const waiting =
            state === 'inProgress' &&
            !!approval &&
            (planned || tools.some((t) => t.id === approval && label(t) === step))
          const failed = issue(state)
          const Icon = failed
            ? WarningCircleIcon
            : state === 'completed'
              ? CheckCircleIcon
              : state === 'inProgress'
                ? CircleNotchIcon
                : CircleIcon
          return (
            <li key={i} data-state={state} data-issue={failed}>
              <Icon
                aria-hidden="true"
                className={state === 'inProgress' ? 'spin' : ''}
                size={16}
                weight={state === 'completed' ? 'fill' : 'regular'}
              />
              <span>
                <span className="sr-only">
                  {state === 'completed'
                    ? 'Completed '
                    : state === 'inProgress'
                      ? 'In progress '
                      : state === 'pending'
                        ? 'Pending '
                        : ''}
                </span>
                {step}
              </span>
              {waiting && <small>Needs approval</small>}
              {failed && <small>{notes[state]}</small>}
            </li>
          )
        })}
      </ol>
      <details className="progress-detail">
        <summary>
          <CaretRightIcon className="caret" size={13} />
          {planned ? count + ' of ' + plan.length + ' tasks · ' : ''}Details
        </summary>
        {guide && guide.mode !== 'general' && (
          <div className="game-context">
            {guide.skills.join(' · ')}
            {guide.index.status === 'unavailable'
              ? ' · Game index unavailable'
              : guide.index.objects != null
                ? ' · ' + guide.index.objects + ' objects (' + guide.index.status + ')'
                : ''}
          </div>
        )}
        {tools.map((item) => (
          <Fragment key={item.id}>
            <Activity item={item} project={project} />
            {item.scene && <Measurements scene={item.scene} />}
          </Fragment>
        ))}
        {planned && !tools.length && <p>No tool activity recorded.</p>}
      </details>
    </section>
  )
}
