// Overhedge: `orca account rule add|list|rm|settings` and the account pill's Rules section.
// Reads need `workspace`; every change needs `accounts-admin`, which no teammate or team access
// key ever has (`not-shared`, and refused in each method's `callers`). See OVERHEDGE.md,
// "Account rules".
import { randomUUID } from 'node:crypto'
import { defineMethod } from '../../core'
import {
  ClaudeAccountRuleAddParams,
  ClaudeAccountRuleRemoveParams,
  ClaudeAccountRuleSettingsParams,
  ClaudeAccountRulesParams
} from '../../../../../shared/rpc-contract/claude-account-rules-params'
import {
  ACCOUNT_RULE_DEFAULT_CHAT,
  DEFAULT_ACCOUNT_RULE_SETTINGS,
  describeAccountRule,
  formatAccountRuleTime,
  type AccountRule,
  type AccountRulesView
} from '../../../../../shared/claude-accounts/claude-account-rules'
import { isRunnableAutomationCronSchedule } from '../../../../../shared/automations/scheduling/automation-schedule-parsing'
import { getClaudeProfileRouter } from '../../../../claude-accounts/profiles/routing/claude-profile-installed-router'
import { resolveClaudeMigrationTarget } from '../../../../claude-accounts/chat-pins/claude-chat-account-migration'
import {
  canonicalClaudeChatId,
  claudeAccountLabel
} from '../../../../claude-accounts/chat-pins/claude-chat-account-pins'
import { accountRuleStoreFor } from '../../../../claude-accounts/account-rules/account-rule-store'
import { accountRulesEngine } from '../../../../claude-accounts/account-rules/account-rules-engine'
import {
  ACCOUNT_RULE_CHANGE_METHOD,
  canChange,
  chatIdOf,
  labels,
  nextAt,
  NONE,
  NOT_AVAILABLE,
  viewOf
} from './claude-account-rules-rpc-support'

const METHODS = [
  defineMethod({
    name: 'accounts.claudeAccountRules',
    permission: 'workspace',
    callers: { phone: 'refused', teammate: 'refused' },
    share: 'not-shared',
    params: ClaudeAccountRulesParams,
    handler: async (params, ctx): Promise<AccountRulesView> => {
      const router = getClaudeProfileRouter()
      if (!router) {
        return {
          rules: [],
          settings: { ...DEFAULT_ACCOUNT_RULE_SETTINGS, allowedAccounts: [] },
          events: [],
          accounts: [],
          canChange: false
        }
      }
      const state = await accountRuleStoreFor(router).read()
      const { accounts, labelOf } = labels()
      const chatId = params.chatId ? (chatIdOf(params.chatId, ctx) ?? params.chatId) : null
      const rules = chatId
        ? state.rules.filter(
            (rule) => rule.chatId === chatId || rule.chatId === ACCOUNT_RULE_DEFAULT_CHAT
          )
        : state.rules
      const since = params.eventsSince ?? 0
      return {
        rules: viewOf(rules, labelOf, Date.now()),
        settings: state.settings,
        events: state.events.filter(
          (event) =>
            event.at > since &&
            (!chatId || event.chatId === chatId || canonicalClaudeChatId(event.chatId) === chatId)
        ),
        accounts: accounts.map((account) => ({
          id: account.id,
          label: claudeAccountLabel(account)
        })),
        canChange: canChange(ctx)
      }
    }
  }),
  defineMethod({
    name: ACCOUNT_RULE_CHANGE_METHOD,
    permission: 'accounts-admin',
    callers: { phone: 'refused', teammate: 'refused' },
    share: 'not-shared',
    params: ClaudeAccountRuleAddParams,
    handler: async (params, ctx) => {
      const router = getClaudeProfileRouter()
      const { accounts, labelOf } = labels()
      if (!router || accounts.length === 0) {
        return { ok: false, lines: [NOT_AVAILABLE] }
      }
      const chatId = chatIdOf(params.chatId, ctx)
      if (!chatId) {
        return {
          ok: false,
          lines: [
            `${params.chatId} is not a Claude chat or terminal on this host; nothing changed.`
          ]
        }
      }
      const now = Date.now()
      const { trigger } = params
      if (chatId === ACCOUNT_RULE_DEFAULT_CHAT && trigger.kind !== 'limit') {
        return {
          ok: false,
          lines: [
            'A default rule (for every chat) can only be an on-limit rule; give time and usage rules a --chat.'
          ]
        }
      }
      if (trigger.kind === 'time' && trigger.at <= now) {
        return { ok: false, lines: ['That time has passed; nothing changed.'] }
      }
      if (trigger.kind === 'cron' && !isRunnableAutomationCronSchedule(trigger.cron)) {
        return {
          ok: false,
          lines: [
            `"${trigger.cron}" is not a cron schedule Orca can run (5 fields: minute hour day month weekday).`
          ]
        }
      }
      const resolve = (name: string) => {
        const found = resolveClaudeMigrationTarget(accounts, name)
        return found.ok ? found.account.id : found.message
      }
      const target =
        params.to === 'next'
          ? ({ kind: 'next' } as const)
          : ({ kind: 'account', accountId: resolve(params.to) } as const)
      const fallbacks = (params.fallbacks ?? []).map(resolve)
      const bad = [...(target.kind === 'account' ? [target.accountId] : []), ...fallbacks].find(
        (id) => !accounts.some((account) => account.id === id)
      )
      if (bad) {
        return { ok: false, lines: [bad] }
      }
      const rule: AccountRule = {
        id: randomUUID().slice(0, 8),
        chatId,
        trigger,
        target,
        ...(fallbacks.length ? { fallbacks } : {}),
        createdAt: now
      }
      const replaced = await accountRuleStoreFor(router).update((state) => {
        const before = state.rules.length
        if (params.replace === true) {
          state.rules = state.rules.filter(
            (entry) => entry.chatId !== chatId || entry.trigger.kind !== trigger.kind
          )
        }
        state.rules.push(rule)
        return before - (state.rules.length - 1)
      })
      const lines = [
        `Added rule ${rule.id}: ${describeAccountRule(rule, labelOf)}${chatId === ACCOUNT_RULE_DEFAULT_CHAT ? '' : ` (chat ${chatId})`}.`
      ]
      if (replaced > 0) {
        lines.push(`Replaced ${replaced} earlier rule(s) of this chat with the same trigger.`)
      }
      if (chatId !== ACCOUNT_RULE_DEFAULT_CHAT) {
        const preview = await accountRulesEngine().previewTarget(
          chatId,
          target,
          fallbacks.length ? fallbacks : undefined
        )
        lines.push(
          preview.ok
            ? `If it fired now, the chat would move to ${labelOf(preview.accountId)}.`
            : `If it fired now, the chat would stay: ${preview.reason}`
        )
      }
      const next = nextAt(rule, now)
      if (next !== undefined) {
        lines.push(`Next: ${formatAccountRuleTime(next)}.`)
      }
      return { ok: true, lines, rule: viewOf([rule], labelOf, now)[0] }
    }
  }),
  defineMethod({
    name: 'accounts.claudeAccountRuleRemove',
    permission: 'accounts-admin',
    callers: { phone: 'refused', teammate: 'refused' },
    share: 'not-shared',
    params: ClaudeAccountRuleRemoveParams,
    handler: async (params, ctx) => {
      const router = getClaudeProfileRouter()
      if (!router) {
        return { ok: false, lines: [NOT_AVAILABLE], removed: NONE }
      }
      if (!params.ids?.length && !params.chatId) {
        return {
          ok: false,
          lines: ['Name rules with --id, or every rule of a chat with --chat.'],
          removed: NONE
        }
      }
      const chatId = params.chatId ? (chatIdOf(params.chatId, ctx) ?? params.chatId) : null
      const ids = new Set(params.ids ?? [])
      const removed = await accountRuleStoreFor(router).update((state) => {
        const gone = state.rules.filter((rule) => ids.has(rule.id) || rule.chatId === chatId)
        state.rules = state.rules.filter((rule) => !gone.includes(rule))
        return gone.map((rule) => rule.id)
      })
      return {
        ok: removed.length > 0,
        lines: [
          removed.length
            ? `Removed ${removed.length} rule(s): ${removed.join(', ')}.`
            : 'No such rule; nothing changed.'
        ],
        removed
      }
    }
  }),
  defineMethod({
    name: 'accounts.claudeAccountRuleSettings',
    permission: 'accounts-admin',
    callers: { phone: 'refused', teammate: 'refused' },
    share: 'not-shared',
    params: ClaudeAccountRuleSettingsParams,
    handler: async (params) => {
      const router = getClaudeProfileRouter()
      const { accounts } = labels()
      if (!router) {
        return { ok: false, lines: [NOT_AVAILABLE] }
      }
      const allowed: string[] = []
      for (const name of params.allowedAccounts ?? []) {
        const found = resolveClaudeMigrationTarget(accounts, name)
        if (!found.ok) {
          return { ok: false, lines: [found.message] }
        }
        allowed.push(found.account.id)
      }
      const settings = await accountRuleStoreFor(router).update((state) => {
        if (params.allowedAccounts) {
          state.settings.allowedAccounts = allowed
        }
        if (params.mail) {
          state.settings.mail = params.mail
        }
        if (params.followLimits) {
          state.settings.followLimits = params.followLimits
        }
        if (params.notify !== undefined) {
          state.settings.notify = params.notify
        }
        return { ...state.settings }
      })
      return { ok: true, lines: [], settings }
    }
  })
]

export const CLAUDE_ACCOUNT_RULE_METHODS = METHODS
