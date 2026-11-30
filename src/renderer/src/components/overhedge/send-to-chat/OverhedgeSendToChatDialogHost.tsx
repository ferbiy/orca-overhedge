// Overhedge: mounts the "Send to chat…" dialog once for the app. See OVERHEDGE.md, "Send to chat".
import { OverhedgeSendToChatDialog } from './OverhedgeSendToChatDialog'
import { useSendToChatOpen } from './send-to-chat-store'

export function OverhedgeSendToChatDialogHost(): React.JSX.Element | null {
  const open = useSendToChatOpen()
  // Keyed by what opened it, so each opening starts on its own recipient.
  return open ? (
    <OverhedgeSendToChatDialog
      key={`${open.sender?.sessionId ?? ''}:${open.preselectAddress ?? ''}`}
      open={open}
    />
  ) : null
}
