// Overhedge: what the "Send to chat…" dialog lists and why a row can't be picked. Pure, so the
// rules are tested without React. See OVERHEDGE.md, "Send to chat".
import type { OpenChatSourceListing } from '../../native-chat/open-chat-mentions/open-chat-mention-rows'
import { openChatKindLabel } from '../../../../../shared/chat-routing/chat-directory-contracts'
import {
  formatOrcaSessionAddress,
  isOrcaSessionId
} from '../../../../../shared/agent-session/identity/orca-session-address'
import {
  SEND_TO_CHAT_KINDS,
  SEND_TO_CHAT_MESSAGE_MAX,
  describeSendToChatTextProblem,
  isSendToChatRecipient,
  sendToChatTextProblem,
  type SendToChatKind
} from '../../../../../shared/chat-mentions/send-to-chat-contract'

import { translate } from '@/i18n/i18n'
import { sendToChatAccountLabel, type SendToChatAccounts } from './send-to-chat-accounts'

const SEPARATOR = ' · '

/** The chat the person sends from. `environmentId`: null for this computer, a paired server's id,
 *  undefined when its host could not be resolved. Absent when no chat is active. */
export type SendToChatSender = {
  sessionId: string
  environmentId: string | null | undefined
}

/** Why nothing can be sent from where the dialog was opened; null when it can. */
export type SendToChatSenderProblem = 'no-chat' | 'remote-chat' | 'unknown-host' | null

export function sendToChatSenderProblem(sender: SendToChatSender | null): SendToChatSenderProblem {
  if (!sender) {
    return 'no-chat'
  }
  if (sender.environmentId === undefined) {
    return 'unknown-host'
  }
  return sender.environmentId === null ? null : 'remote-chat'
}

export function describeSendToChatSenderProblem(
  problem: Exclude<SendToChatSenderProblem, null>
): string {
  switch (problem) {
    case 'no-chat':
      return translate(
        'overhedge.sendToChat.noChat',
        'Open a chat first: the message goes from that chat, so the recipient can reply to it.'
      )
    case 'remote-chat':
      return translate(
        'overhedge.sendToChat.remoteChat',
        'This chat runs on a paired server. Send to chat works from a chat on this computer; a server chat reaches chats here with orca chat send once you allow its server (Cmd+J, Let chats on paired servers message chats here).'
      )
    case 'unknown-host':
      return translate(
        'overhedge.sendToChat.unknownHost',
        "Orca couldn't tell which computer runs this chat. Reopen it and try again."
      )
  }
}

export type SendToChatRow = {
  /** Stable across reads: host and address. */
  key: string
  /** The name the user gave the chat, else its Orca title, else its workspace. Never invented. */
  name: string
  named: boolean
  /** `workspace · host · agent · account` under the name; the account only for a Claude chat
   *  whose host reported accounts. */
  secondary: string
  /** The Claude account segment, when shown (`—` when its host can't tell). */
  account?: string
  state: string
  agent: string | null
  address: string
  hostId: string
  hostLabel: string
  /** `orchestration send --on` value for a chat on a paired server. */
  on?: string
  /** Set when the row is listed but can't be picked. */
  disabledReason?: string
}

export type SendToChatGroup = { hostId: string; hostLabel: string; rows: SendToChatRow[] }

function isSender(
  sender: SendToChatSender | null,
  row: { address: string; chatSessionId?: string }
) {
  if (!sender) {
    return false
  }
  return (
    row.chatSessionId === sender.sessionId ||
    (isOrcaSessionId(sender.sessionId) &&
      row.address === formatOrcaSessionAddress(sender.sessionId))
  )
}

function rowDisabledReason(listing: OpenChatSourceListing, address: string): string | undefined {
  if (!isSendToChatRecipient(address)) {
    return translate('overhedge.sendToChat.noAddress', 'This chat has no address mail can reach.')
  }
  if (!listing.sameHost && !listing.selector) {
    return translate('overhedge.sendToChat.noRoute', 'No route from this computer to {{host}}.', {
      host: listing.hostLabel
    })
  }
  return undefined
}

/** Every open chat, grouped by host (this computer first), without the sending chat. `accounts`:
 *  each host's Claude accounts by `hostId`, as far as they are read. */
export function sendToChatGroups(
  listings: readonly OpenChatSourceListing[],
  sender: SendToChatSender | null,
  accounts: SendToChatAccounts = new Map()
): SendToChatGroup[] {
  const groups: SendToChatGroup[] = []
  const ordered = [...listings].sort((a, b) => Number(b.sameHost) - Number(a.sameHost))
  for (const listing of ordered) {
    const rows: SendToChatRow[] = []
    for (const chat of listing.chats) {
      if (isSender(sender, chat)) {
        continue
      }
      const userName = chat.userName?.trim()
      const name = userName || chat.title?.trim() || chat.workspace
      const disabledReason = rowDisabledReason(listing, chat.address)
      const account = sendToChatAccountLabel(accounts.get(listing.hostId), chat)
      rows.push({
        key: `${listing.hostId}:${chat.address}`,
        name,
        named: Boolean(userName),
        secondary: [
          chat.workspace,
          listing.hostLabel,
          openChatKindLabel(chat.kind, chat.agent),
          account
        ]
          .filter(Boolean)
          .join(SEPARATOR),
        ...(account ? { account } : {}),
        state: chat.state,
        agent: chat.agent,
        address: chat.address,
        hostId: listing.hostId,
        hostLabel: listing.hostLabel,
        ...(!listing.sameHost && listing.selector ? { on: listing.selector } : {}),
        ...(disabledReason ? { disabledReason } : {})
      })
    }
    // Named chats first, then by name, so the user's own names lead.
    rows.sort((a, b) => Number(b.named) - Number(a.named) || a.name.localeCompare(b.name))
    if (rows.length > 0) {
      groups.push({ hostId: listing.hostId, hostLabel: listing.hostLabel, rows })
    }
  }
  return groups
}

/** The sending chat's name as the mail's first line quotes it: the user's name, else its title. */
export function sendToChatSenderLabel(
  listings: readonly OpenChatSourceListing[],
  sender: SendToChatSender | null
): string {
  for (const listing of listings) {
    if (!listing.sameHost) {
      continue
    }
    const own = listing.chats.find((chat) => isSender(sender, chat))
    if (own) {
      return own.userName?.trim() || own.title?.trim() || own.workspace
    }
  }
  return ''
}

/** Fuzzy score of `query` in `text`: letters in order; lower is better, -1 when absent. */
function fuzzyScore(text: string, query: string): number {
  const hay = text.toLocaleLowerCase()
  const at = hay.indexOf(query)
  if (at === 0) {
    return 0
  }
  if (at > 0) {
    return 1 + at / 1000
  }
  let from = 0
  let gaps = 0
  for (const char of query) {
    const found = hay.indexOf(char, from)
    if (found === -1) {
      return -1
    }
    gaps += found - from
    from = found + 1
  }
  return 2 + gaps / 1000
}

/** The groups' rows that match `query` by name first, then by workspace, host or agent. Groups
 *  keep their order; rows inside sort by how well they match. */
export function filterSendToChatGroups(
  groups: readonly SendToChatGroup[],
  query: string
): SendToChatGroup[] {
  const needle = query.trim().toLocaleLowerCase()
  if (!needle) {
    return [...groups]
  }
  return groups.flatMap((group) => {
    const scored = group.rows.flatMap((row) => {
      const byName = fuzzyScore(row.name, needle)
      const bySecondary = fuzzyScore(row.secondary, needle)
      const score = byName >= 0 ? byName : bySecondary >= 0 ? 10 + bySecondary : -1
      return score >= 0 ? [{ row, score }] : []
    })
    scored.sort((a, b) => a.score - b.score)
    return scored.length > 0 ? [{ ...group, rows: scored.map((entry) => entry.row) }] : []
  })
}

/** The row whose address is `address`, preferring this computer's (a crew row's agent). */
export function findSendToChatRow(
  groups: readonly SendToChatGroup[],
  address: string | undefined
): SendToChatRow | undefined {
  if (!address) {
    return undefined
  }
  return groups.flatMap((group) => group.rows).find((row) => row.address === address)
}

export function sendToChatKindLabel(kind: SendToChatKind): string {
  switch (kind) {
    case 'message':
      return translate('overhedge.sendToChat.kindMessage', 'Message')
    case 'question':
      return translate('overhedge.sendToChat.kindQuestion', 'Question')
    case 'handoff':
      return translate('overhedge.sendToChat.kindHandoff', 'Handoff')
  }
}

/** The kinds in the order the selector shows them. */
export const SEND_TO_CHAT_KIND_OPTIONS: readonly SendToChatKind[] = SEND_TO_CHAT_KINDS

/** `12 / 4000`, and whether Send may be pressed with a reason when not. */
export function sendToChatComposeState(args: {
  message: string
  recipient: SendToChatRow | undefined
  senderProblem: SendToChatSenderProblem
  sending: boolean
}): { counter: string; overLimit: boolean; canSend: boolean; reason?: string } {
  const length = args.message.length
  const counter = `${length} / ${SEND_TO_CHAT_MESSAGE_MAX}`
  const overLimit = length > SEND_TO_CHAT_MESSAGE_MAX
  const reason = args.senderProblem
    ? describeSendToChatSenderProblem(args.senderProblem)
    : !args.recipient
      ? translate('overhedge.sendToChat.pick', 'Pick a chat to send to.')
      : args.recipient.disabledReason
        ? args.recipient.disabledReason
        : (() => {
            const problem = sendToChatTextProblem(args.message)
            return problem ? describeSendToChatTextProblem(problem) : undefined
          })()
  return {
    counter,
    overLimit,
    canSend: !args.sending && reason === undefined,
    ...(reason ? { reason } : {})
  }
}
