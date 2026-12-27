// Overhedge: keeps the open decisions of every chat the sidebar lists current (the decision badge)
// and raises decision alerts. That is every chat tab in every workspace, on this Mac and on paired
// servers, focused or not, plus a bot's thread and run sessions that have no tab yet (the same
// list upstream's status and attention bridges follow). Per chat: one read when it appears, then a read after each turn its
// host finishes (turn-completion edges) and whenever its status or newest prompt changes (the
// person answered, from this window or any other). Mounted once beside upstream's attention bridge.
// See OVERHEDGE.md, "Decision alerts".
import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import { ownerInputs as TAB_OWNER_FIELDS } from '@/runtime/native-chat/tab-inventory/structured-agent-session-tab-owner-cache'
import {
  structuredAgentSessionOwnerForTab,
  structuredAgentSessionTargetForHost
} from '@/runtime/native-chat/session-ownership/structured-agent-session-owner'
import { getStructuredAgentSessionTurnCompletionFeed } from '@/runtime/native-chat/status/structured-agent-session-turn-completion-feed'
import { getStructuredAgentSessionStatusFeed } from '@/runtime/native-chat/status/structured-agent-session-status-feed'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import {
  getStructuredAgentSessionTabs,
  type StructuredTab
} from '@/runtime/native-chat/tab-inventory/structured-agent-session-tabs'
import {
  readBotBackgroundSessionTabs,
  subscribeBotBackgroundSessionTabs
} from '../../bots/chats/bot-background-sessions'
import { decisionAlertsTracker } from './decision-alerts-client'
import { showFirstOpenDecision, takeNotifiedSession } from './decision-alerts-click'

// The chat tabs, kept as the same array while no tab changed (mounted once, so one cache).
let lastTabs: readonly StructuredTab[] = []
function sameStructuredTabs(
  unifiedTabsByWorktree: Parameters<typeof getStructuredAgentSessionTabs>[0]
): readonly StructuredTab[] {
  const next = getStructuredAgentSessionTabs(unifiedTabsByWorktree)
  if (next.length !== lastTabs.length || next.some((tab, index) => tab !== lastTabs[index])) {
    lastTabs = next
  }
  return lastTabs
}

function ChatDecisions({ tab }: { tab: StructuredTab }): React.JSX.Element | null {
  const owner = useAppStoreFields(TAB_OWNER_FIELDS, (state) =>
    structuredAgentSessionOwnerForTab(state, tab)
  )
  const target = useMemo(() => structuredAgentSessionTargetForHost(owner), [owner])
  return target ? <OwnedChatDecisions tab={tab} target={target} /> : null
}

function OwnedChatDecisions({
  tab,
  target
}: {
  tab: StructuredTab
  target: RuntimeClientTarget
}): null {
  const sessionId = tab.entityId
  useEffect(() => {
    const tracker = decisionAlertsTracker()
    const refresh = (): void => {
      void tracker.refresh({ sessionId, context: { tab, target } })
    }
    refresh()
    const completions = getStructuredAgentSessionTurnCompletionFeed(target)
    const releaseCompletions = completions.activate()
    const stopCompletions = completions.subscribe((edge) => {
      if (edge.type === 'completion' && edge.completion.sessionId === sessionId) {
        refresh()
      }
    })
    const status = getStructuredAgentSessionStatusFeed(target)
    const releaseStatus = status.activate()
    const statusKey = (): string => {
      const summary = status.getSnapshot().get(sessionId)
      return summary ? `${summary.status ?? ''}\u0000${summary.latestPrompt}` : ''
    }
    let lastStatus = statusKey()
    const stopStatus = status.subscribeSession(sessionId, () => {
      const next = statusKey()
      if (next !== lastStatus) {
        lastStatus = next
        refresh()
      }
    })
    return () => {
      stopStatus()
      releaseStatus()
      stopCompletions()
      releaseCompletions()
    }
  }, [sessionId, tab, target])
  useEffect(() => () => decisionAlertsTracker().forget(sessionId), [sessionId])
  return null
}

export function OverhedgeDecisionAlertsBridge(): React.JSX.Element {
  const tabs = useAppStoreKey('unifiedTabsByWorktree', sameStructuredTabs)
  const background = useSyncExternalStore(
    subscribeBotBackgroundSessionTabs,
    readBotBackgroundSessionTabs,
    readBotBackgroundSessionTabs
  )
  useEffect(
    () =>
      window.api?.ui?.onFocusEditorTab?.(({ paneKey }) => {
        const sessionId = takeNotifiedSession(paneKey)
        if (sessionId) {
          void showFirstOpenDecision(sessionId)
        }
      }),
    []
  )
  const seen = new Set<string>()
  return (
    <>
      {/* Keyed by session: a bot session that gets its tab keeps its tracking (no second seed). */}
      {[...tabs, ...background].map((tab) => {
        if (seen.has(tab.entityId)) {
          return null
        }
        seen.add(tab.entityId)
        return <ChatDecisions key={tab.entityId} tab={tab} />
      })}
    </>
  )
}
