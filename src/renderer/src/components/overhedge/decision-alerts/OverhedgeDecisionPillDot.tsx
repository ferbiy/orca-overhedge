// Overhedge: the collapsed workspace card's agent pill shows a warning dot while any chat under it
// waits for a decision, so a folded card still says so. It counts every chat row the card holds
// (workers under a parent too); a host-filtered card counts only the roots it renders.
import { useCallback, useMemo } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import type { AgentStatusProjection } from '@/store/slices/agent-status/projection/agent-status-projection'
import { useAgentPresentation } from '@/components/sidebar/workspace-card/activity/useWorktreeAgentRows'
import { chatPaneKeySessionId } from '../../../../../shared/agent-session/view/structured-agent-session-projection'
import { useDecisionTotal } from './decision-alerts-store'

export function OverhedgeDecisionDot({ count }: { count: number }): React.JSX.Element | null {
  const t = useTranslate()
  if (count <= 0) {
    return null
  }
  const label =
    count === 1
      ? t('overhedge.decisionAlerts.badgeOne', 'Waiting for your decision')
      : t('overhedge.decisionAlerts.badgeMany', '{{count}} decisions waiting for you', { count })
  return (
    <span
      data-overhedge-decision-dot=""
      role="status"
      title={label}
      aria-label={label}
      className="size-2 shrink-0 rounded-full bg-status-warning ring-2 ring-status-warning-background"
    />
  )
}

/** Session ids of the chat rows among `paneKeys` (terminal rows have none). */
export function decisionSessionIds(paneKeys: readonly string[]): string[] {
  const ids: string[] = []
  for (const paneKey of paneKeys) {
    const sessionId = chatPaneKeySessionId(paneKey)
    if (sessionId) {
      ids.push(sessionId)
    }
  }
  return ids
}

export function OverhedgeDecisionPillDot({
  worktreeId,
  roots,
  hostFiltered
}: {
  worktreeId: string
  roots: readonly string[]
  hostFiltered: boolean
}): React.JSX.Element | null {
  const keys = useAgentPresentation(
    `list\0${worktreeId}`,
    useCallback((p: AgentStatusProjection) => p.keys(worktreeId), [worktreeId])
  )
  const sessionIds = useMemo(
    () => decisionSessionIds(hostFiltered ? roots : keys),
    [hostFiltered, roots, keys]
  )
  return <OverhedgeDecisionDot count={useDecisionTotal(sessionIds)} />
}
