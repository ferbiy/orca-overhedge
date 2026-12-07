// Overhedge: keeps every chat tab's open decisions current (the sidebar's decision badge) and
// raises decision alerts. Per chat: one read when it appears, then a read after each turn its
// host finishes (turn-completion edges) and whenever its status or newest prompt changes (the
// person answered, from this window or any other). Mounted once beside upstream's attention bridge.
// See OVERHEDGE.md, "Decision alerts".
import { useEffect, useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useAppStore } from '@/store'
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
} from '../../native-chat/session/status/structured-agent-session-tabs'
import { decisionAlertsTracker } from './decision-alerts-client'
import { showFirstOpenDecision, takeNotifiedSession } from './decision-alerts-click'

function ChatDecisions({ tab }: { tab: StructuredTab }): React.JSX.Element | null {
  const owner = useAppStore((state) => structuredAgentSessionOwnerForTab(state, tab))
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
  const tabs = useAppStore(
    useShallow((state) => getStructuredAgentSessionTabs(state.unifiedTabsByWorktree))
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
      {tabs.map((tab) => {
        if (seen.has(tab.entityId)) {
          return null
        }
        seen.add(tab.entityId)
        return <ChatDecisions key={`${tab.id}:${tab.entityId}`} tab={tab} />
      })}
    </>
  )
}
