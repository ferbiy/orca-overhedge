// Overhedge: fork entries of the Cmd+J palette, spread once into quick-actions.ts. Keep each entry
// independent so fork features merge as one-line additions. See OVERHEDGE.md.
import { Send } from 'lucide-react'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import type { CmdJQuickAction } from './quick-actions'
import type { CmdJQuickActionAvailability } from './quick-action-context'
import {
  activeSendToChatSender,
  isSendToChatAvailable,
  openSendToChatFromActiveChat
} from '../overhedge/send-to-chat/send-to-chat-store'
import { getMoveChatsQuickAction } from '../overhedge/move-chats/move-chats-quick-action'
import { getMessageBookmarksQuickAction } from '../message-bookmarks/message-bookmarks-quick-action'
import { getTeamQuickAction } from '../overhedge/team/team-quick-action'
import { getServerChatMailQuickAction } from '../overhedge/server-chat-mail/server-chat-mail-quick-action'
import { SERVER_CHAT_MAIL_HIDDEN } from '../../../../shared/chat-routing/overhedge-hidden-features'

function sendToChatAvailability(): CmdJQuickActionAvailability {
  if (!isSendToChatAvailable()) {
    return { available: false, reason: 'client-action-unsupported' }
  }
  return activeSendToChatSender(useAppStore.getState())
    ? { available: true }
    : { available: false, reason: 'no-active-chat' }
}

function sendToChatQuickAction(): CmdJQuickAction {
  const title = translate('overhedge.sendToChat.menu', 'Send to chat…')
  return {
    id: 'overhedge-send-to-chat',
    kind: 'action',
    title,
    description: translate(
      'overhedge.sendToChat.quickActionDescription',
      'Send a message from this chat to another open chat'
    ),
    icon: Send,
    verbKeywords: [
      title,
      translate('overhedge.sendToChat.verbs.message', 'message chat'),
      translate('overhedge.sendToChat.verbs.send', 'send to agent')
    ],
    isAvailable: sendToChatAvailability,
    run: async () => {
      const availability = sendToChatAvailability()
      if (!availability.available) {
        return { status: 'unavailable', reason: availability.reason }
      }
      openSendToChatFromActiveChat()
      return { status: 'ok' }
    }
  }
}

export function overhedgeQuickActions(): CmdJQuickAction[] {
  return [
    sendToChatQuickAction(),
    getMoveChatsQuickAction(),
    getTeamQuickAction(),
    getMessageBookmarksQuickAction(),
    // Listed unless hidden (overhedge-hidden-features.ts).
    ...(SERVER_CHAT_MAIL_HIDDEN ? [] : [getServerChatMailQuickAction()])
  ]
}
