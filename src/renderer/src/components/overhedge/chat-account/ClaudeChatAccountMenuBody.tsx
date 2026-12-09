// Overhedge: the menu body shared by the chat header's Account pill and the usage-limit row's
// "Move this chat to": the host's accounts with their usage gauges, Follow host default, and the
// coordinator scope. Rows reuse the status bar's account row and gauge.
import type React from 'react'
import { AlertTriangle } from 'lucide-react'
import {
  DropdownMenuCheckboxItem,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator
} from '@/components/ui/dropdown-menu'
import { AccountSwitchRowItem } from '@/components/status-bar/accounts/AccountSwitchRowItem'
import { useTranslate } from '@/i18n/use-translate'
import type { ClaudeChatAccountsChat } from '../../../../../shared/claude-accounts/claude-chat-accounts-view'
import {
  claudeAccountFullName,
  claudeAccountRowDetail,
  claudeChatAccountPillView,
  followHostDefaultLabel,
  type ClaudeChatAccountChoice,
  type ClaudeChatAccountOption
} from './claude-chat-account-view-model'
import type { ClaudeChatAccountUsage } from './use-claude-chat-account-usage'

export type ClaudeChatAccountMenuBodyProps = {
  heading: string
  accounts: readonly ClaudeChatAccountOption[]
  chat: ClaudeChatAccountsChat
  canChange: boolean
  busy: boolean
  usage: ClaudeChatAccountUsage
  withWorkers: boolean
  onWithWorkersChange: (next: boolean) => void
  onChoose: (choice: ClaudeChatAccountChoice) => void
  /** Hide Follow host default (the usage-limit row only moves a chat to an account). */
  hideFollowHostDefault?: boolean
  /** Items after the account section, e.g. upstream's host-wide switch. */
  footer?: React.ReactNode
}

export function ClaudeChatAccountMenuBody({
  heading,
  accounts,
  chat,
  canChange,
  busy,
  usage,
  withWorkers,
  onWithWorkersChange,
  onChoose,
  hideFollowHostDefault,
  footer
}: ClaudeChatAccountMenuBodyProps): React.JSX.Element {
  const t = useTranslate()
  const view = claudeChatAccountPillView(t, accounts, chat)
  const denied = t(
    'overhedge.chatAccount.denied',
    'This client may not change Claude accounts (it lacks the accounts-admin permission).'
  )
  const workers = chat.workers ?? 0
  return (
    <>
      <DropdownMenuLabel variant="title">{heading}</DropdownMenuLabel>
      {view ? (
        <div className="px-2 pt-0.5 pb-1.5 text-xs text-muted-foreground">
          <div className="truncate">
            {t('overhedge.chatAccount.runningWith', '{{value0}} · {{value1}}', {
              value0: view.full,
              value1: view.sourceText
            })}
          </div>
          {view.tooltip.slice(2).map((line) => (
            <div key={line} className="flex items-start gap-1 text-foreground/80">
              {view.stale ? (
                <AlertTriangle className="mt-px size-3 shrink-0 text-status-warning" aria-hidden />
              ) : null}
              <span>{line}</span>
            </div>
          ))}
        </div>
      ) : null}
      <DropdownMenuLabel>
        {t('overhedge.chatAccount.useThisAccount', 'Use this account')}
      </DropdownMenuLabel>
      {accounts.map((account) => {
        const current = chat.accountId === account.id
        const signIn = usage.needsSignIn.has(account.id)
        const name = claudeAccountFullName(account)
        return (
          <AccountSwitchRowItem
            key={account.id}
            label={name}
            detail={
              signIn
                ? t('overhedge.chatAccount.needsSignIn', 'Needs sign-in in Settings')
                : claudeAccountRowDetail(account, accounts)
            }
            active={current}
            title={canChange ? name : denied}
            // Picking the account a chat already follows pins it there; only a pin to it is a no-op.
            disabled={!canChange || busy || signIn || (current && chat.source === 'pin')}
            onSelect={() => onChoose({ kind: 'pin', accountId: account.id })}
          >
            {signIn ? null : usage.gaugeFor(account.id)}
          </AccountSwitchRowItem>
        )
      })}
      {hideFollowHostDefault ? null : (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            disabled={!canChange || busy || (chat.source === 'global' && !chat.stalePinId)}
            title={canChange ? undefined : denied}
            onSelect={() => onChoose({ kind: 'unpin' })}
          >
            {followHostDefaultLabel(t, accounts, usage.hostDefaultId)}
          </DropdownMenuItem>
        </>
      )}
      {workers > 0 ? (
        <DropdownMenuCheckboxItem
          checked={withWorkers}
          disabled={!canChange || busy}
          onSelect={(event) => event.preventDefault()}
          onCheckedChange={(checked) => onWithWorkersChange(checked === true)}
        >
          {t(
            'overhedge.chatAccount.coordinatorAndWorkers',
            'Coordinator and workers ({{value0}})',
            {
              value0: workers
            }
          )}
        </DropdownMenuCheckboxItem>
      ) : null}
      <DropdownMenuSeparator />
      <div className="px-2 py-1 text-2xs text-muted-foreground">
        {canChange
          ? t(
              'overhedge.chatAccount.footnote',
              'Switches at the next message. A busy chat finishes its turn first.'
            )
          : denied}
      </div>
      {footer}
    </>
  )
}
