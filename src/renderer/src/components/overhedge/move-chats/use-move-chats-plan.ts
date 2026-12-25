// Overhedge: the Move dialog's data: the chats to list (a first dry run), a live preview for the
// picked destination (a dry run over every listed chat, re-run 200 ms after it changes) and the
// move itself. Ticks never re-run anything: each row reads its own preview row.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { translate } from '@/i18n/i18n'
import type {
  ClaudeMigrationAccountChoice,
  ClaudeMigrationPlanRow
} from '../../../../../shared/claude-accounts/claude-chat-migration-plan'
import { callMigrateClaudeChats, MOVE_TERMINAL_IDLE_WAIT_SECONDS } from './move-chats-client'
import type { OverhedgeMoveChatsRequest } from './move-chats-open'
import {
  moveChatsParams,
  moveChatsUniverse,
  type MoveChatsDestination
} from './move-chats-view-model'

export type MoveChatsLoad =
  | { kind: 'loading' }
  | { kind: 'unsupported' }
  | { kind: 'refused'; lines: string[] }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; rows: ClaudeMigrationPlanRow[]; accounts: ClaudeMigrationAccountChoice[] }

export type MoveChatsPreview = {
  byId: ReadonlyMap<string, ClaudeMigrationPlanRow>
  loading: boolean
  error: string | null
}

const EMPTY_PREVIEW: MoveChatsPreview = { byId: new Map(), loading: false, error: null }

function byChatId(plan: readonly ClaudeMigrationPlanRow[]): Map<string, ClaudeMigrationPlanRow> {
  return new Map(plan.filter((row) => row.included).map((row) => [row.chatId, row]))
}

export function useMoveChatsPlan(
  request: OverhedgeMoveChatsRequest,
  destination: MoveChatsDestination | null,
  restart: boolean
): {
  load: MoveChatsLoad
  preview: MoveChatsPreview
  move: (
    chatIds: readonly string[]
  ) => Promise<
    | { kind: 'done'; plan: ClaudeMigrationPlanRow[]; lines: string[] }
    | { kind: 'failed'; message: string }
  >
} {
  const [load, setLoad] = useState<MoveChatsLoad>({ kind: 'loading' })
  const [preview, setPreview] = useState<MoveChatsPreview>(EMPTY_PREVIEW)
  const { target } = request
  useEffect(() => {
    let live = true
    // Listing needs a destination; "Follow host default" changes nothing in a dry run.
    void callMigrateClaudeChats(target, {
      unpin: true,
      dryRun: true,
      ...(request.chatIds?.length ? { chatIds: [...request.chatIds] } : {}),
      ...(request.withWorkersOf?.length ? { withWorkersOf: [...request.withWorkersOf] } : {}),
      ...(request.workspaceIds?.length ? { inWorkspaces: [...request.workspaceIds] } : {})
    }).then((answer) => {
      if (!live) {
        return
      }
      if (answer.kind === 'ok') {
        setLoad({
          kind: 'ready',
          rows: moveChatsUniverse(answer.result.plan),
          accounts: answer.result.accounts ?? []
        })
      } else {
        setLoad(answer.kind === 'refused' ? { kind: 'refused', lines: answer.lines } : answer)
      }
    })
    return () => {
      live = false
    }
  }, [target, request.chatIds, request.withWorkersOf, request.workspaceIds])

  const universe = useMemo(
    () => (load.kind === 'ready' ? load.rows.map((row) => row.chatId) : []),
    [load]
  )
  const destinationKey =
    destination === null
      ? null
      : destination.kind === 'account'
        ? `account:${destination.accountId}`
        : 'host-default'
  const latestDestination = useRef(destination)
  useEffect(() => {
    latestDestination.current = destination
  }, [destination])
  useEffect(() => {
    const picked = latestDestination.current
    if (!picked || universe.length === 0) {
      setPreview(EMPTY_PREVIEW)
      return
    }
    let live = true
    setPreview((current) => ({ ...current, loading: true, error: null }))
    const timer = setTimeout(() => {
      void callMigrateClaudeChats(
        target,
        moveChatsParams(picked, universe, { dryRun: true, restart })
      ).then((answer) => {
        if (!live) {
          return
        }
        setPreview(
          answer.kind === 'ok'
            ? { byId: byChatId(answer.result.plan), loading: false, error: null }
            : {
                byId: new Map(),
                loading: false,
                error:
                  answer.kind === 'refused'
                    ? answer.lines.join(' ')
                    : answer.kind === 'error'
                      ? answer.message
                      : null
              }
        )
      })
    }, 200)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [target, universe, destinationKey, restart])

  const move = useCallback(
    async (chatIds: readonly string[]) => {
      const picked = latestDestination.current
      if (!picked) {
        return {
          kind: 'failed' as const,
          message: translate('overhedge.moveChats.pickAccount', 'Pick an account first.')
        }
      }
      const answer = await callMigrateClaudeChats(
        target,
        moveChatsParams(picked, chatIds, {
          dryRun: false,
          restart,
          timeoutSeconds: MOVE_TERMINAL_IDLE_WAIT_SECONDS
        })
      )
      if (answer.kind === 'ok') {
        setPreview({ byId: byChatId(answer.result.plan), loading: false, error: null })
        return { kind: 'done' as const, plan: answer.result.plan, lines: answer.result.lines }
      }
      return {
        kind: 'failed' as const,
        message:
          answer.kind === 'refused'
            ? answer.lines.join(' ')
            : answer.kind === 'error'
              ? answer.message
              : translate(
                  'overhedge.moveChats.unsupported',
                  'This host runs an older Orca that cannot move chats from here.'
                )
      }
    },
    [target, restart]
  )
  return { load, preview, move }
}
