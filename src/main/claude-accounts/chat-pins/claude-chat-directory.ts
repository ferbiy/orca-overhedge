// Overhedge: where each Claude chat lives and what it is called, for the Move dialog's `plan` rows
// and `inWorkspaces`. Names come only from the user (a rename); Orca's own title is kept apart.
import { canonicalClaudeChatId, terminalChatPinKey } from './claude-chat-account-pins'
import type { ClaudeChatDirectory, ClaudeChatFacts } from './claude-chat-account-plan'

export type ClaudeChatDirectoryRecord = {
  sessionId: string
  provider: string
  location: { workspaceId: string }
  conversationName?: string
  conversationNameSource?: 'user'
  updatedAt?: number
}

export type ClaudeChatDirectoryTerminal = {
  paneKey: string
  agentType?: string
  worktreeId?: string
}

export type ClaudeChatDirectoryInput = {
  records: readonly ClaudeChatDirectoryRecord[]
  terminals: readonly ClaudeChatDirectoryTerminal[]
  /** Chats with an open tab; absent when the store cannot say, and then every chat counts. */
  visibleSessionIds?: ReadonlySet<string>
  workspaceName?: (workspaceId: string) => string | undefined
}

/** Facts per chat id (a chat's /clear root, or `terminal:<pane>`), and the chats in workspaces. */
export function buildClaudeChatDirectory(input: ClaudeChatDirectoryInput): ClaudeChatDirectory {
  const facts = new Map<string, ClaudeChatFacts & { updatedAt: number; open: boolean }>()
  for (const record of input.records) {
    if (record.provider !== 'claude') {
      continue
    }
    const id = canonicalClaudeChatId(record.sessionId)
    const updatedAt = record.updatedAt ?? 0
    const previous = facts.get(id)
    // A /clear chain shares one id; its newest record carries the chat's current name.
    if (previous && previous.updatedAt > updatedAt) {
      previous.open ||= input.visibleSessionIds?.has(record.sessionId) ?? true
      continue
    }
    const name = record.conversationName?.trim()
    const workspaceId = record.location.workspaceId
    const workspaceName = input.workspaceName?.(workspaceId)
    facts.set(id, {
      workspaceId,
      ...(workspaceName ? { workspaceName } : {}),
      ...(name && record.conversationNameSource === 'user' ? { userName: name } : {}),
      ...(name && record.conversationNameSource !== 'user' ? { orcaTitle: name } : {}),
      updatedAt,
      open:
        (previous?.open ?? false) || (input.visibleSessionIds?.has(record.sessionId) ?? true)
    })
  }
  for (const pane of input.terminals) {
    if (pane.agentType !== 'claude' || !pane.worktreeId) {
      continue
    }
    const workspaceName = input.workspaceName?.(pane.worktreeId)
    facts.set(terminalChatPinKey(pane.paneKey), {
      workspaceId: pane.worktreeId,
      ...(workspaceName ? { workspaceName } : {}),
      updatedAt: 0,
      open: true
    })
  }
  return {
    facts: (chatId) => {
      const entry = facts.get(chatId)
      if (!entry) {
        return undefined
      }
      const { updatedAt: _updatedAt, open: _open, ...rest } = entry
      return rest
    },
    inWorkspaces: (workspaceIds) => {
      const wanted = new Set(workspaceIds)
      return [...facts]
        .filter(([, entry]) => entry.open && entry.workspaceId && wanted.has(entry.workspaceId))
        .map(([id]) => id)
    }
  }
}
