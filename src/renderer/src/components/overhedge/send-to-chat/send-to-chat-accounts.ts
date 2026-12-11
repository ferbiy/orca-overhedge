// Overhedge: the Claude account each "Send to chat…" row runs under, as its host reports it through
// `accounts.claudeChatAccounts` (the read behind the chat header's Account pill). Pure, so the rules
// are tested without React. See OVERHEDGE.md, "Send to chat".
import type { OpenChatRow } from '../../../../../shared/chat-mentions/open-chat-contracts'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { ClaudeChatAccountsChat } from '../../../../../shared/claude-accounts/claude-chat-accounts-view'
import type { OpenChatSourceListing } from '../../native-chat/open-chat-mentions/open-chat-mention-rows'
import {
  claudeChatAccountShortLabel,
  type ClaudeChatAccountOption
} from '../chat-account/claude-chat-account-view-model'

/** Shown for a Claude chat whose account its host can't tell (a terminal Claude, a chat it did
 *  not report). */
export const SEND_TO_CHAT_UNKNOWN_ACCOUNT = '—'

/** One host's answer. Absent from the map while loading, after a failed read, or on a host whose
 *  Orca predates the read (`method_not_found`): the account segment is then left out. */
export type SendToChatHostAccounts = {
  accounts: readonly ClaudeChatAccountOption[]
  chats: readonly ClaudeChatAccountsChat[]
}

export type SendToChatAccounts = ReadonlyMap<string, SendToChatHostAccounts>

/** The runtime that answers for a listing's chats; null for a host that can't be asked. */
export function sendToChatListingTarget(
  listing: OpenChatSourceListing
): RuntimeClientTarget | null {
  if (listing.unreachable || listing.legacy) {
    return null
  }
  if (listing.hostId === 'local') {
    return { kind: 'local' }
  }
  const environmentId =
    listing.environmentId ??
    (listing.hostId.startsWith('runtime:') ? listing.hostId.slice('runtime:'.length) : '')
  return environmentId ? { kind: 'environment', environmentId } : null
}

function isClaude(row: Pick<OpenChatRow, 'agent'>): boolean {
  return row.agent === 'claude'
}

/** The chat ids to ask a listing's host about: its Claude chats' structured sessions. */
export function sendToChatAccountChatIds(listing: OpenChatSourceListing): string[] {
  const ids = new Set<string>()
  for (const chat of listing.chats) {
    if (isClaude(chat) && chat.chatSessionId) {
      ids.add(chat.chatSessionId)
    }
  }
  return [...ids]
}

/** The row's account segment: the pill's short name, `—` when its host can't tell, undefined (no
 *  segment) for a non-Claude chat, a host not read (yet), or a host with no managed accounts. */
export function sendToChatAccountLabel(
  host: SendToChatHostAccounts | undefined,
  chat: Pick<OpenChatRow, 'agent' | 'chatSessionId'>
): string | undefined {
  if (!host || !isClaude(chat) || host.accounts.length === 0) {
    return undefined
  }
  const entry = chat.chatSessionId
    ? host.chats.find((candidate) => candidate.chatId === chat.chatSessionId)
    : undefined
  return entry
    ? claudeChatAccountShortLabel(host.accounts, entry.accountId)
    : SEND_TO_CHAT_UNKNOWN_ACCOUNT
}
