// Overhedge: Cmd+J "Move Claude chats to account…" for the active workspace.
import { ArrowRightLeft } from 'lucide-react'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import type { CmdJQuickAction } from '../../cmd-j/quick-actions'
import { getCurrentWorkspaceActionAvailability } from '../../cmd-j/quick-action-context'
import { openOverhedgeMoveChatsDialog } from './move-chats-open'
import { moveChatsRequestForWorkspaces } from './move-chats-targets'

export function getMoveChatsQuickAction(): CmdJQuickAction {
  return {
    id: 'overhedge-move-claude-chats',
    kind: 'action',
    title: translate('overhedge.moveChats.menuItem', 'Move Claude chats to account…'),
    description: translate(
      'overhedge.moveChats.quickActionDescription',
      "Switch this workspace's Claude chats to another account."
    ),
    icon: ArrowRightLeft,
    verbKeywords: [
      translate('overhedge.moveChats.verbs.moveChats', 'move chats'),
      translate('overhedge.moveChats.verbs.switchAccount', 'switch account'),
      translate('overhedge.moveChats.verbs.claudeAccount', 'claude account')
    ],
    isAvailable: getCurrentWorkspaceActionAvailability,
    run: async (ctx) => {
      const availability = getCurrentWorkspaceActionAvailability(ctx)
      if (!availability.available) {
        return { status: 'unavailable', reason: availability.reason }
      }
      const request = ctx.activeWorktreeId
        ? moveChatsRequestForWorkspaces(useAppStore.getState(), [ctx.activeWorktreeId])
        : null
      if (!request) {
        return { status: 'unavailable', reason: 'client-action-unsupported' }
      }
      openOverhedgeMoveChatsDialog(request)
      return { status: 'ok' }
    }
  }
}
