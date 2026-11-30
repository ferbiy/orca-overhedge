// Overhedge: the "Move chats to account" dialog. Pick an account (or Follow host default), tick
// chats grouped by workspace, see what each will do, then move them in one go. Mounted once by
// `OverhedgeMoveChatsDialogHost`; see OVERHEDGE.md, "Move chats to account dialog".
import { useEffect, useMemo, useState } from 'react'
import { ArrowRightLeft } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { registerMoveChatsDialog } from '../chat-account/move-chats-dialog-bridge'
import {
  closeOverhedgeMoveChatsDialog,
  moveChatsRequestFromEvent,
  OPEN_MOVE_CHATS_EVENT,
  openOverhedgeMoveChatsDialog,
  useOverhedgeMoveChatsRequest,
  type OverhedgeMoveChatsRequest
} from './move-chats-open'
import { useMoveChatsPlan } from './use-move-chats-plan'
import {
  defaultMoveChatsSelection,
  groupMoveChatRows,
  moveChatsCounts,
  moveChatsOutcome,
  setMoveChatsCrewMode,
  toggleMoveChat,
  type MoveChatsDestination,
  type MoveChatsOutcome
} from './move-chats-view-model'
import { OverhedgeMoveChatsDestination } from './OverhedgeMoveChatsDestination'
import { OverhedgeMoveChatsTree } from './OverhedgeMoveChatsTree'

/** Mount once (App.tsx): opens on `openOverhedgeMoveChatsDialog`, the window event
 *  `overhedge:open-move-chats`, or the account pill's link (via the dialog bridge). */
export function OverhedgeMoveChatsDialogHost(): React.JSX.Element | null {
  const open = useOverhedgeMoveChatsRequest()
  useEffect(() => {
    const unregister = registerMoveChatsDialog((request) =>
      openOverhedgeMoveChatsDialog({ target: request.target, chatIds: request.chatIds })
    )
    const onEvent = (event: Event): void => {
      const detail: unknown = event instanceof CustomEvent ? event.detail : null
      const request = moveChatsRequestFromEvent(detail)
      if (request) {
        openOverhedgeMoveChatsDialog(request)
      }
    }
    window.addEventListener(OPEN_MOVE_CHATS_EVENT, onEvent)
    return () => {
      unregister()
      window.removeEventListener(OPEN_MOVE_CHATS_EVENT, onEvent)
    }
  }, [])
  if (!open) {
    return null
  }
  return <OverhedgeMoveChatsDialog key={open.nonce} request={open.request} />
}

function moveLabel(count: number, t: Translate): string {
  return count === 1
    ? t('overhedge.moveChats.moveOne', 'Move 1 chat')
    : t('overhedge.moveChats.moveCount', 'Move {{count}} chats', { count })
}

function outcomeText(outcome: MoveChatsOutcome, to: string, t: Translate): string {
  const parts = [
    t('overhedge.moveChats.toast.moved', 'Moved {{count}} to {{account}}', {
      count: outcome.moved,
      account: to
    })
  ]
  if (outcome.unchanged > 0) {
    parts.push(
      t('overhedge.moveChats.toast.unchanged', '{{count}} already there', {
        count: outcome.unchanged
      })
    )
  }
  if (outcome.manual > 0) {
    parts.push(
      t('overhedge.moveChats.toast.manual', '{{count}} terminal to restart by hand', {
        count: outcome.manual
      })
    )
  }
  return parts.join(' · ')
}

function OverhedgeMoveChatsDialog({
  request
}: {
  request: OverhedgeMoveChatsRequest
}): React.JSX.Element {
  const t = useTranslate()
  const [destination, setDestination] = useState<MoveChatsDestination | null>(null)
  const [crew, setCrew] = useState(Boolean(request.withWorkersOf?.length))
  const [restart, setRestart] = useState(true)
  const [selected, setSelected] = useState<ReadonlySet<string> | null>(null)
  const [phase, setPhase] = useState<'pick' | 'moving' | 'done'>('pick')
  const { load, preview, move } = useMoveChatsPlan(request, destination, restart)
  const rows = useMemo(() => (load.kind === 'ready' ? load.rows : []), [load])
  const groups = useMemo(() => groupMoveChatRows(rows), [rows])
  const ticked = useMemo(
    () =>
      selected ??
      defaultMoveChatsSelection(
        rows,
        { chatIds: request.chatIds, withWorkersOf: request.withWorkersOf },
        crew
      ),
    [selected, rows, request.chatIds, request.withWorkersOf, crew]
  )
  const counts = moveChatsCounts(rows, ticked)
  const hasCrew = rows.some((row) => row.role === 'coordinator')
  const hasTerminals = rows.some((row) => row.kind === 'terminal')
  const accounts = load.kind === 'ready' ? load.accounts : []
  const destinationLabel =
    destination?.kind === 'account'
      ? (accounts.find((account) => account.id === destination.accountId)?.label ??
        destination.accountId)
      : t('overhedge.moveChats.followHostDefault', 'Follow host default')

  const close = (): void => {
    if (phase !== 'moving') {
      closeOverhedgeMoveChatsDialog()
    }
  }
  const submit = async (): Promise<void> => {
    const chatIds = rows.filter((row) => ticked.has(row.chatId)).map((row) => row.chatId)
    if (!destination || chatIds.length === 0) {
      return
    }
    setPhase('moving')
    const toastId = toast.loading(
      counts.total === 1
        ? t('overhedge.moveChats.toast.movingOne', 'Moving 1 chat…')
        : t('overhedge.moveChats.toast.moving', 'Moving {{count}} chats…', { count: counts.total })
    )
    const answer = await move(chatIds)
    if (answer.kind === 'failed') {
      toast.error(t('overhedge.moveChats.toast.failed', 'Chats not moved'), {
        id: toastId,
        description: answer.message
      })
      setPhase('pick')
      return
    }
    const outcome = moveChatsOutcome(answer.plan)
    const text = outcomeText(outcome, destinationLabel, t)
    if (outcome.failed > 0) {
      toast.error(
        t('overhedge.moveChats.toast.partial', '{{moved}} moved, {{failed}} not: see the dialog', {
          moved: outcome.moved,
          failed: outcome.failed
        }),
        { id: toastId }
      )
    } else {
      toast.success(text, { id: toastId })
    }
    // Rows with a failure or a command to run stay on screen; otherwise the dialog is done.
    if (outcome.failed > 0 || outcome.manual > 0) {
      setPhase('done')
    } else {
      closeOverhedgeMoveChatsDialog()
    }
  }

  const readOnly = phase !== 'pick'
  return (
    <Dialog open onOpenChange={(open) => (!open ? close() : undefined)}>
      <DialogContent className="sm:max-w-2xl" showCloseButton={phase !== 'moving'}>
        <DialogHeader>
          <DialogTitle>
            {t('overhedge.moveChats.title', 'Move Claude chats to account')}
          </DialogTitle>
          <DialogDescription>
            {t(
              'overhedge.moveChats.description',
              'Chats switch at their next message. Terminal chats restart when idle, or show the command to run.'
            )}
          </DialogDescription>
        </DialogHeader>
        {load.kind === 'loading' ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {t('overhedge.moveChats.loading', 'Finding Claude chats…')}
          </p>
        ) : load.kind === 'unsupported' ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {t(
              'overhedge.moveChats.unsupported',
              'This host runs an older Orca that cannot move chats from here.'
            )}
          </p>
        ) : load.kind === 'refused' || load.kind === 'error' ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {load.kind === 'refused' ? load.lines.join(' ') : load.message}
          </p>
        ) : rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {t('overhedge.moveChats.empty', 'No Claude chats here.')}
          </p>
        ) : (
          <div className="flex min-w-0 flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">
                {t('overhedge.moveChats.to', 'To')}
              </span>
              <OverhedgeMoveChatsDestination
                target={request.target}
                accounts={accounts}
                value={destination}
                onChange={setDestination}
                disabled={readOnly}
              />
            </div>
            <OverhedgeMoveChatsTree
              groups={groups}
              planned={preview.byId}
              selected={ticked}
              readOnly={readOnly}
              onToggle={(chatId, checked) =>
                setSelected(toggleMoveChat(rows, ticked, chatId, checked, crew))
              }
            />
            {preview.error ? <p className="text-xs text-destructive">{preview.error}</p> : null}
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {hasCrew ? (
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={crew}
                    disabled={readOnly}
                    onCheckedChange={(next) => {
                      const on = next === true
                      setCrew(on)
                      setSelected(setMoveChatsCrewMode(rows, ticked, on))
                    }}
                  />
                  {t('overhedge.moveChats.crew', 'Coordinator and workers')}
                </label>
              ) : null}
              {hasTerminals ? (
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={restart}
                    disabled={readOnly}
                    onCheckedChange={(next) => setRestart(next === true)}
                  />
                  {t('overhedge.moveChats.restart', 'Restart terminal chats when idle')}
                </label>
              ) : null}
            </div>
          </div>
        )}
        <DialogFooter className="items-center sm:justify-between">
          <span className="text-xs text-muted-foreground tabular-nums">
            {load.kind === 'ready' && rows.length > 0
              ? preview.loading
                ? t('overhedge.moveChats.checking', 'Checking…')
                : t('overhedge.moveChats.counts', '{{chats}} chats, {{terminals}} terminals', {
                    chats: counts.chats,
                    terminals: counts.terminals
                  })
              : null}
          </span>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={close}
              disabled={phase === 'moving'}
            >
              {phase === 'done'
                ? t('overhedge.moveChats.close', 'Close')
                : t('overhedge.moveChats.cancel', 'Cancel')}
            </Button>
            {phase !== 'done' ? (
              <Button
                type="button"
                size="sm"
                disabled={
                  phase === 'moving' ||
                  load.kind !== 'ready' ||
                  destination === null ||
                  counts.total === 0
                }
                onClick={() => void submit()}
              >
                <ArrowRightLeft className="size-3.5" aria-hidden="true" />
                {moveLabel(counts.total, t)}
              </Button>
            ) : null}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
