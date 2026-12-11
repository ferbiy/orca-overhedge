// Overhedge: a chat's Claude account as its host reports it, re-read after moves and now and then
// (the running account changes at the chat's next message). See OVERHEDGE.md, "Account pill".
import { useCallback, useEffect, useRef, useState } from 'react'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import {
  onClaudeChatAccountsChanged,
  readClaudeChatAccount,
  type ClaudeChatAccountRead
} from './claude-chat-account-client'
import { installWindowVisibilityInterval } from '../../../lib/window-activity/window-visibility-interval'

const REREAD_MS = 60_000

export type ClaudeChatAccountState =
  | { kind: 'loading' }
  /** Hidden: the host lacks the read, or it failed (the next re-read tries again). */
  | { kind: 'hidden' }
  | Extract<ClaudeChatAccountRead, { kind: 'ready' }>

export function useClaudeChatAccount(
  target: RuntimeClientTarget | null,
  chatId: string,
  enabled: boolean
): { state: ClaudeChatAccountState; refresh: () => void } {
  const [state, setState] = useState<{ key: string; value: ClaudeChatAccountState } | null>(null)
  const key = target ? JSON.stringify([target, chatId]) : ''
  const sequence = useRef(0)
  const read = useCallback(
    (background: boolean) => {
      if (!target || !enabled) {
        return
      }
      const mine = ++sequence.current
      void readClaudeChatAccount(target, chatId, { background }).then(
        (result) => {
          if (mine === sequence.current) {
            setState({ key, value: result.kind === 'unsupported' ? { kind: 'hidden' } : result })
          }
        },
        () => {
          // Keep what is shown: a dropped connection is not "no account".
          if (mine === sequence.current) {
            setState((previous) =>
              previous?.key === key ? previous : { key, value: { kind: 'hidden' } }
            )
          }
        }
      )
    },
    [target, chatId, enabled, key]
  )
  useEffect(() => {
    if (!target || !enabled) {
      return
    }
    read(true)
    const off = onClaudeChatAccountsChanged(target, () => read(false))
    const stop = installWindowVisibilityInterval({
      run: () => read(true),
      intervalMs: REREAD_MS,
      slowWhileUnfocused: true
    })
    return () => {
      off()
      stop()
    }
  }, [target, enabled, read])
  const refresh = useCallback(() => read(false), [read])
  return { state: state?.key === key ? state.value : { kind: 'loading' }, refresh }
}
