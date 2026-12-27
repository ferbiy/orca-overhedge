// Overhedge: rules that move a Claude chat to another managed account by themselves (on a usage
// limit, at a time, or at a usage level), their settings and the switch log. Shared by the main
// engine, the `orca account rule` CLI and the account pill. See OVERHEDGE.md, "Account rules".

/** The rule scope that applies to every Claude chat on the host without a rule of its own. */
export const ACCOUNT_RULE_DEFAULT_CHAT = 'default'

export type AccountRuleLimitWindow = '5h' | 'weekly' | 'any'
export type AccountRuleUsageWindow = '5h' | 'weekly'

export type AccountRuleTrigger =
  | { kind: 'limit'; window: AccountRuleLimitWindow }
  /** Once, at an epoch ms. */
  | { kind: 'time'; at: number }
  /** Repeating: a 5-field cron on this host's clock (or `timezone`). */
  | { kind: 'cron'; cron: string; timezone?: string }
  | { kind: 'usage'; window: AccountRuleUsageWindow; percent: number }

/** `next`: the next account in the host's account order that can take the chat. */
export type AccountRuleTarget = { kind: 'account'; accountId: string } | { kind: 'next' }

export type AccountRule = {
  id: string
  /** A canonical chat id, `terminal:<pane>`, or `default`. */
  chatId: string
  trigger: AccountRuleTrigger
  target: AccountRuleTarget
  /** Accounts tried after the target, in this order. */
  fallbacks?: string[]
  createdAt: number
  /** Last time the rule moved its chat (or, for `default`, any chat). */
  lastFiredAt?: number
}

export type AccountRuleMail = 'off' | 'coordinators' | 'all'
/** `auto`: pinned chats without a rule move on a limit when the host's automatic switching is on. */
export type AccountRuleFollowLimits = 'auto' | 'on' | 'off'

export type AccountRuleSettings = {
  /** Only these accounts may receive a chat; empty means every managed account. */
  allowedAccounts: string[]
  /** Agent mail to a chat that was switched automatically. */
  mail: AccountRuleMail
  followLimits: AccountRuleFollowLimits
  /** A desktop notification per switch. */
  notify: boolean
}

export const DEFAULT_ACCOUNT_RULE_SETTINGS: AccountRuleSettings = {
  allowedAccounts: [],
  mail: 'coordinators',
  followLimits: 'auto',
  notify: true
}

export type AccountSwitchTriggerKind = 'limit' | 'time' | 'usage' | 'manual'

export type AccountSwitchEvent = {
  id: string
  at: number
  chatId: string
  /** The chat's name when Orca knows it. */
  chatName?: string
  from: string | null
  to: string
  trigger: AccountSwitchTriggerKind
  /** Plain words: why it moved. */
  reason: string
  ok: boolean
  /** Why nothing moved, when `ok` is false. */
  refusal?: string
  timersReplayed?: number
  timersLost?: number
}

export type AccountRuleRow = AccountRule & { description: string; nextAt?: number }

export type AccountRulesView = {
  rules: AccountRuleRow[]
  settings: AccountRuleSettings
  events: AccountSwitchEvent[]
  accounts: { id: string; label: string }[]
  /** Whether this caller may add, cancel or change rules. */
  canChange: boolean
}

const WINDOW_WORDS: Record<AccountRuleLimitWindow, string> = {
  '5h': '5-hour',
  weekly: 'weekly',
  any: 'any'
}

function twoDigits(value: number): string {
  return String(value).padStart(2, '0')
}

/** `2026-12-21 14:05 UTC`: one clock for the CLI, the chat line and mail. */
export function formatAccountRuleTime(at: number): string {
  const d = new Date(at)
  return `${d.getUTCFullYear()}-${twoDigits(d.getUTCMonth() + 1)}-${twoDigits(d.getUTCDate())} ${twoDigits(d.getUTCHours())}:${twoDigits(d.getUTCMinutes())} UTC`
}

/** `2026-12-21 16:05 (Europe/Kyiv)`: the viewer's own clock, for the pill and plain CLI output. */
export function formatAccountRuleLocalTime(at: number): string {
  const d = new Date(at)
  let zone = ''
  try {
    zone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? ''
  } catch {
    zone = ''
  }
  return `${d.getFullYear()}-${twoDigits(d.getMonth() + 1)}-${twoDigits(d.getDate())} ${twoDigits(d.getHours())}:${twoDigits(d.getMinutes())}${zone ? ` (${zone})` : ''}`
}

/** Host text with `YYYY-MM-DD HH:MM UTC` times, in the viewer's own clock (plain CLI output). */
export function localizeAccountRuleTimes(text: string): string {
  return text.replace(/\b(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}) UTC\b/g, (_, y, mo, d, h, mi) =>
    formatAccountRuleLocalTime(
      Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi))
    )
  )
}

/** `in 2h 05m`: a time that reads the same in every time zone (chat lines and mail). */
export function formatAccountRuleIn(at: number, now: number): string {
  const minutes = Math.max(0, Math.round((at - now) / 60_000))
  if (minutes < 60) {
    return `in ${minutes}m`
  }
  const hours = Math.floor(minutes / 60)
  return hours < 48
    ? `in ${hours}h ${twoDigits(minutes % 60)}m`
    : `in ${Math.floor(hours / 24)}d ${hours % 24}h`
}

export function describeAccountRuleTrigger(
  trigger: AccountRuleTrigger,
  formatTime: (at: number) => string = formatAccountRuleTime
): string {
  switch (trigger.kind) {
    case 'limit':
      return trigger.window === 'any'
        ? 'on a usage limit'
        : `on a ${WINDOW_WORDS[trigger.window]} limit`
    case 'time':
      return `at ${formatTime(trigger.at)}`
    case 'cron':
      return `on cron "${trigger.cron}"${trigger.timezone ? ` (${trigger.timezone})` : ''}`
    case 'usage':
      return `when ${WINDOW_WORDS[trigger.window]} usage reaches ${trigger.percent}%`
  }
}

export function describeAccountRule(
  rule: Pick<AccountRule, 'trigger' | 'target' | 'fallbacks' | 'chatId'>,
  labelOf: (accountId: string) => string,
  formatTime: (at: number) => string = formatAccountRuleTime
): string {
  const target = rule.target.kind === 'next' ? 'the next account' : labelOf(rule.target.accountId)
  const then = rule.fallbacks?.length ? `, then ${rule.fallbacks.map(labelOf).join(', ')}` : ''
  const scope = rule.chatId === ACCOUNT_RULE_DEFAULT_CHAT ? 'Every chat: ' : ''
  return `${scope}${describeAccountRuleTrigger(rule.trigger, formatTime)}, move to ${target}${then}`
}

/** Whether a limit rule covers a limit in `window` (`session` is the 5-hour one). */
export function accountRuleLimitCovers(
  rule: AccountRuleLimitWindow,
  window: 'session' | 'weekly' | 'weeklyModel' | 'credits' | undefined
): boolean {
  if (rule === 'any') {
    return true
  }
  if (rule === '5h') {
    return window === 'session' || window === undefined
  }
  return window === 'weekly' || window === 'weeklyModel'
}
