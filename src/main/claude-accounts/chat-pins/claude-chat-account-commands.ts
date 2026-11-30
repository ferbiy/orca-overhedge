// Overhedge: server-side `/orca-account` and `/orca-migrate` chat commands and `orca account migrate`.
// Everything here is reached only when a user types those commands or runs that CLI verb.
import type { ClaudeManagedAccount } from '../../../shared/agent-accounts/managed-account-types'
import {
  canonicalClaudeChatId,
  claudeAccountLabel,
  installClaudeChatCoordinatorLookup,
  installClaudeChatLineage,
  terminalChatPinKey,
  type ClaudeChatLineage
} from './claude-chat-account-pins'
import { claudeAccountPreparation } from './claude-chat-account-preparation'
import { claudeChatAccountPinsFor } from './claude-chat-account-pin-store'
import { claudeChatLineage } from './claude-chat-account-lineage'
import {
  applyClaudeChatMigration,
  describeClaudeMigrationPlan,
  planClaudeChatMigration,
  resolveClaudeMigrationTarget
} from './claude-chat-account-migration'
import { buildClaudeMigrationPlan } from './claude-chat-account-plan'
import type {
  ClaudeMigrationAccountChoice,
  ClaudeMigrationPlanRow
} from '../../../shared/claude-accounts/claude-chat-migration-plan'
import {
  acquiredManagedAccountId,
  claudeChatAccount,
  currentOf,
  terminalPaneAccount,
  type ClaudeChatAccountDeps,
  type ClaudeChatRecordLike,
  type ClaudeTerminalChat
} from './claude-chat-account-current'
import {
  claudeTerminalResumeLine,
  NO_MANAGED_ACCOUNTS,
  terminalMigrationInstruction
} from './claude-chat-account-text'
import {
  coordinatorCandidatesOfWorker,
  coordinatorOfWorker,
  orchestrationDbOf,
  TERMINAL_PREFIX,
  workersOfCoordinator
} from './claude-chat-account-orchestration'

export {
  claudeChatAccount,
  type ClaudeChatAccountDeps,
  type ClaudeChatRecordLike,
  type ClaudeTerminalChat
} from './claude-chat-account-current'
export {
  claudeTerminalResumeLine,
  describeChatAccount,
  NO_MANAGED_ACCOUNTS,
  terminalMigrationInstruction
} from './claude-chat-account-text'
export {
  coordinatorCandidatesOfWorker,
  coordinatorOfWorker,
  orchestrationDbOf,
  workersOfCoordinator,
  type OrchestrationDbLike
} from './claude-chat-account-orchestration'

/** Wires pin inheritance (worker to coordinator) and /clear lineage into the pin lookups. */
export function installClaudeChatWorkerInheritance(
  db: () => unknown,
  lineage?: ClaudeChatLineage
): void {
  installClaudeChatLineage(lineage)
  installClaudeChatCoordinatorLookup((worker) =>
    coordinatorCandidatesOfWorker(orchestrationDbOf(db()), worker)
  )
}

/** The runtime's one call: workers inherit their coordinator's pin, and pins follow /clear. Only
 *  sets lookups (the db is read on use); returns the uninstall. */
export function installClaudeChatPinWiring(db: () => unknown): () => void {
  installClaudeChatWorkerInheritance(db, claudeChatLineage)
  return () => installClaudeChatWorkerInheritance(() => null)
}




function claudeChatsOnAccount(deps: ClaudeChatAccountDeps, accountId: string): string[] {
  const panes = (deps.terminals?.() ?? [])
    .filter((pane) => terminalPaneAccount(deps, pane.paneKey) === accountId)
    .map((pane) => terminalChatPinKey(pane.paneKey))
  return [...chatUiChatsOnAccount(deps, accountId), ...panes]
}

function chatUiChatsOnAccount(deps: ClaudeChatAccountDeps, accountId: string): string[] {
  return deps
    .records()
    .filter((record) => record.provider === 'claude')
    .filter((record) => {
      const current = claudeChatAccount(deps, record)
      return current.source === 'global'
        ? (acquiredManagedAccountId(record) ?? current.accountId) === accountId
        : current.accountId === accountId
    })
    .map((record) => canonicalClaudeChatId(record.sessionId))
}

export type ClaudeChatMigrationRequest = {
  /** The target account; absent with `unpin`. */
  to?: string
  /** Remove the chats' pins so they follow the global selection again. */
  unpin?: boolean
  chatIds?: string[]
  withWorkersOf?: string[]
  allOn?: string
  /** Every Claude chat and terminal in these workspaces (worktree ids), as if named by id. */
  inWorkspaces?: string[]
  dryRun?: boolean
}

function chatIdFor(id: string): string {
  return id.startsWith('terminal:') ? id : canonicalClaudeChatId(id)
}

export type ClaudeChatMigrationResult = {
  ok: boolean
  lines: string[]
  moved: string[]
  /** Terminal panes among the moved chats, in plan order (workers first). */
  terminalPanes?: ClaudeTerminalChat[]
  /** The target account's config dir; null when unpinning. */
  home?: string | null
  /** One row per chat, for clients that show rows instead of `lines` (the Move dialog). */
  plan?: ClaudeMigrationPlanRow[]
  /** The host's managed Claude accounts, so a client can offer them without another call. */
  accounts?: ClaudeMigrationAccountChoice[]
}

export function runClaudeChatMigration(
  deps: ClaudeChatAccountDeps,
  request: ClaudeChatMigrationRequest,
  /** `restartTerminals`: the caller restarts terminal panes in place (plan rows say `auto`). */
  options: { terminalLines?: boolean; restartTerminals?: boolean } = {}
): ClaudeChatMigrationResult {
  const accounts = deps.router.listAccounts()
  if (accounts.length === 0) {
    return { ok: false, lines: [NO_MANAGED_ACCOUNTS], moved: [] }
  }
  if (request.unpin === true && request.to !== undefined) {
    return { ok: false, lines: ['Pass either --to <account> or --unpin, not both.'], moved: [] }
  }
  if (request.unpin !== true && !request.to) {
    return { ok: false, lines: ['Pass --to <account> or --unpin.'], moved: [] }
  }
  let target: ClaudeManagedAccount | null = null
  if (request.unpin !== true) {
    const resolved = resolveClaudeMigrationTarget(accounts, request.to ?? '')
    if (!resolved.ok) {
      return { ok: false, lines: [resolved.message], moved: [] }
    }
    target = resolved.account
  }
  let allOnAccountId: string | undefined
  if (request.allOn) {
    const source = resolveClaudeMigrationTarget(accounts, request.allOn)
    if (!source.ok) {
      return { ok: false, lines: [source.message], moved: [] }
    }
    allOnAccountId = source.account.id
  }
  const terminals = new Map(
    (deps.terminals?.() ?? []).map((pane) => [terminalChatPinKey(pane.paneKey), pane])
  )
  const records = deps.records().filter((record) => record.provider === 'claude')
  const byCanonical = new Map<string, ClaudeChatRecordLike>()
  for (const record of records) {
    byCanonical.set(canonicalClaudeChatId(record.sessionId), record)
  }
  const known = new Set([...byCanonical.keys(), ...terminals.keys()])
  const inWorkspaces =
    request.inWorkspaces && request.inWorkspaces.length > 0
      ? (deps.directory?.inWorkspaces(request.inWorkspaces) ?? [])
      : []
  const steps = planClaudeChatMigration({
    chatIds: [...(request.chatIds ?? []), ...inWorkspaces].map(chatIdFor),
    withWorkersOf: request.withWorkersOf?.map(chatIdFor),
    allOnAccountId,
    // A worker row names both an Orca session id and a pane; keep the identity this host runs.
    workersOf: (coordinator) =>
      workersOfCoordinator(deps.orchestrationDb(), coordinator).filter(
        (id) => !id.startsWith(TERMINAL_PREFIX) || terminals.has(id)
      ),
    chatsOnAccount: (accountId) => claudeChatsOnAccount(deps, accountId)
  })
  const unknown = steps.filter((step) => !known.has(step.orcaSessionId))
  const movable = steps.filter((step) => known.has(step.orcaSessionId))
  const labelOf = (id: string | null): string | null => {
    const account = accounts.find((entry) => entry.id === id)
    return account ? claudeAccountLabel(account) : null
  }
  const lines = describeClaudeMigrationPlan(movable, target, {
    dryRun: request.dryRun === true,
    currentAccountOf: (id) => {
      const record = byCanonical.get(id)
      const pane = terminals.get(id)
      return record
        ? labelOf(claudeChatAccount(deps, record).accountId)
        : pane
          ? labelOf(terminalPaneAccount(deps, pane.paneKey))
          : null
    }
  })
  for (const step of unknown) {
    lines.push(`  skipped ${step.orcaSessionId}: not a Claude chat on this host`)
  }
  if (allOnAccountId) {
    for (const [id, pane] of terminals) {
      if (terminalPaneAccount(deps, pane.paneKey) === null) {
        lines.push(
          `  skipped ${id}: not pinned, so Orca cannot tell which account its running Claude uses; select it with --chat ${id}`
        )
      }
    }
  }
  const home = target ? claudeAccountPreparation(deps.router, target.id).configDir : null
  // Rows read each chat's account before the pins change.
  const plan = buildClaudeMigrationPlan({
    steps: movable,
    unknown,
    target: target ? { id: target.id, label: claudeAccountLabel(target) } : null,
    dryRun: request.dryRun === true,
    restartTerminals: options.restartTerminals === true,
    isKnown: (id) => known.has(id),
    isTerminal: (id) => terminals.has(id) || id.startsWith(TERMINAL_PREFIX),
    current: (id) => currentOf(deps, byCanonical.get(id), terminals.get(id)),
    labelOf: (id) => labelOf(id) ?? 'System default',
    workersOf: (id) => workersOfCoordinator(deps.orchestrationDb(), id),
    coordinatorOf: (id) => coordinatorOfWorker(deps.orchestrationDb(), id),
    facts: deps.directory?.facts,
    manualCommandOf: (id) => {
      const pane = terminals.get(id)
      return pane ? claudeTerminalResumeLine(home, pane.claudeSessionId) : undefined
    }
  })
  if (!request.dryRun) {
    const pins = claudeChatAccountPinsFor(deps.router)
    applyClaudeChatMigration(pins, movable, target?.id ?? null)
    // Safe point: drop chat-UI pins whose chat no longer exists in the store. Terminal pins are
    // kept (a closed pane can come back with a restored layout); /clear keys are canonical roots.
    const chatExists = deps.chatExists
    if (chatExists) {
      pins.prune(
        (chatId) =>
          chatId.startsWith(TERMINAL_PREFIX) || byCanonical.has(chatId) || chatExists(chatId)
      )
    }
    if (movable.some((step) => !terminals.has(step.orcaSessionId))) {
      lines.push(
        'Chat-UI chats switch at their next message, after the current turn ends (same tab, same session).'
      )
    }
  }
  const terminalPanes = movable.flatMap((step) => terminals.get(step.orcaSessionId) ?? [])
  if (options.terminalLines !== false) {
    for (const pane of terminalPanes) {
      lines.push(terminalMigrationInstruction(pane, home))
    }
  }
  return {
    ok: true,
    lines,
    moved: movable.map((step) => step.orcaSessionId),
    terminalPanes,
    home,
    plan,
    accounts: accounts.map((account) => ({
      id: account.id,
      label: claudeAccountLabel(account),
      selected: deps.router.selectedProfile()?.accountId === account.id
    }))
  }
}
