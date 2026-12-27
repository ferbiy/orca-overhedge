// Overhedge: an open chat's composer tells the sidebar its live decision count; it stops counting
// when the composer goes away (the host's count takes over). Null while its messages load.
import { useEffect } from 'react'
import { structuredAgentSessionIdOfDraftScope } from '@/store/native-chat/drafts/native-chat-draft-scope'
import { publishLocalDecisionCount } from './decision-alerts-store'

export function useLocalDecisionCount(scope: string | null, count: number | null): void {
  const sessionId = scope ? structuredAgentSessionIdOfDraftScope(scope) : null
  useEffect(() => {
    if (sessionId) {
      publishLocalDecisionCount(sessionId, count)
    }
  }, [count, sessionId])
  useEffect(
    () => () => {
      if (sessionId) {
        publishLocalDecisionCount(sessionId, null)
      }
    },
    [sessionId]
  )
}
