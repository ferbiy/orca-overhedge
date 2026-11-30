// Overhedge: the usage-limit row's per-chat "Move this chat to ▾". Upstream's "Switch account"
// changes the host-wide selection, which leaves a pinned chat on its exhausted pin; this pins the
// chat to the chosen account and continues it there. Upstream's host-wide switch stays as the last
// item. One hook line in NativeChatUsageLimitActions.tsx. See OVERHEDGE.md, "Account pill".
import { cloneElement, isValidElement, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { useClaudeChatAccount } from './use-claude-chat-account'
import { useClaudeChatAccountUsage } from './use-claude-chat-account-usage'
import { useClaudeChatAccountMove } from './use-claude-chat-account-move'
import { ClaudeChatAccountMenuBody } from './ClaudeChatAccountMenuBody'
import { claudeChatAccountOptions } from './claude-chat-account-view-model'
import { ClaudeSwitcherMenu } from '@/components/status-bar/accounts/ClaudeSwitcherMenu'

type UpstreamSwitcherProps = { asSubmenu?: boolean; iconOnly?: boolean; triggerContent?: ReactNode }

/** Upstream's switcher, not its disabled "busy" placeholder shown while it checks the chat. */
function isUpstreamSwitcher(node: ReactNode): node is React.ReactElement<UpstreamSwitcherProps> {
  return isValidElement(node) && node.type === ClaudeSwitcherMenu
}

function OverhedgeLimitAccountMenu({
  target,
  chatId,
  hostWide,
  onMoved
}: {
  target: RuntimeClientTarget
  chatId: string
  /** Upstream's host-wide switcher, shown as the menu's last item. */
  hostWide: React.ReactElement<UpstreamSwitcherProps>
  onMoved: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const [withWorkers, setWithWorkers] = useState(false)
  const { state } = useClaudeChatAccount(target, chatId, true)
  const usage = useClaudeChatAccountUsage(target, open)
  const accounts = useMemo(
    () => (state.kind === 'ready' ? claudeChatAccountOptions(state.accounts, usage.displayNames) : []),
    [state, usage.displayNames]
  )
  const { busy, move } = useClaudeChatAccountMove(target, chatId, accounts)
  const chat = state.kind === 'ready' ? state.chat : null
  if (state.kind !== 'ready' || !chat || accounts.length === 0) {
    // Not known yet, an older host or no managed accounts: upstream's control as it is.
    return hostWide
  }
  const label = t('overhedge.chatAccount.limit.moveThisChat', 'Move this chat to')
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
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="chat-tool"
          size="xs"
          aria-busy={busy || undefined}
          data-overhedge-limit-move=""
          className="gap-1 text-xs"
        >
          {label}
          <ChevronDown className="size-3" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-80">
        <ClaudeChatAccountMenuBody
          heading={
            chat.source === 'pin'
              ? label
              : t('overhedge.chatAccount.limit.pinThisChat', 'Pin this chat to')
          }
          accounts={accounts}
          chat={chat}
          canChange={state.canChange}
          busy={busy}
          usage={usage}
          withWorkers={withWorkers}
          onWithWorkersChange={setWithWorkers}
          hideFollowHostDefault
          onChoose={(choice) => {
            void move(choice, withWorkers, { afterMove: onMoved })
          }}
          footer={
            <>
              <DropdownMenuSeparator />
              {cloneElement(hostWide, {
                asSubmenu: true,
                iconOnly: false,
                triggerContent: t(
                  'overhedge.chatAccount.limit.hostWide',
                  'Switch for the whole host…'
                )
              })}
            </>
          }
        />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** The usage-limit row's account control on our fork: ours when the host has managed accounts and
 *  answers the read, else upstream's unchanged. Null stays null (upstream offers no switch). */
export function overhedgeLimitAccount(input: {
  target: RuntimeClientTarget
  sessionId: string
  agent: string | undefined
  upstream: ReactNode
  /** Continue the turn the limit stopped, now on the chosen account. */
  continueUsageLimit: () => void
}): ReactNode {
  const { target, sessionId, agent, upstream, continueUsageLimit } = input
  if (agent !== 'claude' || !isUpstreamSwitcher(upstream)) {
    return upstream
  }
  return (
    <OverhedgeLimitAccountMenu
      key={`${JSON.stringify(target)}:${sessionId}`}
      target={target}
      chatId={sessionId}
      hostWide={upstream}
      onMoved={continueUsageLimit}
    />
  )
}
