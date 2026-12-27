// Overhedge: the Move dialog's checkbox tree: workspaces, then chats, coordinators with their
// workers nested; each row says what the move does to it. Looks like upstream's account-switch
// session tree (same row primitive and keyboard handling).
import { Fragment } from 'react'
import { ArrowRight, Copy, Folder, SquareTerminal } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import { selectKnownWorktreeById } from '@/store/workspaces/selection/known-worktree-selection'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import { resolveWorktreeDisplayName } from '@/lib/workspace/display/worktree-default-display-name'
import type { ClaudeMigrationPlanRow } from '../../../../../shared/claude-accounts/claude-chat-migration-plan'
import { ResumeTreeRow } from '../../native-chat-recovery/tree/NativeChatResumeTreeRow'
import {
  resumeSelectionState,
  toggleResumeSelection
} from '../../native-chat-recovery/tree/native-chat-resume-on-restart-grouping'
import { moveInTree } from '../../native-chat-recovery/tree/native-chat-resume-tree-keys'
import {
  moveChatEffect,
  moveChatName,
  type MoveChatEffect,
  type MoveChatsGroup
} from './move-chats-view-model'

// The store fields a workspace row's catalog lookup reads (selectKnownWorktreeById).
const KNOWN_WORKTREE_FIELDS = [
  'activeWorktreeId',
  'activeWorkspaceExecutionHostId',
  'worktreesByRepo',
  'folderWorkspaces',
  'repos',
  'projectGroups',
  'detectedWorktreesByRepo',
  'floatingWorkspacePath'
] as const

type TreeProps = {
  groups: readonly MoveChatsGroup[]
  planned: ReadonlyMap<string, ClaudeMigrationPlanRow>
  selected: ReadonlySet<string>
  /** Read-only after a move: the rows show what happened. */
  readOnly: boolean
  onToggle: (chatId: string, checked: boolean) => void
}

const EMPTY_SLOT = <span aria-hidden="true" />

export function OverhedgeMoveChatsTree(props: TreeProps): React.JSX.Element {
  const t = useTranslate()
  return (
    <div
      role="tree"
      tabIndex={0}
      aria-label={t('overhedge.moveChats.treeLabel', 'Claude chats')}
      className="relative max-h-72 min-h-0 overflow-y-auto scrollbar-sleek rounded-md bg-worktree-sidebar p-1.5 pb-2"
      onKeyDown={moveInTree}
    >
      {props.groups.map((group) => (
        <Fragment key={group.workspaceId ?? '__none__'}>
          <WorkspaceRow group={group} {...props} />
          {group.nodes.map((node) => (
            <Fragment key={node.row.chatId}>
              <ChatRow row={node.row} depth={1} {...props} />
              {node.workers.map((worker) => (
                <ChatRow
                  key={worker.chatId}
                  row={worker}
                  depth={2}
                  coordinator={node.row}
                  {...props}
                />
              ))}
            </Fragment>
          ))}
        </Fragment>
      ))}
    </div>
  )
}

function WorkspaceRow({
  group,
  selected,
  readOnly,
  onToggle
}: TreeProps & { group: MoveChatsGroup }): React.JSX.Element {
  const t = useTranslate()
  const worktree = useAppStoreFields(KNOWN_WORKTREE_FIELDS, (state) =>
    selectKnownWorktreeById(state, group.workspaceId ?? null)
  )
  const name =
    (worktree && resolveWorktreeDisplayName(worktree)) ||
    group.workspaceName ||
    (group.workspaceId
      ? (group.workspaceId.split(/[\\/]/).pop() ?? group.workspaceId)
      : t('overhedge.moveChats.noWorkspace', 'Other chats'))
  const ids = group.nodes.flatMap((node) => [
    node.row.chatId,
    ...node.workers.map((worker) => worker.chatId)
  ])
  const selection = resumeSelectionState(ids, selected)
  return (
    <div className="sticky -top-1.5 z-10 border-b border-worktree-sidebar-border bg-worktree-sidebar">
      <ResumeTreeRow
        depth={0}
        name={name}
        checked={selection.checked}
        disabled={readOnly}
        checkboxSlot={readOnly ? EMPTY_SLOT : undefined}
        onCheckedChange={() => toggleResumeSelection(ids, selection, onToggle)}
        checkboxLabel={t('overhedge.moveChats.selectWorkspace', 'Select all chats in {{name}}', {
          name
        })}
      >
        <Folder className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="min-w-0 truncate text-[13px] font-medium text-foreground">{name}</span>
        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">({ids.length})</span>
      </ResumeTreeRow>
    </div>
  )
}

function ChatRow({
  row,
  depth,
  coordinator,
  planned,
  selected,
  readOnly,
  onToggle
}: TreeProps & {
  row: ClaudeMigrationPlanRow
  depth: number
  coordinator?: ClaudeMigrationPlanRow
}): React.JSX.Element {
  const t = useTranslate()
  const name = moveChatName(row)
  const fallback =
    row.kind === 'terminal'
      ? t('overhedge.moveChats.unnamedTerminal', 'Claude terminal')
      : t('overhedge.moveChats.unnamedChat', 'Unnamed chat')
  const text = name.text ?? fallback
  const coordinatorPlan = coordinator ? planned.get(coordinator.chatId) : undefined
  const coordinatorChanges =
    coordinator &&
    selected.has(coordinator.chatId) &&
    coordinatorPlan &&
    coordinatorPlan.status !== 'unchanged' &&
    coordinatorPlan.restart !== 'none'
      ? { to: coordinatorPlan.to.label }
      : undefined
  const effect = moveChatEffect({
    row,
    planned: planned.get(row.chatId),
    selected: selected.has(row.chatId),
    coordinatorChanges
  })
  return (
    <ResumeTreeRow
      depth={depth}
      compact
      name={text}
      checked={selected.has(row.chatId)}
      disabled={readOnly}
      checkboxSlot={readOnly ? EMPTY_SLOT : undefined}
      onCheckedChange={(next) => onToggle(row.chatId, next)}
      checkboxLabel={text}
    >
      <span className="inline-flex shrink-0" aria-hidden="true">
        {row.kind === 'terminal' ? (
          <SquareTerminal className="size-3.5 text-muted-foreground" />
        ) : (
          <AgentIcon agent="claude" size={13} />
        )}
      </span>
      <span
        data-dimmed={name.dimmed}
        className="min-w-0 flex-1 truncate text-xs text-foreground/90 data-[dimmed=true]:text-muted-foreground"
        title={text}
      >
        {text}
      </span>
      {row.role !== 'chat' ? (
        <Badge variant="referenceLabel">
          {row.role === 'coordinator'
            ? t('overhedge.moveChats.coordinator', 'coordinator')
            : t('overhedge.moveChats.worker', 'worker')}
        </Badge>
      ) : null}
      <EffectLabel effect={effect} t={t} />
    </ResumeTreeRow>
  )
}

function EffectLabel({ effect, t }: { effect: MoveChatEffect; t: Translate }): React.JSX.Element {
  switch (effect.kind) {
    case 'idle':
      return <span className="shrink-0" />
    case 'unchanged':
      return (
        <span className="max-w-40 shrink-0 truncate text-[11px] text-muted-foreground">
          {effect.hostDefault
            ? t('overhedge.moveChats.alreadyHostDefault', 'Already follows host default')
            : t('overhedge.moveChats.alreadyOn', 'Already on {{account}}', {
                account: effect.label
              })}
        </span>
      )
    case 'follows-coordinator':
      return (
        <span className="max-w-44 shrink-0 truncate text-[11px] text-muted-foreground">
          {t('overhedge.moveChats.followsCoordinator', 'Follows coordinator → {{account}}', {
            account: effect.to
          })}
        </span>
      )
    case 'moved':
      return (
        <span
          className="max-w-44 shrink-0 truncate text-[11px] text-muted-foreground"
          title={effect.detail}
        >
          {t('overhedge.moveChats.moved', 'Moved to {{account}}', { account: effect.to })}
        </span>
      )
    case 'failed':
      return (
        <span className="flex shrink-0 items-center gap-1">
          <span className="max-w-40 truncate text-[11px] text-destructive" title={effect.detail}>
            {t('overhedge.moveChats.failed', 'Not moved: {{reason}}', { reason: effect.detail })}
          </span>
          {effect.manualCommand ? <CopyCommand command={effect.manualCommand} t={t} /> : null}
        </span>
      )
    case 'change':
      return (
        <span className="flex shrink-0 items-center gap-1.5 text-[11px] text-muted-foreground">
          <span className="max-w-24 truncate" title={effect.from}>
            {effect.from}
          </span>
          <ArrowRight className="size-3 shrink-0" aria-hidden="true" />
          <span className="max-w-24 truncate font-medium text-foreground/90" title={effect.to}>
            {effect.to}
          </span>
          <Badge variant="referenceLabel" title={effect.detail}>
            {effect.when === 'next-message'
              ? t('overhedge.moveChats.atNextMessage', 'at next message')
              : effect.when === 'restart-when-idle'
                ? t('overhedge.moveChats.restartWhenIdle', 'restart when idle')
                : t('overhedge.moveChats.restartByHand', 'restart by hand')}
          </Badge>
          {effect.manualCommand ? <CopyCommand command={effect.manualCommand} t={t} /> : null}
        </span>
      )
  }
}

function CopyCommand({ command, t }: { command: string; t: Translate }): React.JSX.Element {
  const label = t('overhedge.moveChats.copyCommand', 'Copy the command that resumes it')
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          className="inline-flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          onClick={(event) => {
            event.preventDefault()
            event.stopPropagation()
            void Promise.resolve(window.api.ui.writeClipboardText(command)).then(
              () => toast.success(t('overhedge.moveChats.copied', 'Command copied')),
              () => undefined
            )
          }}
        >
          <Copy className="size-3" aria-hidden="true" />
        </button>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={4}>
        <span className="block max-w-80 font-mono text-[11px]">{command}</span>
      </TooltipContent>
    </Tooltip>
  )
}
