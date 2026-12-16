// Overhedge: the Team panel as it draws: the team server's orchestrators (one row each: project,
// owner, status line, last activity, open decisions; quiet rows dimmed), and the opened row's
// status card, its thread with you and a message box. Presentational only; OverhedgeTeamPanel.tsx
// feeds it. See OVERHEDGE.md, "Team orchestrators".
import { RefreshCw, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/class-names'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import type {
  TeamStatus,
  TeamThread,
  TeamThreadMessage
} from '../../../../../shared/overhedge-team/team-contract'
import type { OverhedgeTeamServer } from '../../../../../shared/rpc-contract/overhedge-team-params'
import { teamAge, teamRows, type TeamRow } from './team-panel-model'

export type TeamStatusLoad =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; status: TeamStatus }

export type TeamThreadLoad =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; thread: TeamThread }

export type OverhedgeTeamPanelViewProps = {
  server: OverhedgeTeamServer
  servers: readonly OverhedgeTeamServer[]
  onServer: (id: string) => void
  load: TeamStatusLoad
  now: number
  selectedRouteId: string | null
  onSelect: (routeId: string) => void
  thread: TeamThreadLoad | null
  draft: string
  onDraft: (text: string) => void
  onSend: () => void
  sending: boolean
  sendError: string | null
  onRefresh: () => void
  onAddServer: () => void
  onRemoveServer: () => void
}

function ageText(at: number | null, now: number, t: Translate): string {
  if (at === null) {
    return t('overhedge.team.age.unknown', 'no activity seen')
  }
  const age = teamAge(at, now)
  switch (age.unit) {
    case 'now':
      return t('overhedge.team.age.now', 'just now')
    case 'minutes':
      return t('overhedge.team.age.minutes', '{{count}} min ago', { count: age.count })
    case 'hours':
      return t('overhedge.team.age.hours', '{{count}} h ago', { count: age.count })
    case 'days':
      return t('overhedge.team.age.days', '{{count}} d ago', { count: age.count })
  }
}

function ActivityDot({ row }: { row: TeamRow }): React.JSX.Element {
  return (
    <span
      aria-hidden
      className={cn(
        'mt-1.5 size-2 shrink-0 rounded-full',
        row.activity === 'running' && 'bg-(--status-success)',
        row.activity === 'recent' && 'bg-muted-foreground/60',
        row.activity !== 'running' &&
          row.activity !== 'recent' &&
          'border border-muted-foreground/50'
      )}
    />
  )
}

function ownerText(row: TeamRow, t: Translate): string {
  if (!row.owner) {
    return t('overhedge.team.noOwner', 'no owner set')
  }
  return row.ownedByYou
    ? t('overhedge.team.ownerYou', '{{owner}} (you)', { owner: row.owner })
    : row.owner
}

function DecisionCount({ count }: { count: number }): React.JSX.Element | null {
  const t = useTranslate()
  if (count === 0) {
    return null
  }
  return (
    <span className="shrink-0 rounded-sm bg-(--status-warning-background) px-1.5 py-0.5 text-2xs font-medium text-(--status-warning-text)">
      {count === 1
        ? t('overhedge.team.decisionOne', '1 decision')
        : t('overhedge.team.decisionMany', '{{count}} decisions', { count })}
    </span>
  )
}

function TeamRowButton(props: {
  row: TeamRow
  now: number
  selected: boolean
  onSelect: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const { row } = props
  return (
    <button
      type="button"
      data-current={props.selected ? 'true' : undefined}
      aria-current={props.selected ? 'true' : undefined}
      onClick={props.onSelect}
      className={cn(
        'flex w-full min-w-0 items-start gap-2.5 rounded-md px-2.5 py-2 text-left hover:bg-accent',
        props.selected && 'bg-accent',
        row.dimmed && 'opacity-60'
      )}
    >
      <ActivityDot row={row} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="truncate text-sm font-medium">{row.project ?? row.chat}</span>
          <span className="ml-auto shrink-0 text-xs text-muted-foreground">
            {row.activity === 'running'
              ? t('overhedge.team.running', 'working now')
              : row.activity === 'unavailable'
                ? t('overhedge.team.unavailable', 'unavailable')
                : ageText(row.lastActivityAt, props.now, t)}
          </span>
        </span>
        <span className="truncate text-xs text-muted-foreground">
          {row.project ? `${row.chat} · ` : ''}
          {ownerText(row, t)}
        </span>
        <span className="flex min-w-0 items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-xs">
            {row.statusLine ?? (
              <span className="text-muted-foreground">
                {t('overhedge.team.noStatus', 'No status published')}
              </span>
            )}
          </span>
          <DecisionCount count={row.decisionCount} />
        </span>
      </span>
    </button>
  )
}

function Section(props: { title: string; children: React.ReactNode }): React.JSX.Element {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-2xs font-semibold tracking-wider text-muted-foreground uppercase">
        {props.title}
      </span>
      {props.children}
    </div>
  )
}

function messageState(message: TeamThreadMessage, t: Translate): string {
  switch (message.state) {
    case 'waiting':
      return t('overhedge.team.state.waiting', 'Waiting for the chat')
    case 'delivered':
      return t('overhedge.team.state.delivered', 'Delivered, being answered')
    case 'answered':
      return message.reply
        ? t('overhedge.team.state.answered', 'Answered')
        : t('overhedge.team.state.answeredNoText', 'Answered, without a written reply')
    case 'not_delivered':
      return t('overhedge.team.state.notDelivered', 'Not delivered: the chat changed')
  }
}

function ThreadView(props: { thread: TeamThreadLoad | null; now: number }): React.JSX.Element {
  const t = useTranslate()
  const { thread } = props
  if (!thread || thread.kind === 'loading') {
    return (
      <p className="text-xs text-muted-foreground">
        {t('overhedge.team.threadLoading', 'Loading your messages…')}
      </p>
    )
  }
  if (thread.kind === 'error') {
    return <p className="text-xs text-destructive">{thread.message}</p>
  }
  if (thread.thread.messages.length === 0) {
    return (
      <p className="text-xs text-muted-foreground">
        {t('overhedge.team.threadEmpty', 'You have not messaged this orchestrator yet.')}
      </p>
    )
  }
  return (
    <ol className="flex flex-col gap-2">
      {thread.thread.messages.map((message) => (
        <li key={message.id} className="flex flex-col gap-1">
          <div className="ml-6 rounded-md bg-muted px-2.5 py-1.5 text-sm whitespace-pre-wrap">
            {message.text}
          </div>
          <span className="ml-6 text-2xs text-muted-foreground">
            {ageText(message.at, props.now, t)} · {messageState(message, t)}
          </span>
          {message.reply ? (
            <div className="mr-6 rounded-md border border-border px-2.5 py-1.5 text-sm whitespace-pre-wrap">
              {message.reply.text}
            </div>
          ) : null}
        </li>
      ))}
    </ol>
  )
}

function DetailCard(props: OverhedgeTeamPanelViewProps & { row: TeamRow }): React.JSX.Element {
  const t = useTranslate()
  const { row } = props
  const status = row.status
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <span className="text-sm font-semibold">{row.chat}</span>
        <span className="text-xs text-muted-foreground">
          {[row.project, ownerText(row, t)].filter(Boolean).join(' · ')}
        </span>
        <span className="text-xs text-muted-foreground">
          {row.activity === 'running'
            ? t('overhedge.team.detailRunning', 'Working on a turn now')
            : row.activity === 'unavailable'
              ? t(
                  'overhedge.team.detailUnavailable',
                  'The chat was cleared or replaced; its owner must set it up again.'
                )
              : t('overhedge.team.detailLastActive', 'Last active {{age}}', {
                  age: ageText(row.lastActivityAt, props.now, t)
                })}
        </span>
      </div>
      <Section title={t('overhedge.team.currentWork', 'Current work')}>
        <p className="text-sm">
          {row.statusLine ?? t('overhedge.team.noStatus', 'No status published')}
        </p>
        {row.statusSource ? (
          <span className="text-2xs text-muted-foreground">
            {row.statusSource === 'orchestration'
              ? t('overhedge.team.fromRun', 'From its orchestration run')
              : t('overhedge.team.fromSummary', 'Its last summary line')}
          </span>
        ) : null}
      </Section>
      {status.openDecisions.length > 0 ? (
        <Section title={t('overhedge.team.openDecisions', 'Waiting for the owner')}>
          <ul className="flex list-disc flex-col gap-0.5 pl-4 text-sm">
            {status.openDecisions.map((question, index) => (
              <li key={`${index}:${question}`}>{question}</li>
            ))}
          </ul>
        </Section>
      ) : null}
      {status.scheduled.length > 0 ? (
        <Section title={t('overhedge.team.scheduled', 'Scheduled')}>
          <ul className="flex list-disc flex-col gap-0.5 pl-4 text-sm">
            {status.scheduled.map((item, index) => (
              <li key={`${index}:${item}`}>{item}</li>
            ))}
          </ul>
        </Section>
      ) : null}
      <Section title={t('overhedge.team.thread', 'Your messages')}>
        <ThreadView thread={props.thread} now={props.now} />
      </Section>
    </div>
  )
}

/** Below the scrolling card, so it stays in view however long the card and thread get. */
function Composer(props: OverhedgeTeamPanelViewProps & { row: TeamRow }): React.JSX.Element {
  const t = useTranslate()
  const { row } = props
  return (
    <div className="flex shrink-0 flex-col gap-1.5 border-t border-border pt-2">
        <Textarea
          value={props.draft}
          onChange={(event) => props.onDraft(event.target.value)}
          placeholder={t('overhedge.team.placeholder', 'Message {{chat}}…', { chat: row.chat })}
          disabled={row.activity === 'unavailable' || props.sending}
          className="min-h-16"
          aria-label={t('overhedge.team.messageLabel', 'Message to {{chat}}', { chat: row.chat })}
        />
        <div className="flex items-start gap-2">
          <span className="min-w-0 flex-1 text-2xs text-muted-foreground">
            {props.sendError ? (
              <span className="text-destructive">{props.sendError}</span>
            ) : (
              t(
                'overhedge.team.sendNote',
                'Arrives as from {{you}} via team access. It answers; changes need its owner’s approval.',
                { you: props.load.kind === 'ready' ? props.load.status.you : props.server.person }
              )
            )}
          </span>
          <Button
            size="sm"
            onClick={props.onSend}
            disabled={!props.draft.trim() || props.sending || row.activity === 'unavailable'}
          >
            <Send />
            {props.sending
              ? t('overhedge.team.sending', 'Sending…')
              : t('overhedge.team.send', 'Send')}
          </Button>
        </div>
    </div>
  )
}

export function OverhedgeTeamPanelView(props: OverhedgeTeamPanelViewProps): React.JSX.Element {
  const t = useTranslate()
  const rows = props.load.kind === 'ready' ? teamRows(props.load.status, props.now) : []
  const selected = rows.find((row) => row.routeId === props.selectedRouteId) ?? null
  return (
    <div className="@container/team flex min-w-0 flex-col gap-3">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {props.servers.length > 1 ? (
          <select
            className="h-7 rounded-md border border-border bg-transparent px-2 text-sm"
            value={props.server.id}
            onChange={(event) => props.onServer(event.target.value)}
            aria-label={t('overhedge.team.server', 'Team server')}
          >
            {props.servers.map((server) => (
              <option key={server.id} value={server.id}>
                {server.server}
              </option>
            ))}
          </select>
        ) : (
          <span className="text-sm font-medium">{props.server.server}</span>
        )}
        <span className="text-xs text-muted-foreground">
          {t('overhedge.team.youAre', 'as {{person}}', { person: props.server.person })}
        </span>
        <span className="ml-auto flex items-center gap-1">
          <Button variant="ghost" size="xs" onClick={props.onRefresh}>
            <RefreshCw />
            {t('overhedge.team.refresh', 'Refresh')}
          </Button>
          <Button variant="ghost" size="xs" onClick={props.onAddServer}>
            {t('overhedge.team.addServer', 'Add team server')}
          </Button>
          <Button variant="ghost" size="xs" onClick={props.onRemoveServer}>
            {t('overhedge.team.removeServer', 'Remove')}
          </Button>
        </span>
      </div>
      {props.load.kind === 'loading' ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          {t('overhedge.team.loading', 'Reading the team server…')}
        </p>
      ) : props.load.kind === 'error' ? (
        <p className="py-6 text-center text-sm text-destructive">{props.load.message}</p>
      ) : rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          {t('overhedge.team.empty', 'No orchestrators are shared with you on this server yet.')}
        </p>
      ) : (
        <div className="flex min-w-0 flex-col gap-3 @[640px]/team:flex-row">
          <ul
            className="scrollbar-sleek flex max-h-[60vh] min-w-0 flex-col gap-0.5 overflow-y-auto @[640px]/team:w-[44%] @[640px]/team:shrink-0"
            aria-label={t('overhedge.team.listLabel', 'Orchestrators')}
          >
            {rows.map((row) => (
              <li key={row.routeId}>
                <TeamRowButton
                  row={row}
                  now={props.now}
                  selected={row.routeId === props.selectedRouteId}
                  onSelect={() => props.onSelect(row.routeId)}
                />
              </li>
            ))}
          </ul>
          <div className="flex max-h-[60vh] min-w-0 flex-1 flex-col gap-2 border-t border-border pt-3 @[640px]/team:border-t-0 @[640px]/team:border-l @[640px]/team:pt-0 @[640px]/team:pl-4">
            {selected ? (
              <>
                <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto">
                  <DetailCard {...props} row={selected} />
                </div>
                <Composer {...props} row={selected} />
              </>
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">
                {t('overhedge.team.pick', 'Open an orchestrator to see its status and message it.')}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
