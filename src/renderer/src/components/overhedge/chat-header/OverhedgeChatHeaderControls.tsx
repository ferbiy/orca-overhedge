// Overhedge: the chat pane header's slot for fork controls (one line in NativeChatPaneHeader.tsx).
// Each control hides itself where it does not apply; keep this file a plain list so fork features
// merge as one-line additions. See OVERHEDGE.md, "Account pill", "Remote Control button" and
// "Send to chat".
import { useMemo } from 'react'
import { useAppStoreEntry, useAppStoreFields } from '@/store/use-app-store-keys'
import { ownerInputs as TAB_OWNER_FIELDS } from '@/components/native-chat/session/status/structured-agent-session-tab-owner-cache'
import {
  structuredAgentSessionOwnerForTab,
  structuredAgentSessionTargetForHost
} from '@/runtime/native-chat/session-ownership/structured-agent-session-owner'
import type { NativeChatTabSession } from '../../tab-bar/session-actions/tab-session-history-switch'
import { OverhedgeRemoteControlButton } from '../remote-control/OverhedgeRemoteControlButton'
import { OverhedgeAccountPill } from '../chat-account/OverhedgeAccountPill'
import { SendToChatHeaderButton } from '../send-to-chat/SendToChatHeaderButton'

export function OverhedgeChatHeaderControls({
  tabId,
  worktreeId,
  nativeChat,
  focused
}: {
  tabId: string
  worktreeId: string
  nativeChat: NativeChatTabSession
  /** Controls that act rather than show state render in the focused pane only, like Hand off. */
  focused: boolean
}): React.JSX.Element | null {
  // The chat's own host, resolved like its pane: a server chat's controls call the server.
  const owner = useAppStoreFields(TAB_OWNER_FIELDS, (state) => {
    const tab = state.unifiedTabsByWorktree[worktreeId]?.find((entry) => entry.id === tabId)
    return tab ? structuredAgentSessionOwnerForTab(state, tab) : null
  })
  const title = useAppStoreEntry('unifiedTabsByWorktree', worktreeId, (tabs) => {
    const tab = tabs?.find((entry) => entry.id === tabId)
    return tab ? tab.customLabel?.trim() || tab.label : null
  })
  const target = useMemo(() => structuredAgentSessionTargetForHost(owner), [owner])
  return (
    <>
      {/* Marks the chat header for assets/overhedge.css (button size and spacing). */}
      <span hidden data-overhedge-chat-header="" />
      {target && nativeChat.agent === 'claude' ? (
        <>
          <OverhedgeAccountPill target={target} chatId={nativeChat.sessionId} />
          <OverhedgeRemoteControlButton
            target={target}
            chatId={nativeChat.sessionId}
            chatTitle={title}
          />
        </>
      ) : null}
      {focused ? <SendToChatHeaderButton sessionId={nativeChat.sessionId} /> : null}
    </>
  )
}
