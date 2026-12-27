// Overhedge: this window's decision-alert tracker: reads on each chat's own host, the persisted
// seen-set, the sidebar store and the notification.
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { StructuredTab } from '@/runtime/native-chat/tab-inventory/structured-agent-session-tabs'
import { createDecisionAlertsTracker, type DecisionAlertsTracker } from './decision-alerts-tracker'
import { browserSeenStorage, createDecisionSeenSet } from './decision-alerts-seen'
import { publishHostDecisions } from './decision-alerts-store'
import { announceDecisions } from './decision-alerts-notify'
import { openDecisionsReadSupported, readChatOpenDecisions } from './decision-alerts-read'

export type DecisionChatContext = { tab: StructuredTab; target: RuntimeClientTarget }

let tracker: DecisionAlertsTracker<DecisionChatContext> | null = null

export function decisionAlertsTracker(): DecisionAlertsTracker<DecisionChatContext> {
  tracker ??= createDecisionAlertsTracker<DecisionChatContext>({
    read: (chat) => readChatOpenDecisions(chat.context.target, chat.sessionId),
    supported: (chat) => openDecisionsReadSupported(chat.context.target),
    seen: createDecisionSeenSet(browserSeenStorage()),
    publish: publishHostDecisions,
    announce: (chat, fresh) => announceDecisions(chat.context.tab, chat.context.target, fresh)
  })
  return tracker
}
