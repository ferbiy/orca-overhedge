import { describe, expect, it } from 'vitest'
import type { ClaudeMigrationPlanRow } from '../../../../../shared/claude-accounts/claude-chat-migration-plan'
import {
  defaultMoveChatsSelection,
  groupMoveChatRows,
  moveChatEffect,
  moveChatName,
  moveChatsCounts,
  moveChatsCountsText,
  moveChatsOutcome,
  moveChatsParams,
  moveChatsUniverse,
  setMoveChatsCrewMode,
  toggleMoveChat
} from './move-chats-view-model'

function row(
  chatId: string,
  overrides: Partial<ClaudeMigrationPlanRow> = {}
): ClaudeMigrationPlanRow {
  return {
    chatId,
    role: 'chat',
    kind: 'chat',
    workspaceId: 'ws1',
    from: { accountId: 'team', label: 'team', source: 'global' },
    to: { accountId: 'me', label: 'me' },
    restart: 'auto',
    included: true,
    status: 'ready',
    ...overrides
  }
}

const COORD = row('coord', { role: 'coordinator', title: 'maestro' })
const W1 = row('w1', { role: 'worker', coordinatorId: 'coord', included: false })
const W2 = row('w2', {
  role: 'worker',
  coordinatorId: 'coord',
  workspaceId: 'ws2',
  kind: 'terminal',
  included: false
})
const SOLO = row('solo', { workspaceId: 'ws2', orcaTitle: 'Fix flaky test' })
const ORPHAN = row('orphan', { role: 'worker', coordinatorId: 'gone' })
const ROWS = [COORD, W1, W2, SOLO, ORPHAN]

describe('move chats view model', () => {
  it('lists each chat once and drops skipped ids', () => {
    expect(
      moveChatsUniverse([COORD, COORD, row('x', { status: 'skipped' }), SOLO]).map(
        (entry) => entry.chatId
      )
    ).toEqual(['coord', 'solo'])
  })

  it('groups by workspace with workers nested under their listed coordinator', () => {
    const groups = groupMoveChatRows([...ROWS, row('loose', { workspaceId: undefined })])
    expect(
      groups.map((group) => [
        group.workspaceId,
        group.nodes.map((node) => [node.row.chatId, node.workers.map((worker) => worker.chatId)])
      ])
    ).toEqual([
      [
        'ws1',
        [
          ['coord', ['w1', 'w2']],
          ['orphan', []]
        ]
      ],
      ['ws2', [['solo', []]]],
      [null, [['loose', []]]]
    ])
  })

  it('ticks chats and coordinators by default, workers only with "Coordinator and workers"', () => {
    expect([...defaultMoveChatsSelection(ROWS, {}, false)]).toEqual(['coord', 'solo', 'orphan'])
    // Related workers (not in the request) are offered but never ticked by themselves.
    expect([...defaultMoveChatsSelection(ROWS, {}, true)]).toEqual(['coord', 'solo', 'orphan'])
    const inWorkspace = [COORD, { ...W1, included: true }, SOLO]
    expect([...defaultMoveChatsSelection(inWorkspace, {}, false)]).toEqual(['coord', 'solo'])
    expect([...defaultMoveChatsSelection(inWorkspace, {}, true)]).toEqual(['coord', 'w1', 'solo'])
  })

  it('ticks exactly the named chats, or a crew with all its workers', () => {
    expect([...defaultMoveChatsSelection(ROWS, { chatIds: ['solo', 'missing'] }, false)]).toEqual([
      'solo'
    ])
    expect([...defaultMoveChatsSelection(ROWS, { withWorkersOf: ['coord'] }, true)]).toEqual([
      'coord',
      'w1',
      'w2'
    ])
  })

  it('carries workers along with their coordinator only in crew mode', () => {
    const none = new Set<string>()
    expect([...toggleMoveChat(ROWS, none, 'coord', true, false)]).toEqual(['coord'])
    expect([...toggleMoveChat(ROWS, none, 'coord', true, true)]).toEqual(['coord', 'w1', 'w2'])
    expect([...toggleMoveChat(ROWS, new Set(['coord', 'w1']), 'coord', false, true)]).toEqual([])
  })

  it('switches crew mode on and off over the current ticks', () => {
    const on = setMoveChatsCrewMode(ROWS, new Set(['coord', 'solo']), true)
    expect([...on].sort()).toEqual(['coord', 'solo', 'w1', 'w2'])
    const off = setMoveChatsCrewMode(ROWS, on, false)
    // The orphan's coordinator is not listed, so it is no crew member here.
    expect([...off].sort()).toEqual(['coord', 'solo'])
  })

  it('counts ticked chats and terminals', () => {
    expect(moveChatsCounts(ROWS, new Set(['coord', 'w2', 'solo']))).toEqual({
      total: 3,
      chats: 2,
      terminals: 1
    })
  })

  it('builds the request for a preview and for the move', () => {
    expect(
      moveChatsParams({ kind: 'account', accountId: 'me' }, ['a'], { dryRun: true, restart: true })
    ).toEqual({ to: 'me', chatIds: ['a'], dryRun: true, restart: true, yes: true })
    expect(
      moveChatsParams({ kind: 'host-default' }, ['a'], {
        dryRun: false,
        restart: false,
        timeoutSeconds: 60
      })
    ).toEqual({ unpin: true, chatIds: ['a'], dryRun: false, timeoutSeconds: 60 })
  })

  it('says what a row will do from its own preview row', () => {
    expect(moveChatEffect({ row: SOLO, selected: true })).toEqual({ kind: 'idle' })
    expect(moveChatEffect({ row: SOLO, planned: SOLO, selected: true })).toEqual({
      kind: 'change',
      action: 'pin',
      from: 'team',
      to: 'me',
      when: 'next-message'
    })
    expect(
      moveChatEffect({
        row: W2,
        planned: { ...W2, restart: 'manual', manualCommand: 'claude --resume x' },
        selected: true
      })
    ).toMatchObject({ kind: 'change', when: 'restart-by-hand', manualCommand: 'claude --resume x' })
    expect(
      moveChatEffect({
        row: W2,
        planned: { ...W2, to: { accountId: null, label: 'Follow host default' } },
        selected: true
      })
    ).toMatchObject({ kind: 'change', action: 'unpin', when: 'restart-when-idle' })
    expect(
      moveChatEffect({
        row: SOLO,
        planned: { ...SOLO, status: 'unchanged', restart: 'none' },
        selected: true
      })
    ).toEqual({ kind: 'unchanged', label: 'me', hostDefault: false })
  })

  it('shows an unticked worker that follows its ticked coordinator, and results', () => {
    const follower = { ...W1, followsCoordinator: true as const }
    expect(
      moveChatEffect({
        row: follower,
        planned: follower,
        selected: false,
        coordinatorChanges: { to: 'me' }
      })
    ).toEqual({ kind: 'follows-coordinator', to: 'me' })
    expect(moveChatEffect({ row: W1, planned: W1, selected: false })).toEqual({ kind: 'idle' })
    expect(
      moveChatEffect({ row: SOLO, planned: { ...SOLO, status: 'moved' }, selected: true })
    ).toEqual({ kind: 'moved', to: 'me' })
    expect(
      moveChatEffect({
        row: W2,
        planned: { ...W2, status: 'failed', detail: 'busy', manualCommand: 'cmd' },
        selected: true
      })
    ).toEqual({ kind: 'failed', detail: 'busy', manualCommand: 'cmd' })
  })

  it('sums a finished move for its toast', () => {
    expect(
      moveChatsOutcome([
        row('a', { status: 'moved' }),
        row('b', { status: 'moved', kind: 'terminal', restart: 'manual' }),
        row('c', { status: 'unchanged' }),
        row('d', { status: 'failed' }),
        row('e', { status: 'ready', included: false }),
        row('f', { status: 'skipped' })
      ])
    ).toEqual({ moved: 2, unchanged: 1, failed: 1, manual: 1 })
  })

  it('names a row only from what the user or Orca called it', () => {
    expect(moveChatName(COORD)).toEqual({ text: 'maestro', dimmed: false })
    expect(moveChatName(SOLO)).toEqual({ text: 'Fix flaky test', dimmed: true })
    expect(moveChatName(W1)).toEqual({ text: null, dimmed: true })
  })
})

describe('moveChatsCountsText', () => {
  it('says 1 chat / 1 terminal in the singular and leaves out a zero part', () => {
    expect(moveChatsCountsText({ total: 3, chats: 2, terminals: 1 })).toBe('2 chats, 1 terminal')
    expect(moveChatsCountsText({ total: 1, chats: 1, terminals: 0 })).toBe('1 chat')
    expect(moveChatsCountsText({ total: 2, chats: 0, terminals: 2 })).toBe('2 terminals')
    expect(moveChatsCountsText({ total: 0, chats: 0, terminals: 0 })).toBe('0 chats')
  })
})
