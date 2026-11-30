// Overhedge: "Move crew…" in a Claude coordinator's crew strip header: opens the Move dialog with
// the coordinator and its workers ticked ("Coordinator and workers" on).
import { ArrowRightLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { isMoveChatsKnownUnsupported } from './move-chats-client'
import { openOverhedgeMoveChatsDialog } from './move-chats-open'

export function OverhedgeMoveCrewButton({
  target,
  sessionId,
  paneKey
}: {
  target: RuntimeClientTarget
  sessionId: string
  /** The chat's status row, which says whether Claude runs it. */
  paneKey: string
}): React.JSX.Element | null {
  const t = useTranslate()
  const claude = useAppStore(
    (state) => state.agentStatusByPaneKey.get(paneKey)?.agentType === 'claude'
  )
  if (!claude || isMoveChatsKnownUnsupported(target)) {
    return null
  }
  return (
    <Button
      type="button"
      variant="ghost"
      size="xs"
      className="h-6 shrink-0 gap-1 px-1.5 text-xs text-muted-foreground"
      onClick={() => openOverhedgeMoveChatsDialog({ target, withWorkersOf: [sessionId] })}
    >
      <ArrowRightLeft className="size-3" aria-hidden="true" />
      {t('overhedge.moveChats.moveCrew', 'Move crew…')}
    </Button>
  )
}
