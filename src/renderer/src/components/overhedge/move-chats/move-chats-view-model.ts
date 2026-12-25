// Overhedge: the Move dialog's view model, kept free of React so it is tested on its own: the
// tree (workspaces, coordinators with their workers), the default ticks, the counts and what each
// row will do, from the host's structured `plan`.
import { translate } from '@/i18n/i18n'
import type {
  ClaudeMigrationPlanRow,
  MigrateClaudeChatsParams
} from '../../../../../shared/claude-accounts/claude-chat-migration-plan'

export type MoveChatsNode = {
  row: ClaudeMigrationPlanRow
  /** A coordinator's workers, nested under it ("Coordinator and workers"). */
  workers: ClaudeMigrationPlanRow[]
}

export type MoveChatsGroup = {
  /** Null for chats the host could not place in a workspace. */
  workspaceId: string | null
  workspaceName?: string
  nodes: MoveChatsNode[]
}

/** The rows the dialog lists: every Claude chat the host knows here, each once. */
export function moveChatsUniverse(
  plan: readonly ClaudeMigrationPlanRow[]
): ClaudeMigrationPlanRow[] {
  const seen = new Set<string>()
  const rows: ClaudeMigrationPlanRow[] = []
  for (const row of plan) {
    if (row.status === 'skipped' || seen.has(row.chatId)) {
      continue
    }
    seen.add(row.chatId)
    rows.push(row)
  }
  return rows
}

function coordinatorIn(
  row: ClaudeMigrationPlanRow,
  byId: ReadonlyMap<string, ClaudeMigrationPlanRow>
): ClaudeMigrationPlanRow | undefined {
  if (row.role !== 'worker' || !row.coordinatorId) {
    return undefined
  }
  const coordinator = byId.get(row.coordinatorId)
  return coordinator && coordinator.chatId !== row.chatId ? coordinator : undefined
}

/** Groups by workspace in first-seen order; a worker sits under its coordinator when the
 *  coordinator is listed (even from another workspace), else on its own. */
export function groupMoveChatRows(rows: readonly ClaudeMigrationPlanRow[]): MoveChatsGroup[] {
  const byId = new Map(rows.map((row) => [row.chatId, row]))
  const nodes = new Map<string, MoveChatsNode>()
  const groups = new Map<string | null, MoveChatsGroup>()
  const groupOf = (row: ClaudeMigrationPlanRow): MoveChatsGroup => {
    const key = row.workspaceId ?? null
    let group = groups.get(key)
    if (!group) {
      group = {
        workspaceId: key,
        ...(row.workspaceName ? { workspaceName: row.workspaceName } : {}),
        nodes: []
      }
      groups.set(key, group)
    }
    return group
  }
  const nodeOf = (row: ClaudeMigrationPlanRow): MoveChatsNode => {
    let node = nodes.get(row.chatId)
    if (!node) {
      node = { row, workers: [] }
      nodes.set(row.chatId, node)
      groupOf(row).nodes.push(node)
    }
    return node
  }
  for (const row of rows) {
    const coordinator = coordinatorIn(row, byId)
    if (coordinator) {
      nodeOf(coordinator).workers.push(row)
    } else {
      nodeOf(row)
    }
  }
  // Unplaced chats last.
  return [...groups.values()].sort(
    (left, right) => Number(left.workspaceId === null) - Number(right.workspaceId === null)
  )
}

export type MoveChatsSeed = {
  /** Tick exactly these (an opener that named chats). */
  chatIds?: readonly string[]
  /** Tick these coordinators and all their workers. */
  withWorkersOf?: readonly string[]
}

/** The ticks a dialog opens with: the named chats; else every chat and coordinator the request
 *  selected, and their workers only with "Coordinator and workers". */
export function defaultMoveChatsSelection(
  rows: readonly ClaudeMigrationPlanRow[],
  seed: MoveChatsSeed,
  crew: boolean
): Set<string> {
  const byId = new Map(rows.map((row) => [row.chatId, row]))
  const selected = new Set<string>()
  const named = seed.chatIds ?? []
  const crews = new Set(seed.withWorkersOf ?? [])
  if (named.length > 0 || crews.size > 0) {
    for (const id of named) {
      if (byId.has(id)) {
        selected.add(id)
      }
    }
    for (const row of rows) {
      if (crews.has(row.chatId) || (row.coordinatorId && crews.has(row.coordinatorId))) {
        selected.add(row.chatId)
      }
    }
    return selected
  }
  for (const row of rows) {
    if (!row.included) {
      continue
    }
    const coordinator = coordinatorIn(row, byId)
    if (!coordinator || crew) {
      selected.add(row.chatId)
    }
  }
  return selected
}

export function workersOf(
  rows: readonly ClaudeMigrationPlanRow[],
  coordinatorId: string
): string[] {
  return rows
    .filter((row) => row.role === 'worker' && row.coordinatorId === coordinatorId)
    .map((row) => row.chatId)
}

/** One tick; with "Coordinator and workers" a coordinator carries its workers along. */
export function toggleMoveChat(
  rows: readonly ClaudeMigrationPlanRow[],
  selected: ReadonlySet<string>,
  chatId: string,
  checked: boolean,
  crew: boolean
): Set<string> {
  const next = new Set(selected)
  const ids = crew ? [chatId, ...workersOf(rows, chatId)] : [chatId]
  for (const id of ids) {
    if (checked) {
      next.add(id)
    } else {
      next.delete(id)
    }
  }
  return next
}

/** Turning "Coordinator and workers" on ticks the workers of ticked coordinators; off unticks
 *  every worker whose coordinator is listed. */
export function setMoveChatsCrewMode(
  rows: readonly ClaudeMigrationPlanRow[],
  selected: ReadonlySet<string>,
  crew: boolean
): Set<string> {
  const byId = new Map(rows.map((row) => [row.chatId, row]))
  const next = new Set(selected)
  for (const row of rows) {
    const coordinator = coordinatorIn(row, byId)
    if (!coordinator) {
      continue
    }
    if (!crew) {
      next.delete(row.chatId)
    } else if (selected.has(coordinator.chatId)) {
      next.add(row.chatId)
    }
  }
  return next
}

export type MoveChatsCounts = { total: number; chats: number; terminals: number }

export function moveChatsCounts(
  rows: readonly ClaudeMigrationPlanRow[],
  selected: ReadonlySet<string>
): MoveChatsCounts {
  const chosen = rows.filter((row) => selected.has(row.chatId))
  const terminals = chosen.filter((row) => row.kind === 'terminal').length
  return { total: chosen.length, chats: chosen.length - terminals, terminals }
}

/** The footer's tally: `1 chat, 2 terminals`, `3 chats`; a zero part is left out. */
export function moveChatsCountsText(counts: MoveChatsCounts): string {
  const chats =
    counts.chats === 1
      ? translate('overhedge.moveChats.countChat', '1 chat')
      : translate('overhedge.moveChats.countChats', '{{count}} chats', { count: counts.chats })
  const terminals =
    counts.terminals === 1
      ? translate('overhedge.moveChats.countTerminal', '1 terminal')
      : translate('overhedge.moveChats.countTerminals', '{{count}} terminals', {
          count: counts.terminals
        })
  if (counts.terminals === 0) {
    return chats
  }
  return counts.chats === 0 ? terminals : `${chats}, ${terminals}`
}

export type MoveChatsDestination = { kind: 'account'; accountId: string } | { kind: 'host-default' }

/** The request for a preview (dry run over every listed chat) or the move itself (ticked ones). */
export function moveChatsParams(
  destination: MoveChatsDestination,
  chatIds: readonly string[],
  options: { dryRun: boolean; restart: boolean; timeoutSeconds?: number }
): MigrateClaudeChatsParams {
  return {
    ...(destination.kind === 'account' ? { to: destination.accountId } : { unpin: true }),
    chatIds: [...chatIds],
    dryRun: options.dryRun,
    ...(options.restart ? { restart: true, yes: true } : {}),
    ...(options.timeoutSeconds !== undefined && !options.dryRun
      ? { timeoutSeconds: options.timeoutSeconds }
      : {})
  }
}

export type MoveChatEffect =
  | { kind: 'idle' }
  | { kind: 'unchanged'; label: string; hostDefault: boolean }
  | {
      kind: 'change'
      action: 'pin' | 'unpin'
      from: string
      to: string
      /** `chat`: at its next message; `terminal`: restarted when idle; `manual`: by hand. */
      when: 'next-message' | 'restart-when-idle' | 'restart-by-hand'
      manualCommand?: string
      detail?: string
    }
  /** An unticked worker with no pin of its own follows its ticked coordinator. */
  | { kind: 'follows-coordinator'; to: string }
  | { kind: 'moved'; to: string; detail?: string }
  | { kind: 'failed'; detail: string; manualCommand?: string }

/** What one row will do (preview) or did (result), from that chat's own plan row. */
export function moveChatEffect(input: {
  row: ClaudeMigrationPlanRow
  /** The chat's row in the latest preview or result; absent before one arrives. */
  planned?: ClaudeMigrationPlanRow
  selected: boolean
  /** The worker's coordinator is ticked and the preview changes it. */
  coordinatorChanges?: { to: string }
}): MoveChatEffect {
  const planned = input.planned
  if (!planned) {
    return { kind: 'idle' }
  }
  if (planned.status === 'failed') {
    return {
      kind: 'failed',
      detail: planned.detail ?? '',
      ...(planned.manualCommand ? { manualCommand: planned.manualCommand } : {})
    }
  }
  if (planned.status === 'moved') {
    return {
      kind: 'moved',
      to: planned.to.label,
      ...(planned.detail ? { detail: planned.detail } : {})
    }
  }
  if (!input.selected) {
    return input.row.followsCoordinator && input.coordinatorChanges
      ? { kind: 'follows-coordinator', to: input.coordinatorChanges.to }
      : { kind: 'idle' }
  }
  if (planned.status === 'unchanged' || planned.restart === 'none') {
    return {
      kind: 'unchanged',
      label: planned.to.label,
      hostDefault: planned.to.accountId === null
    }
  }
  return {
    kind: 'change',
    action: planned.to.accountId === null ? 'unpin' : 'pin',
    from: planned.from.label,
    to: planned.to.label,
    when:
      planned.restart === 'manual'
        ? 'restart-by-hand'
        : planned.kind === 'terminal'
          ? 'restart-when-idle'
          : 'next-message',
    ...(planned.manualCommand ? { manualCommand: planned.manualCommand } : {}),
    ...(planned.detail ? { detail: planned.detail } : {})
  }
}

export type MoveChatsOutcome = { moved: number; unchanged: number; failed: number; manual: number }

/** The toast's numbers, from a finished move's plan (ticked rows only). */
export function moveChatsOutcome(plan: readonly ClaudeMigrationPlanRow[]): MoveChatsOutcome {
  const included = plan.filter((row) => row.included && row.status !== 'skipped')
  return {
    moved: included.filter((row) => row.status === 'moved').length,
    unchanged: included.filter((row) => row.status === 'unchanged').length,
    failed: included.filter((row) => row.status === 'failed').length,
    manual: included.filter((row) => row.status === 'moved' && row.restart === 'manual').length
  }
}

/** The row's name: the user's name for it, else Orca's title dimmed; never made up. */
export function moveChatName(row: ClaudeMigrationPlanRow): {
  text: string | null
  dimmed: boolean
} {
  if (row.title) {
    return { text: row.title, dimmed: false }
  }
  return { text: row.orcaTitle ?? null, dimmed: true }
}
