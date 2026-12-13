// Overhedge: "Move Claude chats to account…" in the workspace context menu (one slot line in
// WorktreeContextMenuPopup.tsx). Applies to the current workspace selection.
import { ArrowRightLeft } from 'lucide-react'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'
import type { Worktree } from '../../../../../shared/worktree/types'
import { openOverhedgeMoveChatsDialog } from './move-chats-open'
import { moveChatsRequestForWorkspaces } from './move-chats-targets'

export function OverhedgeMoveChatsMenuItem({
  worktrees,
  disabled
}: {
  worktrees: readonly Pick<Worktree, 'id'>[]
  disabled: boolean
}): React.JSX.Element | null {
  const t = useTranslate()
  // Hidden where the host cannot move chats (an older Orca said so) or has no host to call.
  const available = useAppStore(
    (state) =>
      moveChatsRequestForWorkspaces(
        state,
        worktrees.map((worktree) => worktree.id)
      ) !== null
  )
  if (!available || worktrees.length === 0) {
    return null
  }
  return (
    <DropdownMenuItem
      disabled={disabled}
      onSelect={() => {
        const request = moveChatsRequestForWorkspaces(
          useAppStore.getState(),
          worktrees.map((worktree) => worktree.id)
        )
        if (request) {
          openOverhedgeMoveChatsDialog(request)
        }
      }}
    >
      <ArrowRightLeft className="size-3.5" />
      {t('overhedge.moveChats.menuItem', 'Move Claude chats to account…')}
    </DropdownMenuItem>
  )
}
