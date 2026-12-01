import { describe, expect, it } from 'vitest'
import type { AgentJournalRenderItem } from '../../../../../shared/agent-session/journal/agent-session-journal-types'
import type { OverhedgeRemoteControlAnswer } from '../../../../../shared/rpc-contract/overhedge-remote-control-params'
import {
  isMethodNotFound,
  latestRemoteControlRowKey,
  remoteControlAccount,
  remoteControlDot,
  remoteControlDotClass,
  remoteControlError,
  remoteControlInitialName,
  remoteControlNameEditable,
  remoteControlPhase,
  remoteControlSwitch,
  remoteControlUrl,
  type RemoteControlView
} from './remote-control-view-model'

const answer = (value: OverhedgeRemoteControlAnswer): RemoteControlView => ({
  kind: 'answer',
  answer: value
})

describe('remote control view model', () => {
  it('maps every state to a dot', () => {
    expect(remoteControlDot({ kind: 'loading' })).toBe('off')
    expect(remoteControlDot({ kind: 'unreachable', error: 'x' })).toBe('error')
    expect(remoteControlDot(answer({ state: 'on', url: 'u' }))).toBe('on')
    expect(remoteControlDot(answer({ state: 'starting', pending: 'off' }))).toBe('starting')
    expect(remoteControlDot(answer({ state: 'error', error: 'e' }))).toBe('error')
    expect(remoteControlDot(answer({ state: 'off' }))).toBe('off')
    expect(remoteControlDot(answer({ state: 'no-child' }))).toBe('off')
    expect(remoteControlDot(answer({ state: 'no-child', wanted: true }))).toBe('starting')
    expect(remoteControlDotClass('on')).toBe('bg-emerald-500')
    expect(remoteControlDotClass('error')).toBe('bg-destructive')
  })

  it('shows the switch where the chat is going and locks it while a toggle runs', () => {
    expect(remoteControlSwitch(answer({ state: 'off' }), false)).toEqual({
      checked: false,
      pending: false,
      disabled: false
    })
    expect(remoteControlSwitch(answer({ state: 'off' }), true)).toEqual({
      checked: false,
      pending: true,
      disabled: true
    })
    expect(remoteControlSwitch(answer({ state: 'starting', pending: 'on' }), false)).toEqual({
      checked: true,
      pending: true,
      disabled: true
    })
    expect(remoteControlSwitch(answer({ state: 'starting', pending: 'off' }), false)).toEqual({
      checked: false,
      pending: true,
      disabled: true
    })
    expect(remoteControlSwitch(answer({ state: 'on' }), false).checked).toBe(true)
    expect(remoteControlSwitch(answer({ state: 'no-child', wanted: true }), false)).toEqual({
      checked: true,
      pending: false,
      disabled: true
    })
    expect(remoteControlSwitch({ kind: 'unreachable', error: 'x' }, false).disabled).toBe(true)
  })

  it('edits the name only while off, prefilled with the running name or the chat title', () => {
    expect(remoteControlNameEditable(answer({ state: 'off' }))).toBe(true)
    expect(remoteControlNameEditable(answer({ state: 'error', error: 'e' }))).toBe(true)
    expect(remoteControlNameEditable(answer({ state: 'on' }))).toBe(false)
    expect(remoteControlNameEditable({ kind: 'loading' })).toBe(false)
    expect(remoteControlInitialName(answer({ state: 'off' }), '  Fix login ')).toBe('Fix login')
    expect(remoteControlInitialName(answer({ state: 'on', name: 'Mine' }), 'Title')).toBe('Mine')
    expect(remoteControlInitialName({ kind: 'loading' }, null)).toBe('')
  })

  it('reads the link, account and error', () => {
    expect(remoteControlUrl(answer({ state: 'on', url: 'https://claude.ai/code/x' }))).toBe(
      'https://claude.ai/code/x'
    )
    expect(remoteControlUrl(answer({ state: 'on' }))).toBeNull()
    expect(remoteControlUrl(answer({ state: 'off' }))).toBeNull()
    expect(remoteControlAccount(answer({ state: 'off', account: 'a@b' }))).toBe('a@b')
    expect(remoteControlAccount({ kind: 'loading' })).toBeNull()
    expect(remoteControlError(answer({ state: 'error', error: 'boom' }))).toBe('boom')
    expect(remoteControlError({ kind: 'unreachable', error: 'offline' })).toBe('offline')
    expect(remoteControlError(answer({ state: 'on' }))).toBeNull()
  })

  it('names the popover phase', () => {
    expect(remoteControlPhase({ kind: 'loading' })).toBe('loading')
    expect(remoteControlPhase({ kind: 'unreachable', error: 'x' })).toBe('unreachable')
    expect(remoteControlPhase(answer({ state: 'starting', pending: 'on' }))).toBe('turning-on')
    expect(remoteControlPhase(answer({ state: 'starting', pending: 'off' }))).toBe('turning-off')
    expect(remoteControlPhase(answer({ state: 'no-child' }))).toBe('no-child')
    expect(remoteControlPhase(answer({ state: 'no-child', wanted: true }))).toBe('no-child-wanted')
    expect(remoteControlPhase(answer({ state: 'on' }))).toBe('on')
    expect(remoteControlPhase(answer({ state: 'error', error: 'e' }))).toBe('error')
  })

  it('keys the newest Remote Control status row, revisions included', () => {
    type Row = Pick<AgentJournalRenderItem, 'itemId' | 'revision' | 'body'>
    const row = (itemId: string, revision: number, text: string): Row => ({
      itemId,
      revision,
      body: { kind: 'status', text }
    })
    const message: Row = {
      itemId: 'm',
      revision: 1,
      body: { kind: 'message', role: 'user', blocks: [{ type: 'text', text: 'Remote Control' }] }
    }
    expect(latestRemoteControlRowKey([])).toBeNull()
    expect(latestRemoteControlRowKey([message])).toBeNull()
    const items = [
      row('a', 1, 'Turning Remote Control on…'),
      row('b', 3, 'Remote Control is off for this chat.'),
      row('c', 1, 'Other status')
    ]
    expect(latestRemoteControlRowKey(items)).toBe('b:3')
    expect(latestRemoteControlRowKey(items.slice(0, 1))).toBe('a:1')
  })

  it('recognises an old host by method_not_found', () => {
    expect(isMethodNotFound({ code: 'method_not_found' })).toBe(true)
    expect(isMethodNotFound(new Error('method_not_found'))).toBe(false)
    expect(isMethodNotFound(null)).toBe(false)
  })
})
