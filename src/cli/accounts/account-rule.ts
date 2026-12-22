// Overhedge: `orca account rule ...`, thin clients of the `accounts.claudeAccountRule*` methods.
// See OVERHEDGE.md, "Account rules".
import { REPEATED_FLAG_SEPARATOR } from '../arguments/args'
import type { CommandHandler, HandlerContext } from '../dispatch/dispatch'
import { printResult } from '../output/command-result-output'
import { RuntimeClientError } from '../runtime/connection/types'
import { rejectRemoteSelectionFlags } from '../dispatch/remote-selection-flag-rejection'
import {
  describeAccountRule,
  formatAccountRuleLocalTime,
  localizeAccountRuleTimes,
  type AccountRulesView,
  type AccountRuleTrigger
} from '../../shared/claude-accounts/claude-account-rules'

type Lines = { ok: boolean; lines: string[] }

function local(ctx: HandlerContext, command: string): void {
  rejectRemoteSelectionFlags(
    ctx.flags,
    `\`${command}\`. Run it on the host whose chats you want to manage.`
  )
}

function value(ctx: HandlerContext, name: string): string | undefined {
  const raw = ctx.flags.get(name)
  if (raw === undefined) {
    return undefined
  }
  if (typeof raw !== 'string' || !raw) {
    throw new RuntimeClientError('invalid_argument', `--${name} needs a value.`)
  }
  return raw
}

function list(ctx: HandlerContext, name: string): string[] | undefined {
  const raw = value(ctx, name)
  return raw
    ?.split(REPEATED_FLAG_SEPARATOR)
    .flatMap((part) => part.split(','))
    .map((part) => part.trim())
    .filter(Boolean)
}

/** `+30m`, `14:00` (the next one on this computer's clock) or an ISO time. */
export function parseRuleTime(text: string, now: number): number | null {
  const delay = /^\+(\d+)\s*(m|min|h|d)$/i.exec(text.trim())
  if (delay) {
    const unit = delay[2].toLowerCase()
    const ms = unit === 'd' ? 86_400_000 : unit === 'h' ? 3_600_000 : 60_000
    return now + Number(delay[1]) * ms
  }
  const clock = /^(\d{1,2}):(\d{2})$/.exec(text.trim())
  if (clock) {
    const hours = Number(clock[1])
    const minutes = Number(clock[2])
    if (hours > 23 || minutes > 59) {
      return null
    }
    const at = new Date(now)
    at.setHours(hours, minutes, 0, 0)
    return at.getTime() <= now ? at.getTime() + 86_400_000 : at.getTime()
  }
  const parsed = Date.parse(text)
  return Number.isFinite(parsed) ? parsed : null
}

export function parseRuleTrigger(
  flags: { onLimit?: string; at?: string; cron?: string; atUsage?: string },
  now: number
): AccountRuleTrigger {
  const given = [flags.onLimit, flags.at, flags.cron, flags.atUsage].filter((v) => v !== undefined)
  if (given.length !== 1) {
    throw new RuntimeClientError(
      'invalid_argument',
      'Give exactly one of --on-limit, --at, --cron or --at-usage.'
    )
  }
  if (flags.onLimit !== undefined) {
    const window = flags.onLimit.toLowerCase()
    if (window !== '5h' && window !== 'weekly' && window !== 'any') {
      throw new RuntimeClientError('invalid_argument', '--on-limit takes 5h, weekly or any.')
    }
    return { kind: 'limit', window }
  }
  if (flags.at !== undefined) {
    const at = parseRuleTime(flags.at, now)
    if (at === null) {
      throw new RuntimeClientError(
        'invalid_argument',
        '--at takes an ISO time (2026-12-21T14:00Z), a clock time (14:00) or a delay (+30m, +2h).'
      )
    }
    return { kind: 'time', at }
  }
  if (flags.cron !== undefined) {
    return { kind: 'cron', cron: flags.cron.trim() }
  }
  const usage = /^(5h|weekly):(\d{1,3})%?$/i.exec(flags.atUsage?.trim() ?? '')
  const percent = usage ? Number(usage[2]) : Number.NaN
  if (!usage || percent < 1 || percent > 100) {
    throw new RuntimeClientError(
      'invalid_argument',
      '--at-usage takes 5h:<percent> or weekly:<percent> (1 to 100).'
    )
  }
  return { kind: 'usage', window: usage[1].toLowerCase() === '5h' ? '5h' : 'weekly', percent }
}

async function addRule(ctx: HandlerContext): Promise<void> {
  local(ctx, 'orca account rule add')
  const chatId = value(ctx, 'chat')
  const to = value(ctx, 'to')
  if (!chatId || !to) {
    throw new RuntimeClientError(
      'invalid_argument',
      'Pass --chat <id|default> and --to <account|next>.'
    )
  }
  const trigger = parseRuleTrigger(
    {
      onLimit: value(ctx, 'on-limit'),
      at: value(ctx, 'at'),
      cron: value(ctx, 'cron'),
      atUsage: value(ctx, 'at-usage')
    },
    Date.now()
  )
  const fallbacks = list(ctx, 'then')
  const result = await ctx.client.call<Lines>('accounts.claudeAccountRuleAdd', {
    chatId,
    trigger,
    to,
    ...(fallbacks?.length ? { fallbacks } : {}),
    ...(trigger.kind === 'limit' || trigger.kind === 'usage' ? { replace: true } : {})
  })
  printResult(result, ctx.json, (v) => localizeAccountRuleTimes(v.lines.join('\n')))
  if (!result.result.ok) {
    process.exitCode = 1
  }
}

function formatView(view: AccountRulesView): string {
  const lines: string[] = []
  const labelOf = (id: string | null) =>
    view.accounts.find((a) => a.id === id)?.label ?? id ?? 'System default'
  lines.push(view.rules.length ? 'Rules:' : 'No account rules.')
  for (const rule of view.rules) {
    const next = rule.nextAt ? `  next ${formatAccountRuleLocalTime(rule.nextAt)}` : ''
    const description = describeAccountRule(rule, labelOf, formatAccountRuleLocalTime)
    lines.push(
      `  ${rule.id}  ${rule.chatId === 'default' ? '' : `${rule.chatId}  `}${description}${next}`
    )
  }
  const s = view.settings
  lines.push(
    '',
    `Settings: allowed ${s.allowedAccounts.length ? s.allowedAccounts.join(', ') : 'any account'}; mail ${s.mail}; follow limits ${s.followLimits}; notify ${s.notify ? 'on' : 'off'}.`
  )
  const recent = view.events.slice(-10)
  if (recent.length) {
    lines.push('', 'Recent switches:')
    for (const event of recent) {
      const label = labelOf
      lines.push(
        `  ${formatAccountRuleLocalTime(event.at)}  ${event.chatName ?? event.chatId}: ${event.ok ? `${label(event.from)} -> ${label(event.to)}` : `stayed (${event.refusal ?? 'refused'})`}; ${event.reason}`
      )
    }
  }
  return localizeAccountRuleTimes(lines.join('\n'))
}

async function listRules(ctx: HandlerContext): Promise<void> {
  local(ctx, 'orca account rule list')
  const chatId = value(ctx, 'chat')
  const result = await ctx.client.call<AccountRulesView>(
    'accounts.claudeAccountRules',
    chatId ? { chatId } : {}
  )
  printResult(result, ctx.json, formatView)
}

async function removeRules(ctx: HandlerContext): Promise<void> {
  local(ctx, 'orca account rule rm')
  const ids = list(ctx, 'id')
  const chatId = value(ctx, 'chat')
  if (!ids?.length && !chatId) {
    throw new RuntimeClientError('invalid_argument', 'Pass --id <rule-id> or --chat <id>.')
  }
  const result = await ctx.client.call<Lines>('accounts.claudeAccountRuleRemove', {
    ...(ids?.length ? { ids } : {}),
    ...(chatId ? { chatId } : {})
  })
  printResult(result, ctx.json, (v) => v.lines.join('\n'))
  if (!result.result.ok) {
    process.exitCode = 1
  }
}

function onOff(raw: string | undefined, name: string): boolean | undefined {
  if (raw === undefined) {
    return undefined
  }
  if (raw !== 'on' && raw !== 'off') {
    throw new RuntimeClientError('invalid_argument', `--${name} takes on or off.`)
  }
  return raw === 'on'
}

function oneOf<T extends string>(
  raw: string | undefined,
  name: string,
  values: readonly T[]
): T | undefined {
  if (raw === undefined) {
    return undefined
  }
  const found = values.find((v) => v === raw)
  if (!found) {
    throw new RuntimeClientError('invalid_argument', `--${name} takes ${values.join(', ')}.`)
  }
  return found
}

async function ruleSettings(ctx: HandlerContext): Promise<void> {
  local(ctx, 'orca account rule settings')
  const allowed = list(ctx, 'allowed')
  const mail = oneOf(value(ctx, 'mail'), 'mail', ['off', 'coordinators', 'all'] as const)
  const followLimits = oneOf(value(ctx, 'follow-limits'), 'follow-limits', [
    'auto',
    'on',
    'off'
  ] as const)
  const notify = onOff(value(ctx, 'notify'), 'notify')
  if (allowed || mail || followLimits || notify !== undefined) {
    const changed = await ctx.client.call<Lines>('accounts.claudeAccountRuleSettings', {
      ...(allowed
        ? { allowedAccounts: allowed.length === 1 && allowed[0] === 'any' ? [] : allowed }
        : {}),
      ...(mail ? { mail } : {}),
      ...(followLimits ? { followLimits } : {}),
      ...(notify !== undefined ? { notify } : {})
    })
    if (!changed.result.ok) {
      printResult(changed, ctx.json, (v) => v.lines.join('\n'))
      process.exitCode = 1
      return
    }
  }
  const view = await ctx.client.call<AccountRulesView>('accounts.claudeAccountRules', {})
  printResult(view, ctx.json, (v) => {
    const s = v.settings
    const label = (id: string) => v.accounts.find((a) => a.id === id)?.label ?? id
    return [
      `Allowed accounts: ${s.allowedAccounts.length ? s.allowedAccounts.map(label).join(', ') : 'any'}`,
      `Mail on automatic switch: ${s.mail}`,
      `Pinned chats follow limits: ${s.followLimits}`,
      `Desktop notification: ${s.notify ? 'on' : 'off'}`
    ].join('\n')
  })
}

export const ACCOUNT_RULE_HANDLERS: Record<string, CommandHandler> = {
  'account rule add': addRule,
  'account rule list': listRules,
  'account rule rm': removeRules,
  'account rule settings': ruleSettings
}
