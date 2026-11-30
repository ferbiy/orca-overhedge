// Overhedge: the structured `plan` rows of a Claude chat migration (dry run or result). The text
// `lines` of the CLI and the slash commands are built elsewhere and stay as they were.
import type {
  ClaudeMigrationPlanAccount,
  ClaudeMigrationPlanRow
} from '../../../shared/claude-accounts/claude-chat-migration-plan'
import type { ClaudeMigrationStep } from './claude-chat-account-migration'

/** The `to` label of an unpin: the chat follows the host's selected account again. */
export const FOLLOW_HOST_DEFAULT_LABEL = 'Follow host default'
/** The `from` label of an unpinned terminal, whose launch account Orca does not record. */
export const UNKNOWN_ACCOUNT_LABEL = 'Not known'

/** What the host knows about a chat beyond its pin: where it is and what it is called. */
export type ClaudeChatFacts = {
  workspaceId?: string
  workspaceName?: string
  /** The name its user gave it; absent when nobody named it. */
  userName?: string
  /** Orca's own title for it. */
  orcaTitle?: string
}

export type ClaudeChatDirectory = {
  facts: (chatId: string) => ClaudeChatFacts | undefined
  /** Claude chats and terminals (`terminal:<pane>`) in these workspaces. */
  inWorkspaces: (workspaceIds: readonly string[]) => string[]
}

export type ClaudeCurrentAccount = {
  accountId: string | null
  source: NonNullable<ClaudeMigrationPlanAccount['source']>
}

export type ClaudeMigrationPlanInput = {
  steps: readonly ClaudeMigrationStep[]
  unknown: readonly ClaudeMigrationStep[]
  /** Null: unpin (Follow host default). */
  target: { id: string; label: string } | null
  dryRun: boolean
  /** Terminal panes are restarted in place by this request (`--restart` on a host that can). */
  restartTerminals: boolean
  isKnown: (chatId: string) => boolean
  isTerminal: (chatId: string) => boolean
  current: (chatId: string) => ClaudeCurrentAccount
  labelOf: (accountId: string | null) => string
  /** Claude chats on this host the chat dispatched as a coordinator. */
  workersOf: (chatId: string) => readonly string[]
  coordinatorOf: (chatId: string) => string | null
  facts?: (chatId: string) => ClaudeChatFacts | undefined
  manualCommandOf?: (chatId: string) => string | undefined
}

function unchanged(current: ClaudeCurrentAccount, targetId: string | null): boolean {
  // A pin to the same account, or an unpin of a chat with no pin of its own, changes nothing.
  return targetId === null
    ? current.source !== 'pin'
    : current.source === 'pin' && current.accountId === targetId
}

function rowFor(
  input: ClaudeMigrationPlanInput,
  step: ClaudeMigrationStep,
  included: boolean
): ClaudeMigrationPlanRow {
  const id = step.orcaSessionId
  const kind = input.isTerminal(id) ? 'terminal' : 'chat'
  const current = input.current(id)
  const targetId = input.target?.id ?? null
  const same = unchanged(current, targetId)
  const facts = input.facts?.(id)
  const coordinatorId = step.coordinatorId ?? input.coordinatorOf(id) ?? undefined
  const manualCommand = kind === 'terminal' && !same ? input.manualCommandOf?.(id) : undefined
  return {
    chatId: id,
    ...(facts?.userName ? { title: facts.userName } : {}),
    ...(facts?.orcaTitle ? { orcaTitle: facts.orcaTitle } : {}),
    role: step.role,
    kind,
    ...(coordinatorId ? { coordinatorId } : {}),
    ...(facts?.workspaceId ? { workspaceId: facts.workspaceId } : {}),
    ...(facts?.workspaceName ? { workspaceName: facts.workspaceName } : {}),
    from: {
      ...current,
      label:
        current.source === 'unknown' ? UNKNOWN_ACCOUNT_LABEL : input.labelOf(current.accountId)
    },
    to: { accountId: targetId, label: input.target?.label ?? FOLLOW_HOST_DEFAULT_LABEL },
    restart: same ? 'none' : kind === 'chat' || input.restartTerminals ? 'auto' : 'manual',
    included,
    status: same ? 'unchanged' : input.dryRun || !included ? 'ready' : 'moved',
    ...(current.source === 'coordinator' && step.role === 'worker'
      ? { followsCoordinator: true as const }
      : {}),
    ...(manualCommand ? { manualCommand } : {})
  }
}

/** One row per selected chat, in the order they move (workers first), then each selected
 *  coordinator's other workers (not selected, listed so a client can offer them), then the ids
 *  that are no Claude chat here. */
export function buildClaudeMigrationPlan(input: ClaudeMigrationPlanInput): ClaudeMigrationPlanRow[] {
  const selected = new Set(input.steps.map((step) => step.orcaSessionId))
  const rows: ClaudeMigrationPlanRow[] = []
  const related: ClaudeMigrationPlanRow[] = []
  const listed = new Set(selected)
  for (const step of input.steps) {
    const workers =
      step.role === 'worker'
        ? []
        : input.workersOf(step.orcaSessionId).filter((id) => id !== step.orcaSessionId)
    // A chat selected by id (or by workspace) still shows what it is in the crew.
    const role =
      step.role !== 'chat'
        ? step.role
        : workers.length > 0
          ? 'coordinator'
          : input.coordinatorOf(step.orcaSessionId)
            ? 'worker'
            : 'chat'
    rows.push(rowFor(input, { ...step, role }, true))
    for (const worker of workers) {
      if (listed.has(worker) || !input.isKnown(worker)) {
        continue
      }
      listed.add(worker)
      related.push(
        rowFor(
          input,
          { orcaSessionId: worker, role: 'worker', coordinatorId: step.orcaSessionId },
          false
        )
      )
    }
  }
  const skipped = input.unknown.map(
    (step): ClaudeMigrationPlanRow => ({
      chatId: step.orcaSessionId,
      role: step.role,
      kind: input.isTerminal(step.orcaSessionId) ? 'terminal' : 'chat',
      from: { accountId: null, label: '', source: 'unknown' },
      to: {
        accountId: input.target?.id ?? null,
        label: input.target?.label ?? FOLLOW_HOST_DEFAULT_LABEL
      },
      restart: 'none',
      included: true,
      status: 'skipped',
      detail: 'not a Claude chat on this host'
    })
  )
  return [...rows, ...related, ...skipped]
}

/** Revises the row of one chat in place (a terminal restart's outcome); unknown ids are ignored. */
export function reviseClaudeMigrationRow(
  plan: ClaudeMigrationPlanRow[] | undefined,
  chatId: string,
  patch: Partial<ClaudeMigrationPlanRow>
): void {
  const index = plan?.findIndex((row) => row.chatId === chatId && row.included) ?? -1
  if (plan && index >= 0) {
    plan[index] = { ...plan[index], ...patch }
  }
}
