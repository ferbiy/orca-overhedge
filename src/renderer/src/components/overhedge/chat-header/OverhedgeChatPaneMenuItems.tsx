// Overhedge: the chat `⋯` pane menu's slot for fork entries (one line in
// NativeChatStructuredPaneMenuItems.tsx). Each entry hides itself where it does not apply.
// See OVERHEDGE.md, "Send to chat".
import { SendToChatPaneMenuItem } from '../send-to-chat/SendToChatMenuItem'

export function OverhedgeChatPaneMenuItems({
  sessionId
}: {
  sessionId: string
}): React.JSX.Element {
  return (
    <>
      <SendToChatPaneMenuItem sessionId={sessionId} />
    </>
  )
}
