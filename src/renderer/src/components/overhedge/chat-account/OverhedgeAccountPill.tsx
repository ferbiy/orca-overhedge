// Overhedge: the chat header's Account pill for Claude chats: which account this chat uses and why,
// and a menu to pin it, follow the host default, or move its coordinator and workers.
// See OVERHEDGE.md, "Account pill".
import { useMemo, useState } from 'react'
import { AlertTriangle, ArrowRight, Pin, UserRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { useOpenClaudeAccountSettings } from '@/components/status-bar/accounts/claude-account-card-sign-in'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { useClaudeChatAccount } from './use-claude-chat-account'
import { useClaudeChatAccountUsage } from './use-claude-chat-account-usage'
import { useClaudeChatAccountMove } from './use-claude-chat-account-move'
import { ClaudeChatAccountMenuBody } from './ClaudeChatAccountMenuBody'
import { ClaudeChatAccountRules } from './ClaudeChatAccountRulesSection'
import {
  claudeChatAccountOptions,
  claudeChatAccountPillView
} from './claude-chat-account-view-model'
import { openMoveChatsDialog, useMoveChatsDialogAvailable } from './move-chats-dialog-bridge'

export function OverhedgeAccountPill({
  target,
  chatId
}: {
  target: RuntimeClientTarget
  chatId: string
}): React.JSX.Element | null {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const [withWorkers, setWithWorkers] = useState(false)
  const { state } = useClaudeChatAccount(target, chatId, true)
  const usage = useClaudeChatAccountUsage(target, open)
  const accounts = useMemo(
    () =>
      state.kind === 'ready' ? claudeChatAccountOptions(state.accounts, usage.displayNames) : [],
    [state, usage.displayNames]
  )
  const { busy, move } = useClaudeChatAccountMove(target, chatId, accounts)
  const openSettings = useOpenClaudeAccountSettings(usage.openSettingsTarget, true)
  const moveDialog = useMoveChatsDialogAvailable()
  if (state.kind === 'loading') {
    return (
      <span
        aria-hidden
        className="mx-1 h-4 w-12 animate-pulse rounded-full bg-muted motion-reduce:animate-none"
      />
    )
  }
  const chat = state.kind === 'ready' ? state.chat : null
  const view = state.kind === 'ready' ? claudeChatAccountPillView(t, accounts, chat) : null
  if (state.kind !== 'ready' || !chat || !view) {
    return null
  }
  const ariaLabel = t('overhedge.chatAccount.pillLabel', 'Claude account: {{value0}}', {
    value0: view.tooltip.join('. ')
  })
  return (
    <DropdownMenu
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) {
          setWithWorkers(false)
        }
      }}
    >
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="pane-title"
              size="inlineChip"
              aria-label={ariaLabel}
              data-overhedge-account-pill=""
              className="max-w-32"
              onClick={(event) => event.stopPropagation()}
            >
              <UserRound className="size-3 shrink-0" aria-hidden />
              <span className="min-w-0 truncate text-[11px] font-medium">{view.short}</span>
              {view.stale ? (
                <AlertTriangle className="size-3 shrink-0 text-status-warning" aria-hidden />
              ) : view.switchesAtNextMessage ? (
                <ArrowRight className="size-3 shrink-0 text-muted-foreground" aria-hidden />
              ) : view.pinned ? (
                <Pin className="size-3 shrink-0 text-muted-foreground" aria-hidden />
              ) : null}
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom" sideOffset={4}>
          <div className="flex max-w-64 flex-col gap-0.5">
            {view.tooltip.map((line, index) => (
              <span key={line} className={index === 0 ? 'font-medium' : undefined}>
                {line}
              </span>
            ))}
          </div>
        </TooltipContent>
      </Tooltip>
      <DropdownMenuContent
        align="end"
        className="w-96"
        onClick={(event) => event.stopPropagation()}
      >
        <ClaudeChatAccountMenuBody
          heading={t('overhedge.chatAccount.heading', 'Account for this chat')}
          accounts={accounts}
          chat={chat}
          canChange={state.canChange}
          busy={busy}
          usage={usage}
          withWorkers={withWorkers}
          onWithWorkersChange={setWithWorkers}
          onChoose={(choice) => {
            void move(choice, withWorkers)
          }}
          footer={
            <>
              <ClaudeChatAccountRules target={target} chatId={chatId} open={open} />
              <DropdownMenuSeparator />
              {moveDialog ? (
                <DropdownMenuItem
                  onSelect={() => {
                    openMoveChatsDialog({ target, chatIds: [chatId] })
                  }}
                >
                  {t('overhedge.chatAccount.moveChats', 'Move chats to another account…')}
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem onSelect={openSettings}>
                {t('overhedge.chatAccount.manage', 'Manage accounts…')}
              </DropdownMenuItem>
            </>
          }
        />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
