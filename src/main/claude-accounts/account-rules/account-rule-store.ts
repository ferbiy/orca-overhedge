// Overhedge: the account rules file beside chat-account-pins.json (ids only, no credentials). Read
// once, kept in memory, written whole and atomically after every change. See OVERHEDGE.md,
// "Account rules".
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import {
  DEFAULT_ACCOUNT_RULE_SETTINGS,
  type AccountRule,
  type AccountRuleSettings,
  type AccountSwitchEvent
} from '../../../shared/claude-accounts/claude-account-rules'

export const CLAUDE_ACCOUNT_RULES_FILE = 'chat-account-rules.json'
/** Switch events kept for the CLI, the pill and the desktop notifications. */
const KEPT_EVENTS = 200

export type AccountRulesState = {
  rules: AccountRule[]
  settings: AccountRuleSettings
  events: AccountSwitchEvent[]
  /** When Orca last restarted each chat's Claude for a switch; older session timers are gone. */
  restartedAt: Record<string, number>
}

function emptyState(): AccountRulesState {
  return {
    rules: [],
    settings: { ...DEFAULT_ACCOUNT_RULE_SETTINGS, allowedAccounts: [] },
    events: [],
    restartedAt: {}
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string' && !!v) : []
}

function parseTrigger(value: unknown): AccountRule['trigger'] | null {
  if (!isRecord(value)) {
    return null
  }
  if (
    value.kind === 'limit' &&
    (value.window === '5h' || value.window === 'weekly' || value.window === 'any')
  ) {
    return { kind: 'limit', window: value.window }
  }
  if (value.kind === 'time' && typeof value.at === 'number' && Number.isFinite(value.at)) {
    return { kind: 'time', at: value.at }
  }
  if (value.kind === 'cron' && typeof value.cron === 'string' && value.cron) {
    return {
      kind: 'cron',
      cron: value.cron,
      ...(typeof value.timezone === 'string' && value.timezone ? { timezone: value.timezone } : {})
    }
  }
  if (
    value.kind === 'usage' &&
    (value.window === '5h' || value.window === 'weekly') &&
    typeof value.percent === 'number' &&
    value.percent >= 1 &&
    value.percent <= 100
  ) {
    return { kind: 'usage', window: value.window, percent: value.percent }
  }
  return null
}

function parseRule(value: unknown): AccountRule | null {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.chatId !== 'string') {
    return null
  }
  const trigger = parseTrigger(value.trigger)
  const target = isRecord(value.target)
    ? value.target.kind === 'next'
      ? ({ kind: 'next' } as const)
      : value.target.kind === 'account' && typeof value.target.accountId === 'string'
        ? ({ kind: 'account', accountId: value.target.accountId } as const)
        : null
    : null
  if (!trigger || !target) {
    return null
  }
  const fallbacks = strings(value.fallbacks)
  return {
    id: value.id,
    chatId: value.chatId,
    trigger,
    target,
    ...(fallbacks.length ? { fallbacks } : {}),
    createdAt: typeof value.createdAt === 'number' ? value.createdAt : 0,
    ...(typeof value.lastFiredAt === 'number' ? { lastFiredAt: value.lastFiredAt } : {})
  }
}

function parseSettings(value: unknown): AccountRuleSettings {
  const settings: AccountRuleSettings = { ...DEFAULT_ACCOUNT_RULE_SETTINGS, allowedAccounts: [] }
  if (!isRecord(value)) {
    return settings
  }
  settings.allowedAccounts = strings(value.allowedAccounts)
  if (value.mail === 'off' || value.mail === 'coordinators' || value.mail === 'all') {
    settings.mail = value.mail
  }
  if (
    value.followLimits === 'auto' ||
    value.followLimits === 'on' ||
    value.followLimits === 'off'
  ) {
    settings.followLimits = value.followLimits
  }
  if (typeof value.notify === 'boolean') {
    settings.notify = value.notify
  }
  return settings
}

function parseEvent(value: unknown): AccountSwitchEvent | null {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    typeof value.at !== 'number' ||
    typeof value.chatId !== 'string' ||
    typeof value.to !== 'string'
  ) {
    return null
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the fields read by every consumer (id, at, chatId, to) are checked above; the rest are display text this host wrote.
  return value as AccountSwitchEvent
}

/** Null when the text is not a rules file this build can read. */
export function parseAccountRulesFile(text: string): AccountRulesState | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return null
  }
  if (!isRecord(parsed)) {
    return null
  }
  const restartedAt: Record<string, number> = {}
  if (isRecord(parsed.restartedAt)) {
    for (const [chatId, at] of Object.entries(parsed.restartedAt)) {
      if (typeof at === 'number') {
        restartedAt[chatId] = at
      }
    }
  }
  return {
    rules: (Array.isArray(parsed.rules) ? parsed.rules : []).flatMap((r) => parseRule(r) ?? []),
    settings: parseSettings(parsed.settings),
    events: (Array.isArray(parsed.events) ? parsed.events : []).flatMap((e) => parseEvent(e) ?? []),
    restartedAt
  }
}

export class AccountRuleStore {
  private state: AccountRulesState | null = null
  private loading: Promise<AccountRulesState> | null = null
  private writing: Promise<void> = Promise.resolve()

  constructor(readonly path: string) {}

  async read(): Promise<AccountRulesState> {
    if (this.state) {
      return this.state
    }
    this.loading ??= readFile(this.path, 'utf8').then(
      async (text) => {
        const parsed = parseAccountRulesFile(text)
        if (!parsed) {
          // Never lose a file this build cannot read: keep a copy and start over.
          await rename(this.path, `${this.path}.corrupt-${Date.now()}`).catch(() => {})
        }
        return parsed ?? emptyState()
      },
      () => emptyState()
    )
    const state = await this.loading
    this.state ??= state
    return this.state
  }

  /** One read-modify-write, in call order; the file is replaced atomically. */
  async update<T>(change: (state: AccountRulesState) => T): Promise<T> {
    const state = await this.read()
    const result = change(state)
    state.events = state.events.slice(-KEPT_EVENTS)
    const text = `${JSON.stringify({ version: 1, ...state }, null, 2)}\n`
    const write = this.writing.then(async () => {
      await mkdir(dirname(this.path), { recursive: true, mode: 0o700 })
      const staged = `${this.path}.${randomUUID()}.orca-tmp`
      try {
        await writeFile(staged, text, { mode: 0o600 })
        await rename(staged, this.path)
      } finally {
        await rm(staged, { force: true })
      }
    })
    this.writing = write.catch(() => {})
    await write
    return result
  }
}

const byPath = new Map<string, AccountRuleStore>()

/** Rules live beside the pins (`<userData>/claude-profiles`). */
export function accountRuleStoreFor(router: { pointerPath: string }): AccountRuleStore {
  const path = join(dirname(router.pointerPath), CLAUDE_ACCOUNT_RULES_FILE)
  let store = byPath.get(path)
  if (!store) {
    store = new AccountRuleStore(path)
    byPath.set(path, store)
  }
  return store
}
