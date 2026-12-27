// Overhedge: run a chat's account change with a toast, the same operation as `/orca-account`.
import { useCallback, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useTranslate } from '@/i18n/use-translate'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import {
  announceClaudeChatAccountsChanged,
  isMethodNotFound,
  moveClaudeChat
} from './claude-chat-account-client'
import {
  claudeChatMoveFailureText,
  claudeChatMoveRequest,
  claudeChatMoveSuccessText,
  type ClaudeChatAccountChoice,
  type ClaudeChatAccountOption
} from './claude-chat-account-view-model'
import { errorMessage } from '../../../../../shared/errors/error-message'

let toastSequence = 0

function nextToastId(): string {
  toastSequence += 1
  return `overhedge-chat-account-${toastSequence}`
}

export function useClaudeChatAccountMove(
  target: RuntimeClientTarget,
  chatId: string,
  accounts: readonly ClaudeChatAccountOption[]
): {
  busy: boolean
  move: (
    choice: ClaudeChatAccountChoice,
    withWorkers: boolean,
    options?: { afterMove?: () => void }
  ) => Promise<boolean>
} {
  const t = useTranslate()
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)
  const move = useCallback(
    async (
      choice: ClaudeChatAccountChoice,
      withWorkers: boolean,
      options: { afterMove?: () => void } = {}
    ): Promise<boolean> => {
      if (pending.current) {
        return false
      }
      pending.current = true
      setBusy(true)
      const id = nextToastId()
      toast.loading(t('overhedge.chatAccount.toast.moving', 'Changing Claude account…'), { id })
      const run = async (): Promise<boolean> => {
        try {
          const result = await moveClaudeChat(
            target,
            claudeChatMoveRequest(choice, chatId, withWorkers)
          )
          if (!result.ok) {
            toast.error(t('overhedge.chatAccount.toast.failed', 'Claude account not changed'), {
              id,
              description: claudeChatMoveFailureText(result.lines)
            })
            return false
          }
          options.afterMove?.()
          toast.success(
            claudeChatMoveSuccessText(t, accounts, choice, withWorkers, {
              resuming: options.afterMove !== undefined
            }),
            { id }
          )
          return true
        } catch (error) {
          toast.error(t('overhedge.chatAccount.toast.failed', 'Claude account not changed'), {
            id,
            description: isMethodNotFound(error)
              ? t(
                  'overhedge.chatAccount.toast.oldHost',
                  'This host runs an older Orca. Type /orca-account in the chat instead.'
                )
              : errorMessage(error)
          })
          return false
        }
      }
      return run().finally(() => {
        pending.current = false
        setBusy(false)
        announceClaudeChatAccountsChanged(target)
      })
    },
    [t, target, chatId, accounts]
  )
  return { busy, move }
}
