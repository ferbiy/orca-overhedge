// Overhedge: Cmd+J "Let chats on paired servers message chats here…". See OVERHEDGE.md,
// "Server → Mac chat delivery".
import { MessagesSquare } from 'lucide-react'
import { translate } from '@/i18n/i18n'
import type { CmdJQuickAction } from '../../cmd-j/quick-actions'
import { openServerChatMailDialog } from './server-chat-mail-client'

export function getServerChatMailQuickAction(): CmdJQuickAction {
  return {
    id: 'overhedge-server-chat-mail',
    kind: 'action',
    title: translate(
      'overhedge.serverChatMail.menu',
      'Let chats on paired servers message chats here…'
    ),
    description: translate(
      'overhedge.serverChatMail.quickActionDescription',
      "Choose which paired servers' chats may send messages to the chats on this computer"
    ),
    icon: MessagesSquare,
    verbKeywords: [
      translate('overhedge.serverChatMail.verbs.serverChats', 'server chats'),
      translate('overhedge.serverChatMail.verbs.allowMessages', 'allow messages'),
      translate('overhedge.serverChatMail.verbs.pairedServer', 'paired server')
    ],
    isAvailable: () => ({ available: true }),
    run: async () => {
      openServerChatMailDialog()
      return { status: 'ok' }
    }
  }
}
