// Overhedge: the Rules section of a Claude chat's Account pill menu: this chat's account rules and
// the host's defaults, each with Cancel, the last switch, and the host's rule settings. Hidden when
// the host predates account rules. See OVERHEDGE.md, "Account rules".
import { useCallback, useEffect, useState } from 'react'
import { X } from 'lucide-react'
import {
  DropdownMenuCheckboxItem,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger
} from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import {
  ACCOUNT_RULE_DEFAULT_CHAT,
  describeAccountRule,
  formatAccountRuleLocalTime,
  localizeAccountRuleTimes,
  type AccountRuleFollowLimits,
  type AccountRuleMail,
  type AccountRuleSettings,
  type AccountRulesView
} from '../../../../../shared/claude-accounts/claude-account-rules'
import {
  readAccountRules,
  removeAccountRules,
  saveAccountRuleSettings
} from './claude-account-rules-client'

const FOLLOW_LIMITS: readonly AccountRuleFollowLimits[] = ['auto', 'on', 'off']
const MAIL: readonly AccountRuleMail[] = ['off', 'coordinators', 'all']

function followLimitsOf(value: string): AccountRuleFollowLimits {
  return FOLLOW_LIMITS.find((entry) => entry === value) ?? 'auto'
}

function mailOf(value: string): AccountRuleMail {
  return MAIL.find((entry) => entry === value) ?? 'coordinators'
}

export type ClaudeChatAccountRulesSectionProps = {
  view: AccountRulesView
  busy: boolean
  onCancel: (ruleId: string) => void
  onSettings: (
    patch: Partial<Pick<AccountRuleSettings, 'mail' | 'followLimits' | 'notify'>>
  ) => void
}

export function ClaudeChatAccountRulesSection({
  view,
  busy,
  onCancel,
  onSettings
}: ClaudeChatAccountRulesSectionProps): React.JSX.Element {
  const t = useTranslate()
  const last = view.events.at(-1)
  const labelOf = (id: string) => view.accounts.find((account) => account.id === id)?.label ?? id
  const locked = !view.canChange || busy
  return (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuLabel>{t('overhedge.chatAccount.rules', 'Rules')}</DropdownMenuLabel>
      {view.rules.length === 0 ? (
        <div className="px-2 pb-1 text-xs text-muted-foreground">
          {t(
            'overhedge.chatAccount.noRules',
            'No rules. Ask Claude, e.g. "switch to my other account at 18:00".'
          )}
        </div>
      ) : (
        view.rules.map((rule) => (
          <DropdownMenuItem
            key={rule.id}
            disabled={locked}
            className="items-start"
            title={t('overhedge.chatAccount.cancelRule', 'Cancel this rule')}
            onSelect={(event) => {
              event.preventDefault()
              onCancel(rule.id)
            }}
          >
            <span className="min-w-0 flex-1 text-xs">
              <span className="block">
                {describeAccountRule(rule, labelOf, formatAccountRuleLocalTime)}
              </span>
              {rule.nextAt ? (
                <span className="block text-2xs text-muted-foreground">
                  {t('overhedge.chatAccount.ruleNext', 'Next: {{value0}}', {
                    value0: formatAccountRuleLocalTime(rule.nextAt)
                  })}
                </span>
              ) : null}
              {rule.chatId === ACCOUNT_RULE_DEFAULT_CHAT ? (
                <span className="block text-2xs text-muted-foreground">
                  {t('overhedge.chatAccount.ruleDefault', 'Default for every chat on this host')}
                </span>
              ) : null}
            </span>
            <X className="mt-0.5 size-3 shrink-0 text-muted-foreground" aria-hidden />
          </DropdownMenuItem>
        ))
      )}
      {last ? (
        <div className="px-2 py-1 text-2xs text-muted-foreground">
          {last.ok
            ? t('overhedge.chatAccount.lastSwitch', 'Last switch {{value0}}: {{value1}}', {
                value0: formatAccountRuleLocalTime(last.at),
                value1: localizeAccountRuleTimes(last.reason)
              })
            : t('overhedge.chatAccount.lastRefusal', 'Not switched {{value0}}: {{value1}}', {
                value0: formatAccountRuleLocalTime(last.at),
                value1: localizeAccountRuleTimes(last.refusal ?? last.reason)
              })}
        </div>
      ) : null}
      <DropdownMenuSub>
        <DropdownMenuSubTrigger disabled={!view.canChange}>
          {t('overhedge.chatAccount.ruleSettings', 'Switch settings')}
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent className="w-72">
          <DropdownMenuLabel>
            {t('overhedge.chatAccount.followLimits', 'Move pinned chats on a limit')}
          </DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={view.settings.followLimits}
            onValueChange={(value) => onSettings({ followLimits: followLimitsOf(value) })}
          >
            <DropdownMenuRadioItem value="auto" disabled={locked}>
              {t('overhedge.chatAccount.followAuto', 'When automatic switching is on')}
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="on" disabled={locked}>
              {t('overhedge.chatAccount.followOn', 'Always')}
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="off" disabled={locked}>
              {t('overhedge.chatAccount.followOff', 'Only with a rule')}
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuLabel>
            {t('overhedge.chatAccount.mail', 'Mail chats on an automatic switch')}
          </DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={view.settings.mail}
            onValueChange={(value) => onSettings({ mail: mailOf(value) })}
          >
            <DropdownMenuRadioItem value="coordinators" disabled={locked}>
              {t('overhedge.chatAccount.mailCoordinators', 'Coordinators only')}
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="all" disabled={locked}>
              {t('overhedge.chatAccount.mailAll', 'Every chat')}
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="off" disabled={locked}>
              {t('overhedge.chatAccount.mailOff', 'Off')}
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuCheckboxItem
            checked={view.settings.notify}
            disabled={locked}
            onSelect={(event) => event.preventDefault()}
            onCheckedChange={(checked) => onSettings({ notify: checked === true })}
          >
            {t('overhedge.chatAccount.notify', 'Desktop notification on a switch')}
          </DropdownMenuCheckboxItem>
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    </>
  )
}

/** The pill's Rules section with its reads and writes; renders nothing on an older host. */
export function ClaudeChatAccountRules({
  target,
  chatId,
  open
}: {
  target: RuntimeClientTarget
  chatId: string
  open: boolean
}): React.JSX.Element | null {
  const [view, setView] = useState<AccountRulesView | null>(null)
  const [busy, setBusy] = useState(false)
  const load = useCallback(() => {
    void readAccountRules(target, { chatId }, { background: true }).then(
      (result) => setView(result.kind === 'ready' ? result.view : null),
      () => setView(null)
    )
  }, [target, chatId])
  useEffect(() => {
    if (open) {
      load()
    }
  }, [open, load])
  const run = useCallback(
    (write: () => Promise<unknown>) => {
      setBusy(true)
      void write()
        .catch((error: unknown) => {
          console.warn('[overhedge-account-rules] change failed', error)
        })
        .finally(() => {
          setBusy(false)
          load()
        })
    },
    [load]
  )
  if (!view) {
    return null
  }
  return (
    <ClaudeChatAccountRulesSection
      view={view}
      busy={busy}
      onCancel={(id) => run(() => removeAccountRules(target, [id]))}
      onSettings={(patch) => run(() => saveAccountRuleSettings(target, patch))}
    />
  )
}
