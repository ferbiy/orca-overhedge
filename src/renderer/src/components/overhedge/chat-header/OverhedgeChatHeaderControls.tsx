// Overhedge: the chat pane header's slot for fork controls (one line in NativeChatPaneHeader.tsx).
// Each control hides itself where it does not apply; keep this file a plain list so fork features
// merge as one-line additions. See OVERHEDGE.md, "Send to chat".
import type { NativeChatTabSession } from '../../tab-bar/session-actions/tab-session-history-switch'
import { SendToChatHeaderButton } from '../send-to-chat/SendToChatHeaderButton'

export function OverhedgeChatHeaderControls({
  nativeChat,
  focused
}: {
  tabId: string
  worktreeId: string
  nativeChat: NativeChatTabSession
  /** Controls that act rather than show state render in the focused pane only, like Hand off. */
  focused: boolean
}): React.JSX.Element | null {
  return <>{focused ? <SendToChatHeaderButton sessionId={nativeChat.sessionId} /> : null}</>
}
