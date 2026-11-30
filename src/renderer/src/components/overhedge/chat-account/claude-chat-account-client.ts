// Overhedge: the chat Account pill's calls to the chat's own host. See OVERHEDGE.md, "Account pill".
import { callRuntimeRpc } from '../../../runtime/rpc/calls/runtime-rpc-call'
import { RuntimeRpcCallError } from '../../../runtime/rpc/calls/runtime-rpc-result'
import { executionHostIdForStructuredTarget } from '../../../runtime/native-chat/session-ownership/structured-agent-session-owner'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type {
  ClaudeChatAccountsChat,
  ClaudeChatAccountsResult
} from '../../../../../shared/claude-accounts/claude-chat-accounts-view'
import type { claudeChatMoveRequest } from './claude-chat-account-view-model'

export const CLAUDE_CHAT_ACCOUNTS_METHOD = 'accounts.claudeChatAccounts'
const MIGRATE_METHOD = 'accounts.migrateClaudeChats'
const READ_TIMEOUT_MS = 15_000
const MOVE_TIMEOUT_MS = 30_000

export type ClaudeChatAccountRead =
  /** The host predates the read (an older server deb): the control hides, `/orca-account` stays. */
  | { kind: 'unsupported' }
  | {
      kind: 'ready'
      accounts: ClaudeChatAccountsResult['accounts']
      chat: ClaudeChatAccountsChat | null
      /** False when this client lacks `accounts-admin`: rows show but cannot be picked. */
      canChange: boolean
    }

// Per host, for this window's life: a host that answered method_not_found is not asked again.
const unsupportedHosts = new Set<string>()

function hostKey(target: RuntimeClientTarget): string {
  return executionHostIdForStructuredTarget(target)
}

export function isMethodNotFound(error: unknown): boolean {
  return error instanceof RuntimeRpcCallError && error.code === 'method_not_found'
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object'
}

function readResults(value: unknown, chatIds: readonly string[]): ClaudeChatAccountsRead {
  if (!isObject(value) || !Array.isArray(value.accounts) || !Array.isArray(value.chats)) {
    return { kind: 'ready', accounts: [], chats: [], canChange: false }
  }
  const wanted = new Set(chatIds)
  const accounts = value.accounts.filter(
    (entry): entry is ClaudeChatAccountsResult['accounts'][number] =>
      isObject(entry) &&
      typeof entry.id === 'string' &&
      typeof entry.label === 'string' &&
      typeof entry.shortId === 'string'
  )
  const chats = value.chats.filter(
    (entry): entry is ClaudeChatAccountsChat =>
      isObject(entry) &&
      typeof entry.chatId === 'string' &&
      wanted.has(entry.chatId) &&
      typeof entry.source === 'string'
  )
  return { kind: 'ready', accounts, chats, canChange: value.canChange !== false }
}

export type ClaudeChatAccountsRead =
  | { kind: 'unsupported' }
  | {
      kind: 'ready'
      accounts: ClaudeChatAccountsResult['accounts']
      /** Only the asked chats the host knows as Claude chats. */
      chats: ClaudeChatAccountsChat[]
      canChange: boolean
    }

/** The most chat ids one `accounts.claudeChatAccounts` call takes. */
export const CLAUDE_CHAT_ACCOUNTS_MAX_IDS = 256

/** Several chats' accounts on one host (the Send to chat rows). Throws on transport failures; only
 *  method_not_found settles as unsupported. */
export async function readClaudeChatAccounts(
  target: RuntimeClientTarget,
  chatIds: readonly string[],
  options: { background?: boolean } = {}
): Promise<ClaudeChatAccountsRead> {
  const key = hostKey(target)
  if (unsupportedHosts.has(key)) {
    return { kind: 'unsupported' }
  }
  const ids = chatIds.slice(0, CLAUDE_CHAT_ACCOUNTS_MAX_IDS)
  try {
    const result = await callRuntimeRpc<unknown>(
      target,
      CLAUDE_CHAT_ACCOUNTS_METHOD,
      { chatIds: ids },
      { timeoutMs: READ_TIMEOUT_MS, background: options.background }
    )
    return readResults(result, ids)
  } catch (error) {
    if (isMethodNotFound(error)) {
      unsupportedHosts.add(key)
      return { kind: 'unsupported' }
    }
    throw error
  }
}

/** One chat's account on its host. Throws on transport failures, which the caller shows as
 *  "not known" and retries; only method_not_found settles as unsupported. */
export async function readClaudeChatAccount(
  target: RuntimeClientTarget,
  chatId: string,
  options: { background?: boolean } = {}
): Promise<ClaudeChatAccountRead> {
  const read = await readClaudeChatAccounts(target, [chatId], options)
  if (read.kind === 'unsupported') {
    return read
  }
  const { chats, ...rest } = read
  return { ...rest, chat: chats.find((entry) => entry.chatId === chatId) ?? null }
}

export type ClaudeChatMoveResult = { ok: boolean; lines: string[]; moved: string[] }

/** The same operation `/orca-account` and `/orca-migrate` run, through the chat's own host. */
export async function moveClaudeChat(
  target: RuntimeClientTarget,
  request: ReturnType<typeof claudeChatMoveRequest>
): Promise<ClaudeChatMoveResult> {
  const result = await callRuntimeRpc<unknown>(target, MIGRATE_METHOD, request, {
    timeoutMs: MOVE_TIMEOUT_MS
  })
  if (!isObject(result)) {
    return { ok: false, lines: [], moved: [] }
  }
  const strings = (value: unknown): string[] =>
    Array.isArray(value) ? value.filter((line): line is string => typeof line === 'string') : []
  return { ok: result.ok === true, lines: strings(result.lines), moved: strings(result.moved) }
}

type Listener = () => void
const listeners = new Map<string, Set<Listener>>()

function changeKey(target: RuntimeClientTarget): string {
  return hostKey(target)
}

/** Every pill and menu on this host re-reads: one move can change several chats (workers). */
export function announceClaudeChatAccountsChanged(target: RuntimeClientTarget): void {
  for (const listener of listeners.get(changeKey(target)) ?? []) {
    listener()
  }
}

export function onClaudeChatAccountsChanged(
  target: RuntimeClientTarget,
  listener: Listener
): () => void {
  const key = changeKey(target)
  const set = listeners.get(key) ?? new Set<Listener>()
  set.add(listener)
  listeners.set(key, set)
  return () => {
    set.delete(listener)
    if (set.size === 0) {
      listeners.delete(key)
    }
  }
}

/** Test seam. */
export function resetClaudeChatAccountClientForTests(): void {
  unsupportedHosts.clear()
  listeners.clear()
}
