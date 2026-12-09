import { describe, expect, it } from 'vitest'
import type { Translate } from '@/i18n/use-translate'
import {
  claudeAccountRowDetail,
  claudeAccountShortName,
  claudeChatAccountOptions,
  claudeChatAccountPillView,
  claudeChatMoveFailureText,
  claudeChatMoveRequest,
  claudeChatMoveSuccessText,
  followHostDefaultLabel,
  type ClaudeChatAccountOption
} from './claude-chat-account-view-model'

// The English fallback with {{valueN}} filled in, as the catalog would render it.
const t: Translate = (_key, fallback, options) =>
  fallback.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => {
    const value: unknown = options
      ? Object.entries(options).find(([key]) => key === name)?.[1]
      : undefined
    return typeof value === 'string' || typeof value === 'number' ? String(value) : ''
  })

const TEAM: ClaudeChatAccountOption = {
  id: 'aaaa1111-team',
  label: 'team@example.com',
  shortId: 'aaaa1111'
}
const PERSONAL: ClaudeChatAccountOption = {
  id: 'bbbb2222-personal',
  label: 'me@example.com',
  shortId: 'bbbb2222',
  displayName: 'Personal'
}
const ACCOUNTS = [TEAM, PERSONAL]

describe('account names', () => {
  it('prefers the user name, else the part before @', () => {
    expect(claudeAccountShortName(PERSONAL)).toBe('Personal')
    expect(claudeAccountShortName(TEAM)).toBe('team')
    expect(claudeAccountShortName({ id: 'x', label: 'plain-id', shortId: 'x' })).toBe('plain-id')
  })

  it('details a named account by its email and same-named accounts by short id', () => {
    expect(claudeAccountRowDetail(PERSONAL, ACCOUNTS)).toBe('me@example.com')
    expect(claudeAccountRowDetail(TEAM, ACCOUNTS)).toBeUndefined()
    const twin = { ...TEAM, id: 'cccc3333-team', shortId: 'cccc3333' }
    expect(claudeAccountRowDetail(twin, [TEAM, twin])).toBe('cccc3333')
  })

  it('merges the names the host lists', () => {
    const merged = claudeChatAccountOptions(
      [{ id: TEAM.id, label: TEAM.label, shortId: TEAM.shortId }],
      new Map([[TEAM.id, 'Work']])
    )
    expect(merged[0].displayName).toBe('Work')
  })
})

describe('claudeChatAccountPillView', () => {
  it('hides without accounts or chat', () => {
    expect(
      claudeChatAccountPillView(t, [], { chatId: 'c', accountId: null, source: 'global' })
    ).toBeNull()
    expect(claudeChatAccountPillView(t, ACCOUNTS, null)).toBeNull()
  })

  it('says why: pinned, from coordinator, follows host default', () => {
    const pin = claudeChatAccountPillView(t, ACCOUNTS, {
      chatId: 'c',
      accountId: PERSONAL.id,
      source: 'pin'
    })
    expect(pin).toMatchObject({
      short: 'Personal',
      full: 'Personal',
      pinned: true,
      stale: false,
      switchesAtNextMessage: false,
      tooltip: ['Personal', 'Pinned to this chat']
    })
    expect(
      claudeChatAccountPillView(t, ACCOUNTS, {
        chatId: 'c',
        accountId: TEAM.id,
        source: 'coordinator'
      })?.sourceText
    ).toBe('From coordinator')
    const global = claudeChatAccountPillView(t, ACCOUNTS, {
      chatId: 'c',
      accountId: TEAM.id,
      source: 'global'
    })
    expect(global).toMatchObject({ short: 'team', full: 'team@example.com', pinned: false })
    expect(global?.sourceText).toBe('Follows host default')
  })

  it('names System default when the host default is no managed account', () => {
    expect(
      claudeChatAccountPillView(t, ACCOUNTS, { chatId: 'c', accountId: null, source: 'global' })
        ?.short
    ).toBe('System default')
  })

  it('warns about a pin to a removed account', () => {
    const view = claudeChatAccountPillView(t, ACCOUNTS, {
      chatId: 'c',
      accountId: TEAM.id,
      source: 'global',
      stalePinId: 'gone'
    })
    expect(view?.stale).toBe(true)
    expect(view?.tooltip[2]).toBe(
      'Pinned to a removed account; follows host default until you pick one'
    )
  })

  it('says the switch lands at the next message while the running account differs', () => {
    const view = claudeChatAccountPillView(t, ACCOUNTS, {
      chatId: 'c',
      accountId: PERSONAL.id,
      source: 'pin',
      runningAccountId: TEAM.id
    })
    expect(view?.switchesAtNextMessage).toBe(true)
    expect(view?.tooltip).toContain('Runs on team@example.com now; switches at next message')
    const systemNow = claudeChatAccountPillView(t, ACCOUNTS, {
      chatId: 'c',
      accountId: PERSONAL.id,
      source: 'pin',
      runningAccountId: null
    })
    expect(systemNow?.tooltip).toContain('Runs on System default now; switches at next message')
    const settled = claudeChatAccountPillView(t, ACCOUNTS, {
      chatId: 'c',
      accountId: PERSONAL.id,
      source: 'pin',
      runningAccountId: PERSONAL.id
    })
    expect(settled?.switchesAtNextMessage).toBe(false)
  })
})

describe('moves', () => {
  it('builds the same requests as /orca-account and /orca-migrate --with-workers', () => {
    expect(claudeChatMoveRequest({ kind: 'pin', accountId: 'a' }, 'c', false)).toEqual({
      to: 'a',
      chatIds: ['c']
    })
    expect(claudeChatMoveRequest({ kind: 'pin', accountId: 'a' }, 'c', true)).toEqual({
      to: 'a',
      withWorkersOf: ['c']
    })
    expect(claudeChatMoveRequest({ kind: 'unpin' }, 'c', false)).toEqual({
      unpin: true,
      chatIds: ['c']
    })
    expect(claudeChatMoveRequest({ kind: 'unpin' }, 'c', true)).toEqual({
      unpin: true,
      withWorkersOf: ['c']
    })
  })

  it('words the result', () => {
    const pin = { kind: 'pin', accountId: PERSONAL.id } as const
    expect(claudeChatMoveSuccessText(t, ACCOUNTS, pin, false)).toBe(
      'Chat moves to Personal at its next message'
    )
    expect(claudeChatMoveSuccessText(t, ACCOUNTS, pin, true)).toBe(
      'Coordinator and workers move to Personal at their next message'
    )
    expect(claudeChatMoveSuccessText(t, ACCOUNTS, pin, false, { resuming: true })).toBe(
      'Moved to Personal · continuing'
    )
    expect(claudeChatMoveSuccessText(t, ACCOUNTS, { kind: 'unpin' }, false)).toBe(
      'Chat follows host default from its next message'
    )
    expect(claudeChatMoveFailureText(['  skipped x: not a Claude chat', ''])).toBe(
      'skipped x: not a Claude chat'
    )
    expect(claudeChatMoveFailureText([])).toBeUndefined()
  })

  it('names the account Follow host default would use now', () => {
    expect(followHostDefaultLabel(t, ACCOUNTS, undefined)).toBe('Follow host default')
    expect(followHostDefaultLabel(t, ACCOUNTS, TEAM.id)).toBe(
      'Follow host default (now: team@example.com)'
    )
    expect(followHostDefaultLabel(t, ACCOUNTS, null)).toBe(
      'Follow host default (now: System default)'
    )
  })
})
