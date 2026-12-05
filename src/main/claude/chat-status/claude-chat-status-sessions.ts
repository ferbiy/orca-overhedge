// Overhedge: the live Claude process of each Claude chat, as `/status` reads it. Published next to
// Remote Control's observer (claude-structured-start-ending.ts) and dropped when that process exits.
// Only the facts below are read; nothing here talks to Claude.

export type ClaudeChatStatusSession = {
  providerSessionId: string
  connection: { exited?: Promise<unknown> }
  initialization: {
    /** Resolves to the `initialize` reply (`initialization`) and the first `system/init` (`init`). */
    facts?: Promise<{ init: { message: Record<string, unknown> } | null; initialization: unknown }>
    claudeConfigDir: string
    cwd: string
  }
}

const sessions = new Map<string, ClaudeChatStatusSession>()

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
}

export function liveClaudeChatStatusSession(
  sessionId: string
): ClaudeChatStatusSession | undefined {
  return sessions.get(sessionId)
}

export function forgetClaudeChatStatusSessionsForTests(): void {
  sessions.clear()
}
