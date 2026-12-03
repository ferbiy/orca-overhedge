// Overhedge: "Send to chat…" in a chat's `⋯` menu. See OVERHEDGE.md, "Send to chat".
import { Send } from 'lucide-react'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'
import {
  openSendToChat,
  sendToChatSenderFor,
  useSendToChatAvailable
} from './send-to-chat-store'

/** The chat `⋯` menu's item: sends from that chat. */
export function SendToChatPaneMenuItem({
  sessionId
}: {
  sessionId: string
}): React.JSX.Element | null {
  const t = useTranslate()
  if (!useSendToChatAvailable()) {
    return null
  }
  return (
    <DropdownMenuItem
      onSelect={() =>
        // Let Radix close the menu before the dialog takes focus.
        queueMicrotask(() =>
          openSendToChat({
            sender: sendToChatSenderFor(useAppStore.getState(), sessionId)
          })
        )
      }
    >
      <Send />
      {t('overhedge.sendToChat.menu', 'Send to chat…')}
    </DropdownMenuItem>
  )
}
