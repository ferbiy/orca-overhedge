// Overhedge: the chat header's "Send to chat…" button. See OVERHEDGE.md, "Send to chat".
import { Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'
import { openSendToChat, sendToChatSenderFor, useSendToChatAvailable } from './send-to-chat-store'

export function SendToChatHeaderButton({
  sessionId
}: {
  sessionId: string
}): React.JSX.Element | null {
  const t = useTranslate()
  if (!useSendToChatAvailable()) {
    return null
  }
  const label = t('overhedge.sendToChat.menu', 'Send to chat…')
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="pane-title"
          size="icon-xs"
          aria-label={label}
          onClick={(event) => {
            event.stopPropagation()
            openSendToChat({
              sender: sendToChatSenderFor(useAppStore.getState(), sessionId)
            })
          }}
        >
          <Send className="size-3" />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={4}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}
