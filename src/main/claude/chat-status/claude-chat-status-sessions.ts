// Overhedge: the live Claude process of each Claude chat, as `/status` reads it. Published next to
// Remote Control's observer (claude-structured-start-ending.ts) and dropped when that process exits.
// Only the facts below are read; the one thing said to Claude is the chat's /add-dir folders.
import { canonicalClaudeChatId } from '../../claude-accounts/chat-pins/claude-chat-account-pins'
import { claudeChatFolderStore } from './claude-chat-folder-store'

export type ClaudeChatStatusSession = {
  providerSessionId: string
  connection: {
    exited?: Promise<unknown>
    applyFlagSettings?: (
      settings: { permissions: { additionalDirectories: string[] } },
      options?: { timeoutMs?: number }
    ) => Promise<void>
  }
  initialization: {
    /** Resolves to the `initialize` reply (`initialization`) and the first `system/init` (`init`). */
    facts?: Promise<{ init: { message: Record<string, unknown> } | null; initialization: unknown }>
    claudeConfigDir: string
    cwd: string
  }
}

const sessions = new Map<string, ClaudeChatStatusSession>()
const REAPPLY_TIMEOUT_MS = 10_000

export function observeClaudeChatStatusSession(
  sessionId: string,
  session: ClaudeChatStatusSession
): void {
  sessions.set(sessionId, session)
  const forget = (): void => {
    if (sessions.get(sessionId) === session) {
      sessions.delete(sessionId)
    }
  }
  void session.connection.exited?.then(forget, forget)
  reapplyChatFolders(sessionId, session)
}

/** A (re)started Claude gets the folders `/add-dir` gave its chat. Best effort: on failure the
 *  chat's /add-dir panel still lists them and adding one again applies the whole list. */
function reapplyChatFolders(sessionId: string, session: ClaudeChatStatusSession): void {
  const { connection } = session
  if (!connection.applyFlagSettings) {
    return
  }
  void claudeChatFolderStore()
    .get(canonicalClaudeChatId(sessionId))
    .then((folders) =>
      folders.length > 0
        ? connection.applyFlagSettings?.(
            { permissions: { additionalDirectories: folders } },
            { timeoutMs: REAPPLY_TIMEOUT_MS }
          )
        : undefined
    )
    // No readable folder record (or none yet), or Claude refused: nothing more to do here.
    .catch(() => undefined)
}

export function liveClaudeChatStatusSession(
  sessionId: string
): ClaudeChatStatusSession | undefined {
  return sessions.get(sessionId)
}

export function forgetClaudeChatStatusSessionsForTests(): void {
  sessions.clear()
}
