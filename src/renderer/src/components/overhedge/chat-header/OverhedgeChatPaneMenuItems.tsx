// Overhedge: the chat `⋯` pane menu's slot for fork entries (one line in
// NativeChatStructuredPaneMenuItems.tsx). Each entry hides itself where it does not apply.
// See OVERHEDGE.md, "Remote Control button" and "Send to chat".
import { OverhedgeRemoteControlMenuItem } from '../remote-control/OverhedgeRemoteControlMenuItem'
import { SendToChatPaneMenuItem } from '../send-to-chat/SendToChatMenuItem'

export function OverhedgeChatPaneMenuItems({
  sessionId
}: {
  sessionId: string
}): React.JSX.Element {
  // A list, so each fork entry merges as one line.
  return (
    <>
      <OverhedgeRemoteControlMenuItem sessionId={sessionId} />
      <SendToChatPaneMenuItem sessionId={sessionId} />
    </>
  )
}
