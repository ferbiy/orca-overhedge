// Overhedge: the sidebar chat row's decision badge, the count of decisions the chat waits on, in
// the decision cards' warning colours. The row is tinted while the badge shows
// (OVERHEDGE_DECISION_ROW_TINT): an inset wash and a left stripe drawn as box-shadows, so they sit
// on top of the row's own hover and selected backgrounds instead of replacing them.
import { Badge } from '@/components/ui/badge'
import { useTranslate } from '@/i18n/use-translate'
import { chatPaneKeySessionId } from '../../../../../shared/agent-session/view/structured-agent-session-projection'
import { useDecisionCount } from './decision-alerts-store'

export const OVERHEDGE_DECISION_ROW_TINT =
  'has-[[data-overhedge-decision-badge]]:shadow-[inset_2px_0_0_var(--status-warning),inset_0_0_0_999px_var(--status-warning-background)]'

export function OverhedgeDecisionCountBadge({ count }: { count: number }): React.JSX.Element {
  const t = useTranslate()
  const label =
    count === 1
      ? t('overhedge.decisionAlerts.badgeOne', 'Waiting for your decision')
      : t('overhedge.decisionAlerts.badgeMany', '{{count}} decisions waiting for you', { count })
  return (
    <Badge
      data-overhedge-decision-badge=""
      title={label}
      aria-label={label}
      className="h-3.5 min-w-3.5 border-transparent bg-status-warning px-1 py-0 text-3xs font-semibold leading-none tabular-nums text-background"
    >
      {count}
    </Badge>
  )
}

/** Shows nothing for a terminal row, a chat with no open decision, or an old server. */
export function OverhedgeDecisionRowBadge({
  paneKey
}: {
  paneKey: string
}): React.JSX.Element | null {
  const count = useDecisionCount(chatPaneKeySessionId(paneKey))
  return count > 0 ? <OverhedgeDecisionCountBadge count={count} /> : null
}
