// Overhedge: the cards above a structured chat's composer, upstream's paired-server asks first and
// then our hub relay card, plus the Remote Control row watch. One element in
// `NativeChatStructuredSession.tsx`, which is at upstream's 400-line cap since 1.4.295.
import { NativeChatPairedServerAskStack } from '@/components/native-chat/paired-server-asks/NativeChatPairedServerAskStack'
import type { NativeChatStructuredViewProps } from '@/components/native-chat/native-chat-view-types'
import { useOverhedgeRemoteControlRowWatch } from '@/components/overhedge/remote-control/use-remote-control'
import type { AgentJournalRenderItem } from '../../../../../shared/agent-session/journal/agent-session-journal-types'
import type { Bot } from '../../../../../shared/bot-types'
import { OverhedgeHubRelayCardStack } from './OverhedgeHubRelayCardStack'

export function OverhedgeChatDockStacks({
  pane,
  bot,
  controller
}: {
  pane: Pick<NativeChatStructuredViewProps, 'sessionId' | 'target'>
  bot: Bot | null
  controller: {
    journalItems: readonly AgentJournalRenderItem[]
    liveJournalItems: readonly AgentJournalRenderItem[]
  }
}): React.JSX.Element {
  useOverhedgeRemoteControlRowWatch(pane.sessionId, controller.journalItems)
  return (
    <>
      <NativeChatPairedServerAskStack bot={bot} sessionId={pane.sessionId} session={controller} />
      <OverhedgeHubRelayCardStack target={pane.target} sessionId={pane.sessionId} />
    </>
  )
}
