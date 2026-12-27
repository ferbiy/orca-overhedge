// Overhedge: one notification per agent message that brings new decisions: "<workspace> - Claude
// needs input", the first new question as its body ("+N more" after it). It goes through upstream's
// delivery (permission, per-server and per-workspace mutes, the focus rule, click-to-open); its
// attention key marks it as a decision for the Decisions switch and the decision sound. Clicking it
// opens the chat and shows its first open decision (decision-alerts-click.ts).
import { useAppStore } from '@/store'
import { translate } from '@/i18n/i18n'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { OverhedgeOpenDecision } from '../../../../../shared/rpc-contract/overhedge-open-decisions-params'
import type { NotificationDispatchRequest } from '../../../../../shared/notifications/notification-settings-types'
import { OVERHEDGE_DECISION_ATTENTION_PREFIX } from '../../../../../shared/overhedge-decisions/decision-notification-settings'
import {
  notificationExecutionHostForOwner,
  notificationSourceForOwner,
  notificationWorkspaceExecutionHostForOwner
} from '../../../../../shared/notifications/notification-source'
import { chatPaneKey } from '../../../../../shared/agent-session/view/structured-agent-session-projection'
import { resolveNotificationTabOwner } from '@/attention/notification-subject-owner'
import { getNotificationWorkspaceLabels } from '@/attention/notification-workspace-labels'
import { isWorktreeNotificationDeliveryMuted } from '@/attention/worktree-notification-mute'
import { isWorkspaceNotificationMutedBySidebarFilters } from '@/attention/hidden-workspace-notification-mute'
import { isTabOnScreen } from '@/attention/agent-auto-ack-targets'
import { readRuntimeStatuses } from '@/store/slices/runtime-status/views/runtime-status-owner'
import { showBlockedNotificationFallbackToast } from '@/lib/notifications/blocked-notification-fallback'
import { readStructuredChatTabName } from '@/runtime/native-chat/naming/structured-chat-tab-name'
import type { StructuredTab } from '@/runtime/native-chat/tab-inventory/structured-agent-session-tabs'
import { playDecisionSound } from './decision-sound'
import { noteDecisionNotified } from './decision-alerts-click'

/** What the banner says: the first new question, then how many more are new. */
export function decisionNotificationBody(fresh: readonly OverhedgeOpenDecision[]): string {
  const first = fresh[0]?.question ?? ''
  if (fresh.length <= 1) {
    return translate('overhedge.decisionAlerts.bodyOne', 'Decision: {{question}}', {
      question: first
    })
  }
  return translate(
    'overhedge.decisionAlerts.bodyMany',
    'Decision: {{question}} (+{{count}} more)',
    {
      question: first,
      count: fresh.length - 1
    }
  )
}

export function decisionAttentionKey(sessionId: string, decisionId: string): string {
  return `${OVERHEDGE_DECISION_ATTENTION_PREFIX}${sessionId}:${decisionId}`
}

export function announceDecisions(
  tab: StructuredTab,
  target: RuntimeClientTarget,
  fresh: readonly OverhedgeOpenDecision[]
): void {
  const state = useAppStore.getState()
  const settings = state.settings?.notifications
  const first = fresh[0]
  if (!first || !settings || !settings.enabled || settings.overhedgeDecisionAlerts === false) {
    return
  }
  if (
    isWorktreeNotificationDeliveryMuted(state, tab.worktreeId) ||
    isWorkspaceNotificationMutedBySidebarFilters(state, readRuntimeStatuses(), tab.worktreeId)
  ) {
    return
  }
  const owner =
    target.kind === 'environment'
      ? { executionHostId: null, runtimeEnvironmentId: target.environmentId }
      : resolveNotificationTabOwner(state, tab)
  const executionHost = notificationExecutionHostForOwner(owner)
  const tabLabel = readStructuredChatTabName(tab, state)
  const row = state.agentStatusByPaneKey.get(chatPaneKey(tab.entityId))
  const attentionKey = decisionAttentionKey(tab.entityId, first.id)
  const request: NotificationDispatchRequest = {
    source: 'agent-task-complete',
    surface: 'agent-session',
    notificationId: attentionKey,
    attentionKey,
    // The chat's host pushes its own phones; a decision alert is this desktop's.
    mobileDeliveredByHost: true,
    worktreeId: tab.worktreeId,
    workspaceExecutionHostId: notificationWorkspaceExecutionHostForOwner(owner),
    ...(executionHost ? { executionHost } : {}),
    paneKey: chatPaneKey(tab.entityId),
    ...getNotificationWorkspaceLabels(state, tab.worktreeId, tabLabel),
    notificationSourceId: notificationSourceForOwner(owner, state),
    terminalTitle: tabLabel,
    // Upstream's focus rule, for this chat itself: on screen in a focused window.
    isActiveWorktree: isTabOnScreen(state, tab.worktreeId, tab.id, 'structured'),
    ...(row?.agentType ? { agentType: row.agentType } : {}),
    agentState: 'waiting',
    agentLastAssistantMessage: decisionNotificationBody(fresh)
  }
  noteDecisionNotified(tab.entityId)
  void window.api.notifications
    .dispatch(request)
    .then((result) => {
      if (result.delivered) {
        void playDecisionSound(settings)
        return
      }
      if (result.reason === 'blocked-by-system') {
        showBlockedNotificationFallbackToast()
      }
    })
    .catch((error: unknown) => {
      console.warn('[overhedge-decision-alerts] dispatch failed', error)
    })
}
