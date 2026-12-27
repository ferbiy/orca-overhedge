// Overhedge: the Move dialog's destination: one row per managed Claude account, with the status
// bar's usage gauge where this app has a reading (its own host), and "Follow host default".
import { useEffect } from 'react'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { appStoreActions } from '@/store/actions'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { ClaudeMigrationAccountChoice } from '../../../../../shared/claude-accounts/claude-chat-migration-plan'
import { AccountUsageGauge } from '../../status-bar/accounts/AccountUsageGauge'
import type { MoveChatsDestination } from './move-chats-view-model'

const HOST_DEFAULT_VALUE = '__host-default__'

function destinationValue(destination: MoveChatsDestination | null): string {
  if (!destination) {
    return ''
  }
  return destination.kind === 'account' ? destination.accountId : HOST_DEFAULT_VALUE
}

/** The local host's reading for an account: the selected one live, the others from the roster. */
function AccountGauge({
  accountId,
  selected
}: {
  accountId: string
  selected: boolean
}): React.JSX.Element | null {
  const limits = useAppStoreKey('rateLimits', (rateLimits) =>
    selected
      ? rateLimits.claude
      : (rateLimits.inactiveClaudeAccounts.find((entry) => entry.accountId === accountId)
          ?.rateLimits ?? null)
  )
  const fetching = useAppStoreKey('rateLimits', (rateLimits) =>
    selected
      ? rateLimits.claude?.status === 'fetching'
      : (rateLimits.inactiveClaudeAccounts.find((entry) => entry.accountId === accountId)
          ?.isFetching ?? false)
  )
  return limits ? <AccountUsageGauge limits={limits} isFetching={fetching} /> : null
}

export function OverhedgeMoveChatsDestination({
  target,
  accounts,
  value,
  onChange,
  disabled
}: {
  target: RuntimeClientTarget
  accounts: readonly ClaudeMigrationAccountChoice[]
  value: MoveChatsDestination | null
  onChange: (destination: MoveChatsDestination) => void
  disabled: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const local = target.kind === 'local'
  useEffect(() => {
    // Readings of the other accounts on this computer; a server's are not ours to read here.
    if (local) {
      void appStoreActions.fetchInactiveClaudeAccountUsage()
    }
  }, [local])
  return (
    <div className="max-h-40 overflow-y-auto scrollbar-sleek rounded-md border border-border p-1">
      <RadioGroup
        layout="rows"
        value={destinationValue(value)}
        disabled={disabled}
        aria-label={t('overhedge.moveChats.destinationLabel', 'Account')}
        onValueChange={(next) =>
          onChange(
            next === HOST_DEFAULT_VALUE
              ? { kind: 'host-default' }
              : { kind: 'account', accountId: next }
          )
        }
      >
        {accounts.map((account) => (
          <label
            key={account.id}
            className="flex h-8 min-w-0 cursor-pointer items-center gap-2.5 rounded-md px-2 hover:bg-accent/60 has-[[data-state=checked]]:bg-accent"
          >
            <RadioGroupItem value={account.id} />
            <span className="min-w-0 flex-1 truncate text-sm">{account.label}</span>
            {account.selected ? (
              <span className="shrink-0 text-2xs text-muted-foreground">
                {t('overhedge.moveChats.hostDefaultNow', 'Host default')}
              </span>
            ) : null}
            {local ? (
              <span className="w-24 shrink-0 text-xs">
                <AccountGauge accountId={account.id} selected={account.selected} />
              </span>
            ) : null}
          </label>
        ))}
        <label className="flex h-8 min-w-0 cursor-pointer items-center gap-2.5 rounded-md px-2 hover:bg-accent/60 has-[[data-state=checked]]:bg-accent">
          <RadioGroupItem value={HOST_DEFAULT_VALUE} />
          <span className="min-w-0 flex-1 truncate text-sm">
            {t('overhedge.moveChats.followHostDefault', 'Follow host default')}
          </span>
          <span className="shrink-0 text-2xs text-muted-foreground">
            {t('overhedge.moveChats.unpins', 'Unpins')}
          </span>
        </label>
      </RadioGroup>
    </div>
  )
}
